# Changelog

## [v0.2.0] - 2026-12-27
### Added
- **Woodworking Suite (`Woodworking` Tab):**
  - **Plywood & Flat-Pack Studio:** 7 parametric builders (Finger-Joint Box, Cabinet Carcass with stopped dados & 32 mm shelf pins, Slotted Furniture, 3D Waffle Slicer, 90° V-Groove Mitre-Fold Box, Kerf Bending / Living Hinge with grain safety check, 5-Slot Fit Tolerance Comb), automatic Dogbone & T-Bone corner reliefs, Multi-Sheet 2D Nesting, and 1-click Send to Toolpaths.
  - **Inlay Studio:** Tapered V-Carve Inlay calculator with live SVG cross-section cutaway, 3:2:1 presets, bottom glue-gap warnings, V-bit flat-tip compensation, dual-wood contrast preview, auto-mirrored Male Plug toolpaths, Straight-Bit pocket inlays, and Butterfly/Bowtie key batch cutting.
  - **Woodworking Wizards:** Spoilboard & Slab Flattening (+ 20 mm MFT dog-hole / threaded insert grids), Cutting Board & Serving Tray (juice groove, dish pocket, recessed handles), guaranteed Safe-Retract Keyhole Wall Slots, Fluted / Wave / Scallop / Basketweave panels, Mortise & Loose Tenon, Sliding Dovetails, and Two-Sided Flip Dowel alignment.
- **Fusion-Style 2D/3D Parametric CAD Overhaul:**
  - Color-coded XY / XZ / YZ sketch planes + horizontal extrude along Y/X.
  - 2D planar region decomposition for overlapping, intersecting, and nested sketches.
  - `Ctrl+Click` / `Shift+Click` / Box-Select multi-profile Extrude, Sketch-driven Revolve, Body-driven Shell, Click-to-Place Holes (`H`), Press/Pull (`Q`), Polyline/Polygon Fillet & 45° Chamfer, Exact `Project 3D (P)`, 2D Trace Reference Image Canvas, and consistent `mm` / `in` display.
- **CAM & Direct CNC Control:**
  - Native `Surfacing`, safe-retract `Keyhole`, and `Fluted` strategies + `Start Depth` support for V-Carve Inlay male plugs.
  - Per-operation target sketch pickers, live Chip-Load (`mm/tooth`) indicator, **Frame Job Boundary Dry-Run (Spindle OFF)**, and **Keyboard Jogging** (`Arrows` / `PgUp` / `PgDn` + `Space` instant GRBL Feed Hold `!`).
- **32-bit Windows 7+ Compatibility Build:** `i686-pc-windows-gnu` MSVCRT portable release alongside 64-bit Windows.

## [v0.1.0] - Initial Public Release
- Parametric 2D/3D CAD, 3D Relief & Mesh Sculpting (up to 6K), Multi-Op Toolpaths, Rust Dexel Stock Simulation, Multi-Dialect Post-Processor, and Native GRBL USB Sender.
