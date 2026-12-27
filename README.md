# HybridCAM

**Precision 2.5D, 3D Relief, Fusion-Style Parametric CAD, Dedicated Woodworking Suite & Direct CNC Control — All in One Desktop App.**

HybridCAM is a fast, offline-first CAD/CAM desktop application built with **React + TypeScript + Three.js** and a **Rust / Tauri** CAM, simulation, and native USB serial backend — supporting both **64-bit Windows** and **32-bit Windows 7+**.

---

## Key Features

### 1. Design (Autodesk Fusion 360-Style Parametric CAD + Photo/Relief)
- **Unified Fusion 360 Command Ribbon**: Docked CAD ribbon with **`SOLID`**, contextual **`SKETCH`**, and **`PHOTO / RELIEF`** tabs, **`CREATE ▾ / MODIFY ▾ / CONSTRUCT ▾ / INSPECT ▾ / INSERT`** menus, **`S` Design Shortcuts Search**, **Keyboard Shortcuts Cheat-Sheet (`?`)**, **Right-Click Context Menu**, **ViewCube**, **Browser Tree** (with inline rename, reorder & plane badges), and **Bottom Parametric Timeline** with **Rollback Marker** & feature suppression.
- **Parametric Expression Engine (`fx Change Parameters`)**: Define named parameters (`wall`, `hole_d`, `fillet_r`) and math formulas (`stock_w - wall * 2`, `sin`, `cos`, `sqrt`) bound live to any sketch or 3D solid dimension.
- **Interactive 2D Sketching (XY / XZ / YZ Planes)**:
  - Pick **color-coded 3D Origin Planes (`XY` Top, `XZ` Front Vertical, `YZ` Right Vertical)**, **Construction Offset Planes**, or **any 3D Solid Top Face** to start sketching.
  - **2D Planar Region Decomposition**: Automatically splits overlapping, intersecting, line-divided, and nested sketches into disjoint highlightable & extrudable regions (`A ∩ B`, `A \ B`, inner/outer frames) with deterministic hover selection and zero flicker.
  - **Fusion-Style Interaction & Tools**: `Line`, `2-Point Rect`, `Center Rect`, `Circle`, `Arc`, `Fit-Point Spline`, `Slot`, `Polygon`, and `Text` with **Adaptive Zoom Grid**, **Snap-to-Grid Pointer**, live **Inference Symbols** (`⊙ Origin`, `□ Endpoint`, `△ Midpoint`, `◎ Center`, `― Horiz`, `| Vert`, `∟ 90°`), **Numpad-Safe Floating Dimension Entry (`Tab` / `Enter`)**, clickable W/H/Ø pills, **Window & Crossing Box Selection**, **Polyline/Polygon Tangent-Arc Fillet & 45° Chamfer**, **2D Measure Caliper (`I`)**, **Exact `Project 3D (P)`**, **2D Trace Reference Image Canvas** (calibrated PNG/JPG underlay), **Consistent `mm` / `in` Units**, **Construction Geometry (`X`)**, **Polyline Offset**, **Trim (`T`)**, **Mirror X/Y**, **Copy/Paste (`Ctrl+C`/`Ctrl+V`)**, and **DXF / SVG Import & Export**.
- **Advanced 3D Solid Modeling**:
  - Live-preview **Operation Dialogs** (`OK / Cancel`) + draggable **3D Pull Arrow** for **Multi-Profile Extrude** (`Ctrl+Click`, `Shift+Click`, or Box-Select multiple regions; vertical `±Z` on `XY` and horizontal `±Y`/`±X` on `XZ`/`YZ` planes; `One Side / Symmetric / Two Sides` + `Draft/Taper`), **Sketch-Driven Revolve**, **True Body-Driven Shell**, **Click-to-Place Holes (`H`)** (`Simple / Counterbore / Countersink` + metric/imperial bolt presets), **Press/Pull (`Q`)**, **Move / Copy (`M`)** with synced 3D Gizmo, `Loft`, `Sweep`, `Rib`, `Emboss Text (3D)`, `Fillet (Rounded)`, `Chamfer (45°)`, `Combine`, **True CSG `Split Body`**, `Scale`, `Align`, `Rectangular & Circular Patterns`, `Mirror`, `Section Analysis`, `Appearance / Material Library`, **CNC Machinability Check**, and **`.STL` / `.3MF` Export**.
- **Photo / Relief Mode**: Multi-layer depth-map compositing (`Merge High`, `Add`, `Subtract`, `Merge Low`), built-in shapes, text layers, `.SVG` import, 2D brush sculpting (`Raise +`, `Lower -`, `Smooth`), double-click resize with top-layer **Machine Bed Outline**, alignment, **Trim Bed**, and edge feathering.

### 2. Woodworking Suite (Plywood, Inlays & Shop Wizards)
- **Plywood & Flat-Pack Studio**:
  - **7 Parametric Builders**: **Finger-Joint Box** (lid & dividers), **Cabinet Carcass** (stopped dados, rear rabbet, toe-kick & **32 mm shelf-pin drill arrays**), **Slotted Flat-Pack Furniture** (Cross Stool, Laptop Stand, Desk Organizer), **3D Waffle Slicer**, **90° V-Groove Mitre-Fold Box**, **Kerf Bending / Living Hinge** (straight, wave, honeycomb + grain safety warning), and **5-Slot Joint Fit Tolerance Comb**.
  - **Automatic Dogbone & T-Bone Corner Reliefs**, caliper-measured sheet thickness & fit tolerance, grain-direction indicator, **Multi-Sheet 2D Nesting** (grain-lock & utilization `%`), live **Flat Cut-Sheet ↔ 3D Assembled** toggle, and 1-click **Send Sheet to Toolpaths** (auto-ordered Drilling → Dados → V-Fold/Labels → Inside → Outside with Tabs).
- **Inlay Studio**:
  - **Tapered V-Carve Inlay** with interactive cross-section cutaway diagram, **3:2:1 ratio presets**, **Bottom Glue-Gap safety warnings**, **V-Bit Flat-Tip compensation**, and **Test-Fit Troubleshooter** (*Too Tight* / *Too Loose*).
  - **Straight-Bit Pocket Inlays** (auto-rounded corners `R ≥ bitRadius` + radial glue clearance) and **Butterfly / Bowtie (Dutchman) Key** generator with batch plug cutting.
  - **Dual-Wood Contrast Preview** (Walnut, Maple, Cherry, Oak, Padauk, Purpleheart, Ebony), direct SVG/DXF import, and separate 1-click **Send Female Base** & **Send Male Plug (Auto-Mirrored + Outer Cutout Frame)** jobs.
- **Woodworking Wizards & Shop Utilities**:
  - **Spoilboard Surfacing & Slab Flattening** (Raster X/Y or Spiral-In + optional **MFT 20 mm Bench Dog** or **Threaded Insert** grid).
  - **Cutting Board & Serving Tray Builder** (rounded board, Ballnose **Juice Groove**, **Dish Tray Pocket**, and recessed underside finger handles).
  - **Safe-Retract Keyhole Wall Slots** (plunges at entry → feeds slot → returns to entry at full depth → retracts safely).
  - **Fluted, Reeded, Wave, Scallop & Basketweave Panels** (ramped Ballnose strokes).
  - **CNC Joinery Library** (Rounded-End Mortise & Loose Tenon, Sliding Dovetail with safe air lead-in/out) & **Two-Sided Flip Dowel-Pin Alignment Helper**.

### 3. 3D Relief & Mesh Sculpting
- Import **PNG / JPG / TIFF / EXR** depth maps (auto-fit to bed) and **Binary/ASCII `.STL`** meshes.
- Controls for **Carving Depth**, **Base Height**, **Detail Sharpen**, **Micro-Contrast**, **Pillow Rounding**, **Gamma**, **JPG De-Blocking**, **Detail-Protected Smoothing**, **Draft Angle**, **Auto-Flat Plane Tilt**, and **Base Removal** (clamped cleanly to material thickness).
- Direct **3D Viewport Sculpting** (`Raise`, `Carve`, `Smooth`, `Flatten`, `Pinch`, `Inflate`) and live **Cross-Section Z-Profile**.
- **Mesh Detail** up to **Master 6K (`1536px`)** with auto-draft during slider drags.

### 4. Multi-Op Toolpaths
- **1-Click CAM Templates** (built-in + save your own custom multi-op templates) and **Per-Operation Target Sketch / Region Pickers**.
- **15 Machining Strategies**: `3D Roughing`, `2D Adaptive`, `2D Offset + Arcs (G2/G3)`, `3D Parallel Finishing`, `3D Spiral`, `3D Steep & Shallow`, `3D Pencil`, `True V-Carving` (with **Start Depth** for V-Carve Inlay plugs), `PhotoVCarve`, `2D Pocket`, `2D Contour + Tabs`, `Peck Drilling (Holes)`, `Spoilboard / Slab Surfacing`, `Safe-Retract Keyhole Slot`, and `Fluted / Wave Panel`.
- **Endmill Library + Cut Profiles**: Built-in and persistent custom endmills (including `1"`/`1.5"` surfacing flycutters & `3/8"` keyhole bit), saveable Cut Profiles, live **Chip-Load (`mm/tooth`) Optimal / Rubbing / Overload** badge, MRR / scallop telemetry, and **Machine Limit Warnings**.

### 5. Dexel Simulation
- Real-time material removal with **Material View** & **Stock Heatmap** (`Uncut`, `On Target`, `Gouge`), **Target Design Overlay**, **0 ms Cross-Section Slice (X/Y)**, **Hold-Down Clamp Collision Check**, and animated toolpath playback.

### 6. Post-Processor & G-Code Export
- Built-in dialects (**GRBL**, **Marlin**, **LinuxCNC**, **Mach3/4**, **Masso G3**, **Fanuc/ISO**) plus **Custom Post-Processors** (custom headers/footers, `;` or `(...)` comments, coordinate decimals, `N`-line numbering).
- **Vectric-style 5-Dot XY Datum** (`Top-Left`, `Top-Right`, `Center`, `Bottom-Left`, `Bottom-Right`) and **Side-View Z-Zero** (`Material Surface` vs `Machine Bed`).
- Export combined G-code, **Split by Tool**, **HTML Setup Sheet**, and **3D `.STL` / `.3MF`**.

### 7. Run CNC (Native Windows USB Sender)
- Connect directly to **GRBL / grblHAL / FluidNC** controllers over Windows `COM` ports.
- Live **Work / Machine DRO**, `X± / Y± / Z±` jogging + **Keyboard Jogging** (`Arrow` keys = X/Y, `PgUp`/`PgDn` = Z, `Space` = instant GRBL Feed Hold `!`), **Frame Job Boundary Dry-Run (Spindle OFF)**, **Zero X/Y/Z/All**, **Z Touch-Plate Probe (`G38.2`)**, spindle test, G-code job streaming (`Start`, `Pause !`, `Resume ~`, `Stop`), live feed/spindle overrides, and **real-time 3D tool tracking**.

### 8. Settings & Themes
- **4 Built-in Themes**: `Midnight Pro`, `Miami Vice`, `CNC Amber`, and `Studio Light`.
- **Machine Setup & Limits**: Presets (`3018 Pro`, `Shapeoko 4 XL`, `MPCNC / PrintNC`, `1200×1200 Router`), independent saved bed size, travel/RPM/feed limits, optional auto-clamp, spindle dwell, `M8`/`M9` coolant, and end-of-job park.
- **Backup & Restore Setup (`.json`)** and **Save-Before-Closing Prompt** with *Don't ask again*.

---

## Keyboard Shortcuts
- `Ctrl+S`: Save Project (`.hcam`)
- `Ctrl+Z` / `Ctrl+Y`: Undo / Redo (CAD 3D, Sketch, Photo & 3D Sculpt)
- `Ctrl+C` / `Ctrl+V` / `Delete`: Copy, Paste & Multi-Delete sketches/bodies
- `S`: Open **Design Shortcuts** search popup (in Design CAD)
- `K` / `E` / `Q` / `M` / `F` / `H` / `A` / `I`: `Create Sketch`, `Extrude`, `Press/Pull`, `Move / Copy`, `Fillet`, `Hole`, `Appearance`, `Measure` (in SOLID)
- `V` / `L` / `R` / `C` / `U` / `T` / `D` / `I` / `X` / `P` / `G`: `Select`, `Line`, `Rect`, `Circle`, `Slot`, `Trim`, `Dimension`, `Measure`, `Construction`, `Project 3D`, `Grid Snap` (in SKETCH)
- `Ctrl+Click` / `Shift+Click`: Multi-select sketch profiles for Extrude
- `Tab` / `Enter` / `Esc`: Switch size fields / commit / cancel in Sketch dimension prompts
- `Space`: Play / Pause Simulation (on **Simulate** tab) or Instant GRBL Feed Hold `!` (on **Run CNC** tab)
- `Arrows` / `PgUp` / `PgDn`: Keyboard Jog X/Y/Z (on **Run CNC** tab)

---

## Building from Source

### Prerequisites
- **Node.js** 18+
- **Rust** (`stable-x86_64-pc-windows-gnu` on Windows with MinGW-w64; optional `i686-pc-windows-gnu` target + MinGW-w32 MSVCRT for 32-bit Windows 7+ builds)

### Commands
```bash
# 1. Install frontend dependencies & build
cd app
npm install
npm run build

# 2. Run Rust workspace tests
cd ..
cargo test --workspace

# 3. Build 64-bit desktop app
cd app/src-tauri
cargo build --release

# 4. Build 32-bit Windows 7+ compatible desktop app
cargo build --release --target i686-pc-windows-gnu
```

---

## Documentation
- See [docs/USER_GUIDE.md](docs/USER_GUIDE.md) for the complete step-by-step manual.

## License
HybridCAM is dual-licensed: **Free for Personal, Hobbyist, and Educational Use**; **Paid Commercial License required for Business/Commercial Use**. See [LICENSE](LICENSE) for full terms.
