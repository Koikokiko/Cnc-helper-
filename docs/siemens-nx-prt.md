# Siemens NX PRT in CNC Helper

## Pipeline

- The user selects a `.prt` file in the existing 3D Viewer.
- The file is read with the browser File API; it is not uploaded.
- `nx-prt-worker.js` starts a module Worker so decoding does not block the viewer.
- The Worker calls the WebAssembly adapter in `wasm/nx-prt/`.
- The adapter uses `cadmpeg-codec-nx 0.6.3` (Apache-2.0) to decode NX containers, Parasolid geometry and available display tessellations.
- Triangle meshes are returned to the existing `gcModelBuild` and Babylon rendering path.
- The compact geometry summary is stored with the model in IndexedDB and restored with the model.

## Legacy CFB DisplayJT v8

Some older NX CFB files store the `DisplayJT` outer index in a compact v8 layout: a reserved `u32`, then rows containing `value:u32` and `header_offset:u32`. The upstream 0.6.3 reader expects the expanded word-swapped `u64` row layout. The WASM adapter now recognizes this exact compact layout, validates every indexed JT 9.4 document and its segment table, expands the index in a temporary in-memory CFB copy, updates only that copy's stream length, and then passes it to the normal NX decoder. The original PRT bytes are never changed or uploaded.

This compatibility path is deliberately strict: it is used only when the CFB directory contains one `DisplayJT` stream with version 8, a zero reserved word, nonzero row values, monotone offsets, and fully bounded JT documents. Other variants continue through the original decoder unchanged.

## Geometry data

The decoder returns:
- tessellated display meshes for the 3D Viewer;
- counts of bodies, faces, surfaces and triangles;
- analytic cylindrical surfaces with diameter, axis, origin and attached face IDs;
- analytic planes with origin, normal and attached face IDs;
- an estimated axial span for a cylinder, calculated from boundary-edge vertices where available;
- the decoder's loss report.

All coordinates and lengths exposed by the decoder are in millimetres.

## Important limits

- A cylindrical surface is a candidate for hole analysis, not proof that the surface is an internal hole.
- The axial span is a boundary-vertex estimate, not a certified machining depth. Closed edges without endpoint vertices or incomplete topology can leave it unavailable.
- The decoder is read-only and has partial NX format coverage. Its loss report must be checked before using extracted data for machining decisions.
- Assemblies that reference external child parts may not contain inline geometry.
- The initial viewer import is limited to 600,000 triangles to stay within the existing viewer's current capacity.
- A successful WebAssembly build does not replace testing against the user's actual PRT file and on iPhone Safari.

## Dependency and license

The NX decoder comes from `cadmpeg-codec-nx 0.6.3` and `cadmpeg-ir 0.6.3`, Apache-2.0. The license text is included in `third_party/cadmpeg/LICENSE`; attribution is in `THIRD_PARTY_NOTICES.md`.
## Assembly warning interpretation

The upstream 0.6.3 diagnostic currently emits `assembly.components-external` when an `ExternalReferences` directory entry exists and no inline Parasolid stream was recognized. This is a heuristic, not proof that the document is an assembly: an ordinary part can also contain external-reference metadata, and a legacy Parasolid storage variant may not be recognized. The standalone `prt-test.html` therefore presents this condition as **external references found; part/assembly type unconfirmed**. It does not suppress the underlying decoder loss or claim that geometry was extracted. A confirmed assembly classification requires validating the referenced component records and their dependency structure.
