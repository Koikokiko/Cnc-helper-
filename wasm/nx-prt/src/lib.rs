// SPDX-License-Identifier: Apache-2.0
//! Browser/WASM adapter for the read-only cadmpeg Siemens NX decoder.

use std::collections::HashSet;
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

/// Estimate a cylindrical face's axial extent from the vertices of its boundary edges.
/// This is a geometric span, not an automatic declaration that the cylinder is a hole.
fn face_axis_extent(
    ir: &cadmpeg_ir::CadIr,
    face: &cadmpeg_ir::topology::Face,
    origin: cadmpeg_ir::math::Point3,
    axis: &cadmpeg_ir::math::Vector3,
) -> Option<(f64, f64)> {
    let loop_ids: HashSet<_> = face.loops.stated().cloned().collect();
    if loop_ids.is_empty() {
        return None;
    }

    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;

    for coedge in &ir.geometry.coedges {
        if !loop_ids.contains(&coedge.owner_loop) {
            continue;
        }
        let Some(edge) = ir.geometry.edges.iter().find(|edge| edge.id == coedge.edge) else {
            continue;
        };
        let Some(ends) = &edge.ends else {
            continue;
        };

        for vertex_id in [&ends.start, &ends.end] {
            let Some(vertex) = ir.geometry.vertices.iter().find(|vertex| vertex.id == *vertex_id) else {
                continue;
            };
            let Some(point) = ir.geometry.points.iter().find(|point| point.id == vertex.point) else {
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

    if min.is_finite() && max.is_finite() && max >= min {
        Some((min, max))
    } else {
        None
    }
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

    let mut input = Cursor::new(data);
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

    for surface in &ir.geometry.surfaces {
        let solved = surface
            .geometry
            .solved()
            .or_else(|| surface.geometry.solved_cache());

        match solved {
            Some(SolvedSurfaceGeometry::Cylinder(cylinder)) => {
                let origin = cylinder.origin().get();
                let axis = cylinder.frame().axis().as_raw();
                let attached_faces: Vec<_> = ir
                    .geometry
                    .faces
                    .iter()
                    .filter(|face| face.surface == surface.id)
                    .collect();
                let face_ids: Vec<String> = attached_faces
                    .iter()
                    .map(|face| face.id.to_string())
                    .collect();
                let mut axial_extent: Option<(f64, f64)> = None;
                for face in attached_faces {
                    if let Some((lo, hi)) = face_axis_extent(ir, face, origin, axis) {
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
                    .geometry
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
        "bodyCount": ir.geometry.bodies.len(),
        "faceCount": ir.geometry.faces.len(),
        "surfaceCount": ir.geometry.surfaces.len(),
        "tessellationCount": meshes.length(),
        "triangleCount": triangle_total,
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
    set(&out, "bodyCount", &JsValue::from_f64(ir.geometry.bodies.len() as f64))?;
    set(&out, "faceCount", &JsValue::from_f64(ir.geometry.faces.len() as f64))?;
    set(&out, "surfaceCount", &JsValue::from_f64(ir.geometry.surfaces.len() as f64))?;
    Ok(out.into())
}
