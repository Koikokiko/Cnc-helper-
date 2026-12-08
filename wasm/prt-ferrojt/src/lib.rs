// SPDX-License-Identifier: MIT OR Apache-2.0
//! Experimental NX PRT embedded-JT extractor and FerroJT decoder.
//! Reads the local PRT bytes, extracts the legacy indexed JT documents, and
//! exports the first document that produces actual mesh geometry to GLB.

use std::path::Path;

use ferrojt::{export, jt::JtFile, Format};
use js_sys::{Object, Reflect, Uint8Array};
use wasm_bindgen::prelude::*;
use xtopen_core::prt::{parse_ole2_cfb, parse_splmsstr, OLE2_MAGIC, SPLMSSTR_MAGIC};

#[wasm_bindgen]
pub fn decode_prt_embedded_jt(bytes: &[u8]) -> Result<JsValue, JsValue> {
    if bytes.is_empty() {
        return Err(JsValue::from_str("Файл PRT пустой."));
    }

    let entries = if bytes.starts_with(OLE2_MAGIC) {
        parse_ole2_cfb(bytes)
    } else if bytes.starts_with(SPLMSSTR_MAGIC) {
        parse_splmsstr(bytes)
    } else {
        return Err(JsValue::from_str("Неизвестный контейнер Siemens NX PRT."));
    }
    .map_err(|e| JsValue::from_str(&format!("Не удалось прочитать контейнер PRT: {e}")))?;

    let mut candidates: Vec<(String, Vec<u8>)> = entries
        .into_iter()
        .filter(|(name, _)| {
            let n = name.to_ascii_uppercase();
            n.contains("DISPLAYJT") || n.ends_with("/JT") || n == "JT"
        })
        .collect();
    candidates.sort_by_key(|(name, _)| {
        if name.to_ascii_uppercase().contains("DISPLAYJT") { 0 } else { 1 }
    });

    if candidates.is_empty() {
        return Err(JsValue::from_str(
            "В контейнере PRT не найдены потоки JT или DisplayJT.",
        ));
    }

    let mut diagnostics = Vec::new();
    for (stream_name, stream) in candidates {
        let documents = match split_legacy_jt_index(&stream) {
            Ok(items) => items,
            Err(error) => {
                diagnostics.push(format!("{stream_name}: {error}"));
                continue;
            }
        };

        for (document_index, document) in documents.iter().enumerate() {
            let version = String::from_utf8_lossy(
                &document[..document.len().min(80)]
            ).trim_matches(char::from(0)).trim().to_string();

            let file = match JtFile::read(Path::new("embedded-jt.prt"), document) {
                Ok(file) => file,
                Err(error) => {
                    diagnostics.push(format!(
                        "{stream_name}, документ {} ({version}): {error}",
                        document_index + 1
                    ));
                    continue;
                }
            };

            let model = file.to_model();
            let mesh_count = model.meshes.len();
            let node_count = model.nodes.len();
            if mesh_count == 0 {
                diagnostics.push(format!(
                    "{stream_name}, документ {} ({version}): сцена содержит {node_count} узлов, но 0 сеток",
                    document_index + 1
                ));
                continue;
            }

            let glb = export::to_format(Format::Glb, &model)
                .map_err(|e| JsValue::from_str(&format!("JT прочитан, но GLB не собран: {e}")))?;

            let result = Object::new();
            Reflect::set(&result, &"glb".into(), &Uint8Array::from(glb.as_slice()))?;
            Reflect::set(&result, &"streamName".into(), &stream_name.into())?;
            Reflect::set(&result, &"jtVersion".into(), &version.into())?;
            Reflect::set(&result, &"documentIndex".into(), &((document_index + 1) as u32).into())?;
            Reflect::set(&result, &"documentCount".into(), &(documents.len() as u32).into())?;
            Reflect::set(&result, &"meshCount".into(), &(mesh_count as u32).into())?;
            Reflect::set(&result, &"nodeCount".into(), &(node_count as u32).into())?;
            Reflect::set(&result, &"glbBytes".into(), &(glb.len() as u32).into())?;
            return Ok(result.into());
        }
    }

    let details = diagnostics.into_iter().take(12).collect::<Vec<_>>().join("\n");
    Err(JsValue::from_str(&format!(
        "Потоки JT найдены, но ни один документ не дал отображаемую геометрию.\n{details}"
    )))
}

fn split_legacy_jt_index(data: &[u8]) -> Result<Vec<&[u8]>, String> {
    if data.len() < 12 {
        return Err("поток короче заголовка индекса".into());
    }
    let version = read_u32(data, 0)?;
    let count = read_u32(data, 4)? as usize;
    if version != 8 || count == 0 || count > 4096 {
        return Err(format!("неизвестный индекс: version={version}, count={count}"));
    }
    let table_end = 12usize
        .checked_add(count.checked_mul(8).ok_or("переполнение таблицы")?)
        .ok_or("переполнение таблицы")?;
    if table_end > data.len() {
        return Err("таблица индекса выходит за размер потока".into());
    }

    let mut offsets = Vec::with_capacity(count);
    let mut previous = 0usize;
    for i in 0..count {
        let offset = read_u32(data, 12 + i * 8 + 4)? as usize;
        if offset < table_end || offset >= data.len() || (i > 0 && offset <= previous) {
            return Err(format!("некорректное смещение документа {}: {offset}", i + 1));
        }
        offsets.push(offset);
        previous = offset;
    }

    let mut documents = Vec::with_capacity(count);
    for i in 0..count {
        let start = offsets[i];
        let end = offsets.get(i + 1).copied().unwrap_or(data.len());
        let document = &data[start..end];
        if document.len() < 105 || !document.starts_with(b"Version ") {
            return Err(format!("документ {} не имеет полного заголовка JT", i + 1));
        }
        documents.push(document);
    }
    Ok(documents)
}

fn read_u32(data: &[u8], offset: usize) -> Result<u32, String> {
    let slice = data.get(offset..offset + 4)
        .ok_or_else(|| format!("нет 4 байт по смещению {offset}"))?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}
