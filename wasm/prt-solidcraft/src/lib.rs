// SPDX-License-Identifier: Apache-2.0
//! Isolated experimental adapter: Siemens NX PRT -> tessellated mesh for Babylon.js.
//! The source PRT is parsed locally in the browser and is never uploaded.

use serde::Serialize;
use wasm_bindgen::prelude::*;
use xtopen_core::{extract_prt_brep, tessellate_brep};

#[derive(Serialize)]
struct MeshOut {
    positions: Vec<f32>,
    normals: Vec<f32>,
    colors: Vec<f32>,
    indices: Vec<u32>,
    edge_lines: Vec<f32>,
}

#[derive(Serialize)]
struct DecodeOut {
    container: String,
    bodies: usize,
    assemblies: usize,
    instances: usize,
    faces: usize,
    edges: usize,
    vertices: usize,
    meshes: Vec<MeshOut>,
    warnings: Vec<String>,
}

#[wasm_bindgen]
pub fn decode_prt(bytes: &[u8]) -> Result<JsValue, JsValue> {
    if bytes.is_empty() {
        return Err(JsValue::from_str("Файл пустой."));
    }
    let model = extract_prt_brep(bytes)
        .map_err(|e| JsValue::from_str(&format!("NX PRT: {e}")))?;
    if model.faces.is_empty() {
        return Err(JsValue::from_str(
            "Контейнер прочитан, но B-rep грани не извлечены.",
        ));
    }
    let mesh = tessellate_brep(&model, 48);
    if mesh.render_positions.is_empty() || mesh.render_indices.is_empty() {
        return Err(JsValue::from_str(
            "B-rep извлечён, но триангуляция не создала отображаемую сетку.",
        ));
    }
    let out = DecodeOut {
        container: model.header.format_kind.clone(),
        bodies: model.bodies.len(),
        assemblies: model.assemblies.len(),
        instances: model.instances.len(),
        faces: model.faces.len(),
        edges: model.edges.len(),
        vertices: model.vertices.len(),
        meshes: vec![MeshOut {
            positions: mesh.render_positions,
            normals: mesh.render_normals,
            colors: mesh.render_colors,
            indices: mesh.render_indices,
            edge_lines: mesh.edge_lines,
        }],
        warnings: model.warnings.iter().map(|w| format!("{}: {}", w.code, w.message)).collect(),
    };
    serde_wasm_bindgen::to_value(&out)
        .map_err(|e| JsValue::from_str(&format!("Ошибка сериализации результата: {e}")))
}
