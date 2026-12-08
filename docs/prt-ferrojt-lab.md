# Experimental NX PRT embedded-JT decoder

This isolated experiment complements the SolidCraft Parasolid path.

## Why a second decoder

The existing Cloud diagnostic for `ISMIA_301_156_023_KORPUS_op135.prt` found embedded legacy JT documents (JT 9.4) in a 56-entry index stream. The Parasolid-only extractor does not decode those display-JT documents. This adapter:

1. Opens the outer OLE2/CFB or SPLMSSTR PRT container using the pinned SolidCraft reader.
2. Locates `JT` / `DisplayJT` streams.
3. Splits the legacy version-8 index into individual embedded JT documents.
4. Reads each document in memory with FerroJT.
5. Exports the first document that yields mesh geometry to GLB for Babylon.js.

## Dependencies

- `xtopen-core`: MIT OR Apache-2.0, pinned at `aff3d7869e85960893a16a6e9547f4ee547fe69f`.
- `FerroJT`: MIT OR Apache-2.0, pinned at `6636980f56929c6d9aed66b785a63c22430b920f`.

## Validation boundary

GitHub Actions compiles the browser WebAssembly adapter. That verifies compilation only. It does not prove that the target PRT's embedded JT stream is accepted or that it contains renderable geometry. The actual target file must be processed before claiming a successful import.
