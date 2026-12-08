# Siemens NX PRT in CNC Helper

## Pipeline

- The user selects a `.prt` file in the existing 3D Viewer.
- The file is read with the browser File API; it is not uploaded.
- `nx-prt-worker.js` starts a module Worker so decoding does not block the viewer.
- The Worker calls the WebAssembly adapter in `wasm/nx-prt/`.
- The adapter uses `cadmpeg-codec-nx 0.6.3` (Apache-2.0) to decode NX containers, Parasolid geometry and available display tessellations.
- Triangle meshes are returned to the existing `gcModelBuild` and Babylon rendering path.
- The compact geometry summary is stored with the model in IndexedDB and restored with the model.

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
