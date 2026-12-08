// SPDX-License-Identifier: Apache-2.0
//! Browser/WASM adapter for the read-only cadmpeg Siemens NX decoder.

use std::collections::HashMap;
use std::io::Cursor;

use cadmpeg_codec_nx::NxCodec;
use cadmpeg_ir::codec::{Codec, DecodeOptions};
use cadmpeg_ir::geometry::SolvedSurfaceGeometry;
use js_sys::{Array, Float32Array, Object, Reflect};
use serde_json::json;
use wasm_bindgen::prelude::*;

fn set(obj: &Object, key: &str, value: &JsValue) -> Result<(), JsValue> {
    Reflect::set(obj, &JsValue::from_str(key), value).map(|_| ())
}

fn point_json(p: cadmpeg_ir::math::Point3) -> serde_json::Value {
    json!([p.x, p.y, p.z])
}

fn vector_json(v: &cadmpeg_ir::math::Vector3) -> serde_json::Value {
    json!([v.x, v.y, v.z])
}

/// Estimate a cylindrical face's axial extent from boundary-edge vertices.
/// This is a geometric span, not proof that the cylinder is an internal hole.
fn face_axis_extent<'a>(
    face: &cadmpeg_ir::topology::Face,
    origin: cadmpeg_ir::math::Point3,
    axis: &cadmpeg_ir::math::Vector3,
    coedges_by_loop: &HashMap<String, Vec<&'a cadmpeg_ir::topology::Coedge>>,
    edges_by_id: &HashMap<String, &'a cadmpeg_ir::topology::Edge>,
    vertices_by_id: &HashMap<String, &'a cadmpeg_ir::topology::Vertex>,
    points_by_id: &HashMap<String, &'a cadmpeg_ir::topology::Point>,
) -> Option<(f64, f64)> {
    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;

    for loop_id in face.loops.iter() {
        let Some(coedges) = coedges_by_loop.get(&loop_id.to_string()) else {
            continue;
        };
        for coedge in coedges {
            let Some(edge) = edges_by_id.get(&coedge.edge.to_string()) else {
                continue;
            };
            for vertex_id in [&edge.start, &edge.end] {
                let Some(vertex) = vertices_by_id.get(&vertex_id.to_string()) else {
                    continue;
                };
                let Some(point) = points_by_id.get(&vertex.point.to_string()) else {
                    continue;
                };
                let p = point.position().get();
                let projection =
                    (p.x - origin.x) * axis.x + (p.y - origin.y) * axis.y + (p.z - origin.z) * axis.z;
                if projection.is_finite() {
                    min = min.min(projection);
                    max = max.max(projection);
                }
            }
        }
    }

    if min.is_finite() && max.is_finite() && max >= min {
        Some((min, max))
    } else {
        None
    }
}


// The user's legacy CFB PRT stores DisplayJT index v8 rows as
// [value:u32, header_offset:u32], preceded by a reserved u32.
// cadmpeg 0.6.3 expects the newer [word-swapped-u64, word-swapped-u64]
// rows. Normalize this one well-validated legacy envelope in memory before
// decoding; the original file is never modified.
fn read_u16(data: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(data.get(at..at.checked_add(2)?)?.try_into().ok()?))
}
fn read_u32(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?))
}
fn read_u64(data: &[u8], at: usize) -> Option<u64> {
    Some(u64::from_le_bytes(data.get(at..at.checked_add(8)?)?.try_into().ok()?))
}
fn write_u32(data: &mut [u8], at: usize, value: u32) -> Option<()> {
    data.get_mut(at..at.checked_add(4)?)?.copy_from_slice(&value.to_le_bytes());
    Some(())
}
fn write_u64(data: &mut [u8], at: usize, value: u64) -> Option<()> {
    data.get_mut(at..at.checked_add(8)?)?.copy_from_slice(&value.to_le_bytes());
    Some(())
}
fn cfb_sector_range(data_len: usize, sector_size: usize, sid: u32) -> Option<std::ops::Range<usize>> {
    let sid = usize::try_from(sid).ok()?;
    let start = sector_size.checked_add(sid.checked_mul(sector_size)?)?;
    let end = start.checked_add(sector_size)?;
    if end > data_len { return None; }
    Some(start..end)
}
fn cfb_chain(start: u32, fat: &[u32], limit: usize) -> Option<Vec<u32>> {
    const END: u32 = 0xffff_fffe;
    const FREE: u32 = 0xffff_ffff;
    let mut result = Vec::new();
    let mut current = start;
    while current != END && current != FREE {
        if result.len() >= limit { return None; }
        let index = usize::try_from(current).ok()?;
        if index >= fat.len() || result.contains(&current) { return None; }
        result.push(current);
        current = *fat.get(index)?;
    }
    if result.is_empty() { return None; }
    Some(result)
}
fn cfb_read_stream(data: &[u8], sector_size: usize, chain: &[u32], size: usize) -> Option<Vec<u8>> {
    let capacity = chain.len().checked_mul(sector_size)?;
    if size > capacity { return None; }
    let mut out = Vec::with_capacity(size);
    for sid in chain {
        let range = cfb_sector_range(data.len(), sector_size, *sid)?;
        let remaining = size.checked_sub(out.len())?;
        let take = remaining.min(sector_size);
        out.extend_from_slice(data.get(range.start..range.start.checked_add(take)?)?);
        if out.len() == size { break; }
    }
    if out.len() != size { return None; }
    Some(out)
}
fn cfb_write_stream(data: &mut [u8], sector_size: usize, chain: &[u32], bytes: &[u8]) -> Option<()> {
    if bytes.len() > chain.len().checked_mul(sector_size)? { return None; }
    let mut copied = 0usize;
    for sid in chain {
        if copied >= bytes.len() { break; }
        let range = cfb_sector_range(data.len(), sector_size, *sid)?;
        let take = (bytes.len() - copied).min(sector_size);
        data.get_mut(range.start..range.start.checked_add(take)?)?
            .copy_from_slice(bytes.get(copied..copied.checked_add(take)?)?);
        copied = copied.checked_add(take)?;
    }
    if copied != bytes.len() { return None; }
    Some(())
}
fn valid_jt_document(stream: &[u8], start: usize, end: usize) -> bool {
    if start >= end || end > stream.len() || end - start < 109 { return false; }
    if stream.get(start..start.saturating_add(8)) != Some(b"Version ".as_slice()) { return false; }
    let Some(version_field) = stream.get(start..start.saturating_add(80)) else { return false; };
    if !version_field.iter().all(|b| (0x20..=0x7e).contains(b) || matches!(*b, b'\r' | b'\n' | b'\t')) {
        return false;
    }
    if stream.get(start + 80).copied() != Some(0) || read_u32(stream, start + 81) != Some(0) {
        return false;
    }
    let Some(toc_offset) = read_u32(stream, start + 85).and_then(|v| usize::try_from(v).ok()) else { return false; };
    if toc_offset < 105 { return false; }
    let Some(toc_at) = start.checked_add(toc_offset) else { return false; };
    let Some(count) = read_u32(stream, toc_at).and_then(|v| usize::try_from(v).ok()) else { return false; };
    if count == 0 || count > 4096 { return false; }
    let Some(table_bytes) = count.checked_mul(28) else { return false; };
    let Some(table_end) = toc_at.checked_add(4).and_then(|v| v.checked_add(table_bytes)) else { return false; };
    if table_end > end { return false; }
    for i in 0..count {
        let Some(entry) = toc_at.checked_add(4).and_then(|v| v.checked_add(i.checked_mul(28)?)) else { return false; };
        let Some(offset) = read_u32(stream, entry + 16).and_then(|v| usize::try_from(v).ok()) else { return false; };
        let Some(length) = read_u32(stream, entry + 20).and_then(|v| usize::try_from(v).ok()) else { return false; };
        let Some(segment_end) = start.checked_add(offset).and_then(|v| v.checked_add(length)) else { return false; };
        if length == 0 || start + offset < table_end || segment_end > end { return false; }
    }
    true
}
fn normalize_display_jt_v8(stream: &[u8]) -> Option<Vec<u8>> {
    let version = read_u32(stream, 0)?;
    let count = usize::try_from(read_u32(stream, 4)?).ok()?;
    if version != 8 || count == 0 || count > 4096 || read_u32(stream, 8)? != 0 { return None; }
    let legacy_table_end = 12usize.checked_add(count.checked_mul(8)?)?;
    if legacy_table_end > stream.len() { return None; }
    let mut rows = Vec::with_capacity(count);
    let mut previous = None;
    for i in 0..count {
        let at = 12usize.checked_add(i.checked_mul(8)?)?;
        let value = read_u32(stream, at)?;
        let offset = read_u32(stream, at + 4)?;
        let offset_usize = usize::try_from(offset).ok()?;
        if value == 0 || offset_usize < legacy_table_end || offset_usize >= stream.len()
            || previous.map_or(false, |p| offset <= p)
        { return None; }
        rows.push((value, offset));
        previous = Some(offset);
    }
    let first = usize::try_from(rows.first()?.1).ok()?;
    if first != legacy_table_end { return None; }
    for i in 0..rows.len() {
        let start = usize::try_from(rows[i].1).ok()?;
        let end = if i + 1 < rows.len() {
            usize::try_from(rows[i + 1].1).ok()?
        } else { stream.len() };
        if !valid_jt_document(stream, start, end) { return None; }
    }
    let normalized_table_end = 8usize.checked_add(count.checked_mul(16)?)?;
    let shift = normalized_table_end.checked_sub(first)?;
    let mut out = Vec::with_capacity(normalized_table_end.checked_add(stream.len().checked_sub(first)?)?);
    out.extend_from_slice(stream.get(0..8)?);
    for (value, offset) in rows {
        // word-swapped u64: high u32 followed by low u32, both little-endian.
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&value.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&offset.checked_add(u32::try_from(shift).ok()?)?.to_le_bytes());
    }
    out.extend_from_slice(stream.get(first..)?);
    Some(out)
}
fn normalize_legacy_cfb_display_jt(data: &[u8]) -> Option<(Vec<u8>, usize)> {
    const CFB: &[u8; 8] = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1";
    const FREE: u32 = 0xffff_ffff;
    const END: u32 = 0xffff_fffe;
    if data.get(0..8)? != CFB || read_u16(data, 26)? != 4 { return None; }
    let sector_shift = read_u16(data, 30)?;
    if sector_shift < 9 || sector_shift > 12 { return None; }
    let sector_size = 1usize.checked_shl(u32::from(sector_shift))?;
    if sector_size.checked_add(sector_size)? > data.len() { return None; }
    let fat_count = usize::try_from(read_u32(data, 44)?).ok()?;
    let first_directory = read_u32(data, 48)?;
    let first_difat = read_u32(data, 68)?;
    let difat_count = usize::try_from(read_u32(data, 72)?).ok()?;
    if fat_count == 0 || fat_count > 4096 || difat_count > 4096 { return None; }
    let mut fat_sector_ids = Vec::new();
    for i in 0..109 {
        let sid = read_u32(data, 76 + i * 4)?;
        if sid != FREE && sid != END { fat_sector_ids.push(sid); }
    }
    let mut next_difat = first_difat;
    for _ in 0..difat_count {
        if next_difat == FREE || next_difat == END { return None; }
        let range = cfb_sector_range(data.len(), sector_size, next_difat)?;
        for i in 0..(sector_size / 4).saturating_sub(1) {
            let sid = read_u32(data, range.start + i * 4)?;
            if sid != FREE && sid != END { fat_sector_ids.push(sid); }
        }
        next_difat = read_u32(data, range.start + sector_size - 4)?;
    }
    if fat_sector_ids.len() < fat_count { return None; }
    fat_sector_ids.truncate(fat_count);
    let mut fat = Vec::new();
    for sid in fat_sector_ids {
        let range = cfb_sector_range(data.len(), sector_size, sid)?;
        for i in 0..sector_size / 4 { fat.push(read_u32(data, range.start + i * 4)?); }
    }
    let directory_chain = cfb_chain(first_directory, &fat, 100_000)?;
    let directory_capacity = directory_chain.len().checked_mul(sector_size)?;
    let directory = cfb_read_stream(data, sector_size, &directory_chain, directory_capacity)?;
    let mut target = None;
    for (index, entry) in directory.chunks_exact(128).enumerate() {
        let name_len = usize::from(read_u16(entry, 64)?);
        if name_len < 2 || name_len > 64 || name_len % 2 != 0 || entry[66] != 2 { continue; }
        let name = String::from_utf16_lossy(&entry[..name_len - 2].chunks_exact(2)
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]])).collect::<Vec<_>>());
        if name == "DisplayJT" {
            if target.is_some() { return None; }
            target = Some((index, read_u32(entry, 116)?, read_u64(entry, 120)?));
        }
    }
    let (entry_index, first_sector, stream_size_u64) = target?;
    let stream_size = usize::try_from(stream_size_u64).ok()?;
    if stream_size < 4096 { return None; }
    let stream_chain = cfb_chain(first_sector, &fat, 100_000)?;
    let stream = cfb_read_stream(data, sector_size, &stream_chain, stream_size)?;
    let normalized = normalize_display_jt_v8(&stream)?;
    if normalized.len() <= stream.len() || normalized.len() > stream_chain.len().checked_mul(sector_size)? {
        return None;
    }
    let mut out = data.to_vec();
    cfb_write_stream(&mut out, sector_size, &stream_chain, &normalized)?;
    let mut directory_updated = directory;
    let size_at = entry_index.checked_mul(128)?.checked_add(120)?;
    write_u64(&mut directory_updated, size_at, u64::try_from(normalized.len()).ok()?)?;
    cfb_write_stream(&mut out, sector_size, &directory_chain, &directory_updated)?;
    Some((out, normalized.len().saturating_sub(stream.len())))
}

/// Decode an NX PRT file into triangle meshes and a compact exact-geometry summary.
/// Coordinates returned by cadmpeg are in millimetres.
#[wasm_bindgen]
pub fn decode_nx(data: &[u8]) -> Result<JsValue, JsValue> {
    if data.len() < 512 {
        return Err(JsValue::from_str("Файл слишком мал для Siemens NX PRT."));
    }
    if data.len() > 256 * 1024 * 1024 {
        return Err(JsValue::from_str("Файл больше допустимого лимита 256 МБ."));
    }

    let normalized = normalize_legacy_cfb_display_jt(data);
    let (decode_bytes, display_jt_index_expanded) = match normalized {
        Some((bytes, added)) => (bytes, added),
        None => (data.to_vec(), 0usize),
    };
    let mut input = Cursor::new(decode_bytes.as_slice());
    let decoded = NxCodec
        .decode(&mut input, &DecodeOptions::default())
        .map_err(|e| JsValue::from_str(&format!("NX decoder: {e}")))?;
    let ir = decoded.ir();

    let meshes = Array::new();
    let mut triangle_total = 0usize;

    for tess in &ir.model.tessellations {
        let vertices = tess.vertices();
        let triangles = tess.triangles();
        if triangles.is_empty() || vertices.is_empty() {
            continue;
        }

        let mut flat = Vec::<f32>::with_capacity(triangles.len().saturating_mul(9));
        for triangle in &triangles {
            for index in triangle {
                let point = vertices
                    .get(*index as usize)
                    .ok_or_else(|| JsValue::from_str("NX tessellation содержит индекс вершины вне диапазона."))?
                    .get();
                flat.push(point.x as f32);
                flat.push(point.y as f32);
                flat.push(point.z as f32);
            }
        }

        if flat.is_empty() {
            continue;
        }

        triangle_total = triangle_total.saturating_add(flat.len() / 9);
        let mesh = Object::new();
        set(&mesh, "id", &JsValue::from_str(&tess.id.to_string()))?;
        set(
            &mesh,
            "positions",
            &Float32Array::from(flat.as_slice()).into(),
        )?;
        set(&mesh, "triangleCount", &JsValue::from_f64((flat.len() / 9) as f64))?;
        meshes.push(&mesh);
    }

    let mut cylinders = Vec::new();
    let mut planes = Vec::new();
    let mut cones = 0usize;
    let mut nurbs = 0usize;
    let mut other_surfaces = 0usize;

    // Build topology lookups once; avoid repeated full-arena scans for every face.
    let mut coedges_by_loop: HashMap<String, Vec<&cadmpeg_ir::topology::Coedge>> = HashMap::new();
    for coedge in &ir.model.coedges {
        coedges_by_loop.entry(coedge.owner_loop.to_string()).or_default().push(coedge);
    }
    let edges_by_id: HashMap<String, &cadmpeg_ir::topology::Edge> =
        ir.model.edges.iter().map(|edge| (edge.id.to_string(), edge)).collect();
    let vertices_by_id: HashMap<String, &cadmpeg_ir::topology::Vertex> =
        ir.model.vertices.iter().map(|vertex| (vertex.id.to_string(), vertex)).collect();
    let points_by_id: HashMap<String, &cadmpeg_ir::topology::Point> =
        ir.model.points.iter().map(|point| (point.id.to_string(), point)).collect();
    let mut faces_by_surface: HashMap<String, Vec<&cadmpeg_ir::topology::Face>> = HashMap::new();
    for face in &ir.model.faces {
        faces_by_surface.entry(face.surface.to_string()).or_default().push(face);
    }

    for surface in &ir.model.surfaces {
        let solved = surface
            .geometry
            .solved()
            .or_else(|| surface.geometry.solved_cache());

        match solved {
            Some(SolvedSurfaceGeometry::Cylinder(cylinder)) => {
                let origin = cylinder.origin().get();
                let axis = cylinder.frame().axis().as_raw();
                let attached_faces = faces_by_surface
                    .get(&surface.id.to_string())
                    .cloned()
                    .unwrap_or_default();
                let face_ids: Vec<String> = attached_faces
                    .iter()
                    .map(|face| face.id.to_string())
                    .collect();
                let mut axial_extent: Option<(f64, f64)> = None;
                for face in attached_faces {
                    if let Some((lo, hi)) = face_axis_extent(
                        face,
                        origin,
                        axis,
                        &coedges_by_loop,
                        &edges_by_id,
                        &vertices_by_id,
                        &points_by_id,
                    ) {
                        axial_extent = Some(match axial_extent {
                            Some((old_lo, old_hi)) => (old_lo.min(lo), old_hi.max(hi)),
                            None => (lo, hi),
                        });
                    }
                }
                let axial_min = axial_extent.map(|range| range.0);
                let axial_max = axial_extent.map(|range| range.1);
                let axial_span = axial_extent.map(|range| range.1 - range.0);

                cylinders.push(json!({
                    "surfaceId": surface.id.to_string(),
                    "originMm": point_json(origin),
                    "axis": vector_json(axis),
                    "radiusMm": cylinder.radius().get(),
                    "diameterMm": cylinder.radius().get() * 2.0,
                    "axialMinMm": axial_min,
                    "axialMaxMm": axial_max,
                    "axialSpanMm": axial_span,
                    "faceIds": face_ids
                }));
            }
            Some(SolvedSurfaceGeometry::Plane(plane)) => {
                let origin = plane.origin().get();
                let normal = plane.frame().axis().as_raw();
                let face_ids: Vec<String> = ir
                    .model
                    .faces
                    .iter()
                    .filter(|face| face.surface == surface.id)
                    .map(|face| face.id.to_string())
                    .collect();

                planes.push(json!({
                    "surfaceId": surface.id.to_string(),
                    "originMm": point_json(origin),
                    "normal": vector_json(normal),
                    "faceIds": face_ids
                }));
            }
            Some(SolvedSurfaceGeometry::Cone(_)) => cones += 1,
            Some(SolvedSurfaceGeometry::Nurbs(_)) => nurbs += 1,
            Some(_) => other_surfaces += 1,
            None => other_surfaces += 1,
        }
    }

    let report_json = serde_json::to_string(decoded.report())
        .map_err(|e| JsValue::from_str(&format!("Не удалось сформировать отчёт декодирования: {e}")))?;

    let summary = json!({
        "format": "Siemens NX PRT",
        "units": "mm",
        "bodyCount": ir.model.bodies.len(),
        "faceCount": ir.model.faces.len(),
        "surfaceCount": ir.model.surfaces.len(),
        "tessellationCount": meshes.length(),
        "triangleCount": triangle_total,
        "displayJtLegacyIndexExpandedBytes": display_jt_index_expanded,
        "displayJtLegacyIndexExpanded": display_jt_index_expanded > 0,
        "cylinders": cylinders,
        "planes": planes,
        "coneSurfaceCount": cones,
        "nurbsSurfaceCount": nurbs,
        "otherSurfaceCount": other_surfaces,
        "report": report_json
    });

    let out = Object::new();
    set(&out, "meshes", &meshes.into())?;
    set(&out, "summaryJson", &JsValue::from_str(&summary.to_string()))?;
    set(&out, "triangleCount", &JsValue::from_f64(triangle_total as f64))?;
    set(&out, "bodyCount", &JsValue::from_f64(ir.model.bodies.len() as f64))?;
    set(&out, "faceCount", &JsValue::from_f64(ir.model.faces.len() as f64))?;
    set(&out, "surfaceCount", &JsValue::from_f64(ir.model.surfaces.len() as f64))?;
    Ok(out.into())
}
