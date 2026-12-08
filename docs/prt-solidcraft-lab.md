# Experimental Siemens NX PRT decoder lab

## Isolation

This experiment lives on `experiment/prt-lab-solidcraft`. It does not modify `index.html`, `sw.js`, `babylon-lab.html`, the existing `nx-wasm/` output, or the current PRT decoder.

## Candidate

Upstream: https://github.com/41Opty41/solidcraft-parasolid  
Pinned upstream revision: `aff3d7869e85960893a16a6e9547f4ee547fe69f`  
Core crate: `xtopen-core`  
License: MIT OR Apache-2.0 (upstream dual license).

The upstream source contains a native NX PRT container reader in `crates/xtopen-core/src/prt.rs`. It advertises SPLMSSTR and legacy OLE2/CFB containers, extracts Parasolid XT streams, builds B-rep topology, supports assembly instances and appearances, and tessellates B-rep to triangle meshes. This is a different implementation from the existing cadmpeg adapter.

## Browser adapter

`wasm/prt-solidcraft/` is a small Apache-2.0 adapter around the pinned upstream core. It accepts raw bytes, calls `extract_prt_brep`, tessellates the result, and returns positions, normals, colors, indices, edge lines, topology counts and warnings to JavaScript.

`prt-solidcraft-lab.html` is an isolated local-file test page that renders returned mesh data with Babylon.js. It is not linked from the production app and is not included in the service-worker cache.

## Build

GitHub Actions workflow: `.github/workflows/build-prt-solidcraft-wasm.yml`. It compiles the adapter for `wasm32-unknown-unknown` and commits generated browser assets into `prt-solidcraft-wasm/`.

## Validation still required

- GitHub Actions must complete successfully; a source commit alone is not proof of a successful WASM build.
- The exact user PRT file has not yet been run through this adapter in the current environment.
- Compare body/face/instance counts and the rendered model with Native CAD Viewer / Innerscene / CADProps.
- Check iPhone Safari memory, load time and touch controls.
- Verify assembly transforms and component colors on a known multi-part file.
- Review upstream changes before updating the pinned revision.

## Safety

No production viewer or cloud endpoint is changed. The test page uses a user-selected local file and does not upload it.
