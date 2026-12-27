<div align="center">

![HybridCAM — Offline Parametric CAD, Woodworking Suite, 3D Relief & Direct GRBL CNC](docs/images/hybridcam-banner.svg)

# HybridCAM

**Offline-first 2.5D/3D CNC CAD/CAM & Woodworking Desktop App — No Cloud, No Subscription, No Lag.**

[![Latest Release](https://img.shields.io/github/v/release/BrutaliAtklats/hybridcam?style=for-the-badge&color=0284c7)](https://github.com/BrutaliAtklats/hybridcam/releases/latest)
[![CI Build & Tests](https://img.shields.io/github/actions/workflow/status/BrutaliAtklats/hybridcam/ci.yml?branch=main&style=for-the-badge&label=CI%20Build)](https://github.com/BrutaliAtklats/hybridcam/actions)
[![Downloads](https://img.shields.io/github/downloads/BrutaliAtklats/hybridcam/total?style=for-the-badge&color=16a34a)](https://github.com/BrutaliAtklats/hybridcam/releases/latest)
[![Platform](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-Win64%20%2F%20Win32%20%2F%20Apple%20Silicon%20%2F%20x64-f59e0b?style=for-the-badge)](https://github.com/BrutaliAtklats/hybridcam/releases/latest)
[![Built With](https://img.shields.io/badge/Rust%20%2B%20Tauri%20%2B%20Three.js-1e293b?style=for-the-badge)](https://github.com/BrutaliAtklats/hybridcam)
[![License](https://img.shields.io/badge/Personal%20%26%20Hobbyist-Free-22c55e?style=for-the-badge)](LICENSE)

[**▶ Try Live in Browser (No Download)**](https://brutaliatklats.github.io/hybridcam/demo/) · [**Download for Windows (Free for Hobbyists)**](https://github.com/BrutaliAtklats/hybridcam/releases/latest) · [**Project Website**](https://brutaliatklats.github.io/hybridcam/) · [**User Guide**](docs/USER_GUIDE.md) · [**Discussions**](https://github.com/BrutaliAtklats/hybridcam/discussions)

</div>

---

## Quick Download (Portable — No Install Needed)

Download the latest portable zip from **[GitHub Releases](https://github.com/BrutaliAtklats/hybridcam/releases/latest)**, extract all files to a folder, and double-click `hybridcam-desktop.exe`:

| Edition | Best For | Download |
|---|---|---|
| **Windows 64-bit Portable** | Windows 10 / 11 modern PCs | [**Download Win64 Portable (.zip)**](https://github.com/BrutaliAtklats/hybridcam/releases/latest/download/HybridCAM-v0.2.0-Windows-64bit-Portable.zip) |
| **Windows 32-bit Portable** | Older shop PCs & **Windows 7+ (x86)** | [**Download Win32 / Win7+ Portable (.zip)**](https://github.com/BrutaliAtklats/hybridcam/releases/latest/download/HybridCAM-v0.2.0-Windows-32bit-Win7-Portable.zip) |
| **macOS Apple Silicon** | M1 / M2 / M3 / M4 Macs | [**Download macOS (.dmg)**](https://github.com/BrutaliAtklats/hybridcam/releases/latest/download/HybridCAM-v0.2.0-macOS-AppleSilicon.dmg) |
| **Linux x86_64** | Ubuntu / Debian / Arch / Fedora | [**Download Linux (.tar.gz)**](https://github.com/BrutaliAtklats/hybridcam/releases/latest/download/HybridCAM-v0.2.0-Linux-x86_64.tar.gz) |

Or install via **Scoop** on Windows:
```powershell
scoop install https://raw.githubusercontent.com/BrutaliAtklats/hybridcam/main/scoop/hybridcam.json
```

### Free Browser CNC Tools & Live Demo (No Install Needed)
- **[▶ HybridCAM Live Browser Demo](https://brutaliatklats.github.io/hybridcam/demo/)** *(Full Plywood Studio, Inlay Studio, Wizards & 3D CAD in WebGL!)*
- **[Spoilboard Surfacing G-Code Generator (.nc)](https://brutaliatklats.github.io/hybridcam/tools/spoilboard-gcode.html)**
- **[Plywood Finger-Joint Box SVG & DXF Generator (With Dogbones)](https://brutaliatklats.github.io/hybridcam/tools/finger-box-svg.html)**
- **[Safe-Retract Keyhole Wall-Slot G-Code Generator (.nc)](https://brutaliatklats.github.io/hybridcam/tools/keyhole-gcode.html)**
- **[Butterfly / Bowtie (Dutchman) Key SVG & DXF Generator](https://brutaliatklats.github.io/hybridcam/tools/bowtie-svg.html)**
- **[V-Carve Inlay Depth & Glue-Gap Calculator](https://brutaliatklats.github.io/hybridcam/tools/inlay-calculator.html)**
- **[CNC Woodworking Feeds, Speeds & Chip-Load Calculator](https://brutaliatklats.github.io/hybridcam/tools/feeds-speeds.html)**
- **[Plywood Kerf-Bending & Living Hinge Calculator](https://brutaliatklats.github.io/hybridcam/tools/kerf-bend.html)**

Want to try a real project right away? Open any of the 3 ready-to-cut `.hcam` sample files in [`examples/`](examples/README.md)!

---

## Screenshots

| Plywood & Flat-Pack Studio (Auto Dogbones + Nesting) | V-Carve Inlay Studio (Live Cross-Section & Glue-Gap Math) |
|---|---|
| ![Plywood & Flat-Pack Studio](docs/images/screen-plywood-studio.png) | ![Inlay Studio](docs/images/screen-inlay-studio.png) |

| Woodworking Wizards (Spoilboard & 20 mm MFT Grid) | Smart Job Setup (5-Dot XY Datum & Auto Feeds/Speeds) |
|---|---|
| ![Woodworking Wizards](docs/images/screen-wizards-spoilboard.png) | ![New CNC Job Setup](docs/images/screen-job-setup.jpg) |

---

## Why HybridCAM? (Honest Comparison)

Most CNC woodworkers and makers have to juggle 3–4 separate programs (CAD + Inlay calculator + Box/Nesting generator + Relief tool + G-code sender) or pay hundreds per year. **HybridCAM puts the entire workflow into one fast, 100% offline native Rust + WebGL desktop app:**

| Capability | **HybridCAM** | VCarve Pro ($699) | Carbide Create Pro ($360) | Fusion 360 (Cloud) |
|---|:---:|:---:|:---:|:---:|
| **100% Offline Desktop App (No Login / Cloud)** | **Yes** | Yes | Yes | No |
| **Free for Personal & Hobbyist Use** | **Yes** | No | Core only | Limited |
| **Fusion-Style Parametric 2D Sketch + 3D Solid CAD** | **Yes** | 2.5D only | 2.5D only | Yes |
| **Plywood Flat-Pack Builders + Auto Dogbones + Nesting** | **Yes (Built-in)** | Nesting + Dogbones | Manual | Plugins required |
| **V-Carve Tapered Inlay Calculator & Auto-Mirrored Plugs** | **Yes (Built-in)** | Yes | Yes (Pro) | Manual |
| **Cutting Board / Keyhole / Fluted / Spoilboard Wizards** | **Yes (Built-in)** | Gadgets | Manual | Manual |
| **3D Relief & Photo-to-Carving Sculpting** | **Yes (Up to 6K)** | Aspire only ($1,995) | Pro only | Limited |
| **Direct USB GRBL / grblHAL / FluidNC Sender + Probe** | **Yes (Built-in)** | No | Separate app | No |
| **Runs on Older 32-bit Windows 7 Shop Laptops** | **Yes** | No | No | No |

---

## Key Features

### 1. Complete 6-Tab Woodworking Suite (Plywood, Cut-List & Lumber, Templates & Jigs, Inlays, Wizards & Feeds)
- **Plywood & Cabinets Studio (11 Real 3D Extruded Builders)**:
  - **Finger-Joint Box** (interlocking tabs, lid & dividers), **Cabinet Carcass** (stopped dados, rear rabbet, toe-kick & **32 mm shelf-pin drill arrays**), **Drawer Box** (rabbeted or finger-jointed, bottom groove dado, **Blum Tandem/Movento undermount rear slide notches** & pull holes), **Shaker Door & 35 mm Euro Hinges** (stepped panel pocket + back-side 35 mm concealed cup hinges & pilots), **French Cleat Wall & Tool Racks** (drill holster, clamp rack, shop shelf), **Tambour Roll-Top Door** (linked slats + **90° curved side-panel track grooves**), **Slotted Flat-Pack Furniture** (Cross Stool, Laptop Stand, Desk Organizer), **3D Waffle Slicer**, **90° V-Groove Mitre-Fold Box** (animated 3D unfold), **Kerf Bending / Living Hinge** (**Back-Side V-Groove Kerf Bit `15°–90°`**, **Back-Side Flat Relief Kerfs**, and Through Living Hinges with **animated 3D bending preview**), and **5-Slot Joint Fit Tolerance Comb**.
  - **Automatic Non-Self-Intersecting Dogbone & T-Bone Corner Reliefs**, caliper-measured sheet thickness & fit tolerance, **Multi-Sheet 2D Nesting**, interactive **WebGL 3D Exploded / Bending Preview**, 1-click **Open in Cut-List & Cost**, and **Send Sheet to Toolpaths**.
- **Cut-List, Sheet Cost & Rough Lumber (Board-Feet) Planner**:
  - **Sheet Goods Optimizer**: Multi-sheet nesting with kerf compensation, `T/B/L/R` edge-banding length & border map, sheet/hardware cost estimator, reusable offcut detection, **Export CSV**, **Printable Shop Sheet (PDF/HTML)**, and **Send Sheet to CNC Toolpaths**.
  - **Solid Hardwood Lumber (S4S) Planner**: Board-foot calculator for `4/4`, `5/4`, `6/4`, and `8/4` rough lumber with species \$/BF presets, milling waste factor, glue-up strip counts, and lumberyard CSV export.
- **Templates & Shop Jigs (SVG / DXF / 3D → Router Template)**:
  - Import custom **SVG / DXF** files, use **Design 2D Sketches** (1-click **Send to Woodworking** right from Sketch Palette!), or slice **Design 3D Solids** into MDF/acrylic router templates with **Brass Guide-Bushing Offset Compensation** (`±(BushingOD − BitØ)/2`), registration dowel holes, centerlines & engraved specs.
  - Built-in CNC shop jigs: **Bent-Lamination Male + Female Curved MDF Forms** (with springback compensation & alignment dowels), **4-in-1 Corner Radius Jig**, **35 mm Euro Cup-Hinge Drill Jig**, **CNC T-Track Hold-Down Clamps**, and **Circle-Cutting Router Compass**.
- **Inlay Studio**:
  - **Tapered V-Carve Inlay** with interactive dry-fit cross-section cutaway, **3:2:1 ratio presets**, **Bottom Glue-Gap warnings**, **V-Bit Flat-Tip compensation**, and **Test-Fit Troubleshooter**.
  - **Straight-Bit Pocket Inlays** and **Butterfly / Bowtie (Dutchman) Key** generator with batch plug cutting, **Dual-Wood Contrast Preview**, SVG/DXF import, and separate **Female Base** & **Auto-Mirrored Male Plug** toolpaths.
- **12 Shop Wizards & Utilities**:
  - **Spoilboard & Slab Flattening** (+ **20 mm MFT Bench Dog** / threaded insert grid), **Cutting Board & Serving Tray** (Top/Underside face view, Ballnose juice groove, dish pocket & finger handles), **EDC & Valet Catch-All Tray** (3 bays + **Ø56.4 mm MagSafe puck recess**), **End-Grain Cutting Board Glue-Up Planner** (*Brick, Checkerboard, Chevron, Chaos* + Phase 1/2 cut schedule), **Router-Bit & Tool Organizer Tray** (`1/4"` & `1/2"` sockets + wrench pocket), **Picture Frame** (artwork rabbet, keyhole & half-lap/45° spline corners), **CNC Half-Blind & Through Dovetails** (vertical overhang fixture), **3D Relief Sign Plaque Builder** (*Arch, Oval, Shield, Tavern, Rect* + raised border & keyhole), **Safe-Retract Keyhole Wall Slots**, **Fluted / Wave / Scallop / Basketweave Panels**, **CNC Joinery Library**, and **Two-Sided Flip Dowel-Pin Alignment**.
- **Built-In Feeds & Speeds + Chip-Load Calculator**:
  - 8 woodworking/plastic materials, 7 cutter styles, machine rigidity presets, visual **Chip-Load Health Gauge** (*Rubbing / Sweet Spot / Overload*), multi-material cheat sheet, and **1-click Apply Feeds & Speeds to Active Toolpaths**.

### 2. Design (Autodesk Fusion 360-Style Parametric CAD + Photo/Relief)
- **Unified Fusion 360 Command Ribbon**: Docked CAD ribbon with **`SOLID`**, contextual **`SKETCH`**, **`PHOTO / RELIEF`**, and **`→ WOODWORKING ▾`** one-click handoff menu (send custom sketches or 3D solids straight to Router Template, Inlay Studio, Waffle Slicer, or Cut-List), **`CREATE ▾ / MODIFY ▾ / CONSTRUCT ▾ / INSPECT ▾ / INSERT`** menus, **`S` Design Shortcuts Search**, **Keyboard Shortcuts Cheat-Sheet (`?`)**, **Right-Click Context Menu**, **ViewCube**, **Browser Tree**, and **Bottom Parametric Timeline** with **Rollback Marker** & feature suppression.
- **Parametric Expression Engine (`fx Change Parameters`)**: Define named parameters (`wall`, `hole_d`, `fillet_r`) and math formulas (`stock_w - wall * 2`, `sin`, `cos`, `sqrt`) bound live to any sketch or 3D solid dimension.
- **Interactive 2D Sketching (`XY` / `XZ` / `YZ` Planes)**:
  - Color-coded 3D Origin Planes (`XY` Top, `XZ` Front Vertical, `YZ` Right Vertical), Construction Offset Planes, or any 3D Solid Top Face.
  - **2D Planar Region Decomposition** automatically splits overlapping, intersecting, line-divided, and nested sketches into disjoint highlightable & extrudable profiles (`A ∩ B`, `A \ B`, inner/outer frames).
  - `Line`, `2-Point Rect`, `Center Rect`, `Circle`, `Arc`, `Fit-Point Spline`, `Slot`, `Polygon`, and `Text` with **Snap-to-Grid Pointer**, live **Inference Symbols**, **Numpad-Safe Floating Dimension Entry (`Tab` / `Enter`)**, **Polyline/Polygon Tangent-Arc Fillet & 45° Chamfer**, **2D Measure Caliper (`I`)**, **Exact `Project 3D (P)`**, **2D Trace Reference Image Canvas**, **Consistent `mm` / `in` Units**, **Construction Geometry (`X`)**, **Polyline Offset**, **Trim (`T`)**, and **DXF / SVG Import & Export**.
- **Advanced 3D Solid Modeling**: Live-preview dialogs + draggable **3D Pull Arrow** for **Multi-Profile Extrude** (`Ctrl+Click` / `Shift+Click` / Box-Select; vertical `±Z` on `XY` and horizontal `±Y`/`±X` on `XZ`/`YZ`), **Sketch-Driven Revolve**, **True Body-Driven Shell**, **Click-to-Place Holes (`H`)**, **Press/Pull (`Q`)**, **Move / Copy (`M`)** with synced 3D Gizmo, `Loft`, `Sweep`, `Rib`, `Emboss Text (3D)`, `Fillet`, `Chamfer`, `Combine`, **True CSG `Split Body`**, `Scale`, `Align`, `Patterns`, `Mirror`, `Section Analysis`, **CNC Machinability Check**, and **`.STL` / `.3MF` Export**.

### 3. 3D Relief & Mesh Sculpting
- Import **PNG / JPG / TIFF / EXR** depth maps and **Binary/ASCII `.STL`** meshes.
- Controls for Carving Depth, Base Height, Detail Sharpen, Micro-Contrast, Pillow Rounding, Gamma, JPG De-Blocking, Detail-Protected Smoothing, Draft Angle, Auto-Flat Plane Tilt, and Base Removal.
- Direct **3D Viewport Sculpting** (`Raise`, `Carve`, `Smooth`, `Flatten`, `Pinch`, `Inflate`), **Cross-Section Z-Profile**, and **Mesh Detail up to Master 6K (`1536px`)**.

### 4. Multi-Op Toolpaths & Dexel Simulation
- **15 Machining Strategies**: `3D Roughing`, `2D Adaptive`, `2D Offset + Arcs (G2/G3)`, `3D Parallel Finishing`, `3D Spiral`, `3D Steep & Shallow`, `3D Pencil`, `True V-Carving` (with **Start Depth** for V-Carve Inlay plugs), `PhotoVCarve`, `2D Pocket`, `2D Contour + Tabs`, `Peck Drilling (Holes)`, `Spoilboard / Slab Surfacing`, `Safe-Retract Keyhole Slot`, and `Fluted / Wave Panel`.
- **Per-Operation Target Sketch Pickers**, **1-Click CAM Templates**, live **Chip-Load (`mm/tooth`) Optimal / Rubbing / Overload** telemetry, and **Machine Limit Warnings**.
- **Real-Time Rust Dexel Simulation**: Material View & Stock Heatmap (`Uncut`, `On Target`, `Gouge`), Target Design Overlay, 0 ms Cross-Section Slice (X/Y), Hold-Down Clamp Collision Check, and animated toolpath playback.

### 5. Post-Processor & Direct CNC Control (Run CNC)
- **Built-in Dialects**: **GRBL**, **Marlin**, **LinuxCNC**, **Mach3/4**, **Masso G3**, **Fanuc/ISO** + **Custom Post-Processors**, **5-Dot XY Datum**, **Split by Tool**, **HTML Setup Sheet**, and **`.STL` / `.3MF`**.
- **Native Windows USB Sender**: Connect directly to **GRBL / grblHAL / FluidNC** over `COM` ports with **Work/Machine DRO**, **Keyboard Jogging** (`Arrows` = X/Y, `PgUp`/`PgDn` = Z, `Space` = instant Feed Hold `!`), **Frame Job Boundary Dry-Run (Spindle OFF)**, **Z Touch-Plate Probe (`G38.2`)**, live feed/spindle overrides, and **real-time 3D tool tracking**.

---

## Keyboard Shortcuts
- `Ctrl+S`: Save Project (`.hcam`) · `Ctrl+Z` / `Ctrl+Y`: Undo / Redo · `Ctrl+C` / `Ctrl+V` / `Delete`: Copy, Paste, Multi-Delete
- `S`: **Design Shortcuts** search · `?`: Full Shortcuts Cheat-Sheet
- `K` / `E` / `Q` / `M` / `F` / `H` / `A` / `I`: `Create Sketch`, `Extrude`, `Press/Pull`, `Move / Copy`, `Fillet`, `Hole`, `Appearance`, `Measure` (SOLID)
- `V` / `L` / `R` / `C` / `U` / `T` / `D` / `I` / `X` / `P` / `G`: `Select`, `Line`, `Rect`, `Circle`, `Slot`, `Trim`, `Dimension`, `Measure`, `Construction`, `Project 3D`, `Grid Snap` (SKETCH)
- `Ctrl+Click` / `Shift+Click`: Multi-select sketch profiles for Extrude
- `Space`: Play / Pause Simulation (**Simulate**) or Instant GRBL Feed Hold `!` (**Run CNC**)
- `Arrows` / `PgUp` / `PgDn`: Keyboard Jog X/Y/Z (**Run CNC**)

---

## Building from Source

### Prerequisites
- **Node.js** 18+
- **Rust** (`stable-x86_64-pc-windows-gnu` on Windows with MinGW-w64; optional `i686-pc-windows-gnu` target + MinGW-w32 MSVCRT for 32-bit Windows 7+ builds)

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

## Documentation & Community
- Read the full manual in [docs/USER_GUIDE.md](docs/USER_GUIDE.md).
- Found a bug or want a new woodworking generator or post-processor? Open an [Issue](https://github.com/BrutaliAtklats/hybridcam/issues) — and if HybridCAM saves you time in the shop, **give the repo a ★ Star** so more CNC makers can find it!

## License
HybridCAM is dual-licensed: **Free for Personal, Hobbyist, and Educational Use**; **Paid Commercial License required for Business/Commercial Use**. See [LICENSE](LICENSE) for full terms.
