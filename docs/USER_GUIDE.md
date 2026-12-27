# HybridCAM — Detailed User & Workshop Manual

Welcome to **HybridCAM**. This guide walks through every tab, tool, setting, and real-world CNC workflow from blank stock to finished part.

---

## Table of Contents
1. [First Launch & Job Setup](#1-first-launch--job-setup)
2. [3D Viewport & Navigation](#2-3d-viewport--navigation)
3. [Tab 1: Design (Picture · Vectors · 3D Model)](#3-tab-1-design)
4. [Tab 2: 3D Relief & Sculpting](#4-tab-2-3d-relief--sculpting)
5. [Tab 3: Multi-Op Toolpaths](#5-tab-3-multi-op-toolpaths)
6. [Tab 4: Dexel Simulation & Verification](#6-tab-4-dexel-simulation--verification)
7. [Tab 5: Post-Processor & G-Code Export](#7-tab-5-post-processor--g-code-export)
8. [Tab 6: Run CNC (Direct USB Machine Control)](#8-tab-6-run-cnc-usb-sender)
9. [Settings, Themes, Machine Profile & Backups](#9-settings)
10. [Example Workflows](#10-example-workflows)
11. [Keyboard Shortcuts & Troubleshooting](#11-keyboard-shortcuts--troubleshooting)

---

## 1. First Launch & Job Setup

When HybridCAM opens, the **Job Setup** modal lets you define your workpiece:

- **Units**: `mm` (Millimeters) or `in` (Inches).
- **Stock Dimensions**: `Width (X)`, `Depth (Y)`, and `Thickness (Z)`.
  - *Tip*: Your **Machine Bed Size** is saved independently in **Settings → Machine**. Temporary trims (like **Trim Bed**) do not overwrite your saved machine bed.
- **Z-Zero Position (Side-View Dot Selector)**:
  - **Material Surface (Top)**: `Z = 0` is at the top face of your material. Cuts go into negative Z (`-Z`). Best for 3D reliefs, engravings, and V-carving.
  - **Machine Bed (Bottom / Spoilboard)**: `Z = 0` is on the spoilboard. Cuts stay in positive Z above `0`. Best for full-depth cutouts so you never cut into your spoilboard.
- **XY Datum Position (5-Dot Selector)**:
  - Click any of the 5 dots (**Top-Left**, **Top-Right**, **Center**, **Bottom-Left**, **Bottom-Right**) to set where `X0, Y0` sits on your stock. Both the 2D canvas crosshair, 3D XYZ axis triad, and exported G-code shift automatically to match your dot.
- **Stock Material**: Choose **Hardwood**, **Softwood**, **MDF / Plywood**, **Acrylic / HDPE**, or **Aluminum 6061**. Choosing a material automatically loads conservative RPM, feedrate, plunge rate, and stepdown defaults for your tools.

Click the **Job pill** (`✎ 200×150×20 mm · Hardwood`) in the top-left header anytime to reopen Job Setup.

---

## 2. 3D Viewport & Navigation

- **Orbit**: Left-click + Drag
- **Pan**: Right-click + Drag
- **Zoom**: Mouse Scroll Wheel *(can be inverted in **Settings → General**)*
- **Quick Camera Presets** (top-right pill): `Iso`, `Top`, `Front`, `Side` (or press `R` for Iso).
- **Shading Bar** (bottom-left dock):
  - **Clay**: Neutral studio clay to inspect surface smoothness and highlights.
  - **Material**: Realistic wood/plastic/metal finish spheres (`Black Walnut`, `Red Oak`, `Hard Maple`, `American Cherry`, `Aluminum`, `Acrylic`).
  - **Heatmap**: Height color gradient (`Blue = Low`, `Green = Mid`, `Red = High`).
  - **Wire**: Crisp CAD wireframe overlay + silhouette edges.
- **3D Mesh Export** (bottom-right dock): Export your relief or 3D solid directly as binary **`.STL`** or **`.3MF`**.

---

## 3. Tab 1: Design

At the top of **1. Design**, use the **Include** checkboxes (`Picture`, `Vectors`, `3D Solid`) to use one mode alone or combine all three onto the same board.

### A. Picture Mode (Depth Maps & 2D Relief Compositing)
- **+ Picture**: Import `PNG`, `JPG`, `TIFF`, or 32-bit `EXR` depth maps. Uploaded depth maps automatically fit your bed size (`scale: 1.0`, centered).
- **+ Shape**: Insert built-in 3D primitives (`Oval Dish`, `Rect Frame`, `Raised Dome`).
- **Add Text / Import .SVG**: Add raised text layers or import `.svg` artwork as relief shapes.
- **Layer Stack & Combine Modes**:
  - `Merge High`: Keeps whichever layer is higher at each pixel (ideal for overlapping objects).
  - `Add (+)`: Stacks heights together (great for putting text on top of a curved dish).
  - `Subtract (-)`: Recesses the layer into the layer below.
  - `Merge Low`: Keeps the lowest surface.
- **Toolbar Actions**:
  - `Center X` / `Center Y` / `Duplicate`
  - **Trim Bed**: Automatically resizes the stock (`widthMm × depthMm`) to the exact footprint used by your picture(s), removing unused bed margins. Clicking **Reset** or importing a new depth map restores your saved **Machine Bed Size**.
- **Canvas Tool**:
  - `Move`: Drag layers on the 2D board.
  - `Raise +` / `Lower -` / `Smooth`: Paint height adjustments directly on the 2D canvas with adjustable **Brush Size** and **Brush Strength**.
- **Layer Adjustments**: `Weight`, `Scale`, `Pos X/Y`, `Rotation (-90° / 0° / +90° / Flip H / Flip V)`, `Edge Fade (Feather)`, `Brightness`, `Shadow Clip`, and `Highlight Clip`.

### B. Unified Design (CAD) — Autodesk Fusion 360-Style SOLID & SKETCH
- **Command Ribbon**: Full-width dark-gray Fusion ribbon with **`SOLID`** (`CREATE ▾`, `MODIFY ▾`, `CONSTRUCT ▾`, `INSPECT ▾`, `INSERT`) and contextual green **`SKETCH`** (`CREATE`, `MODIFY`, `✓ FINISH SKETCH`) tabs, plus **`fx Parameters`**, **`→ Send to CAM`**, and **`🔍 Search (S)`**.
- **3D Plane Picker (`Create Sketch` / `K`)**: Click any glowing 3D **Origin Plane (`XY Top`, `XY Floor`, `XZ`, `YZ`)**, **Construction Offset Plane**, or **any 3D Solid Top Face** to start sketching directly on that plane with ghost body silhouettes shown underneath.
- **2D Sketching**:
  - Tools: `Select (V)`, `Line (L)`, `2-Pt Rect (R)`, `Center Rect`, `Circle (C)`, `Arc`, `Fit-Point Spline`, `Slot (O)`, `Polygon`, `Text`, `Trim (T)`, `Dim (D)`.
  - **Adaptive Grid & Live Snap Symbols**: Zoom-responsive major/minor grid with magnet-snap pointer and live `⊙ Origin`, `□ Endpoint`, `△ Midpoint`, `◎ Center`, `― Horiz`, `| Vert`, `∟ 90°`, and `=` Square inference badges.
  - **Floating Size Prompt**: After dragging a shape, type exact `W` / `H` dimensions (`Tab` to switch boxes, `Enter` to create, `Esc` to cancel); finish `Line`/`Spline` chains with the floating green `✓` button, `Enter`, `Esc`, or clicking the start point to auto-close.
  - **Sketch Palette**: `Snap to Grid`, `Show Dimensions`, `Construction Line (X)`, Geometric Constraints (`Concentric`, `Equal`, `Horizontal`, `Vertical`), `Project 3D (P)`, `Sketch Pattern` (Rectangular & Circular Bolt Circle), and `Offset` (`+ / -` with `⇄ Flip`).
- **3D Solid Modeling (Operation Dialogs with Live Preview)**:
  - **CREATE**: `Extrude (E)` (`One Side / Symmetric / Two Sides` + `Draft/Taper`), `Revolve`, `Sweep`, `Loft`, `Rib`, `Emboss Text (3D)`, `Hole (H)` (`Simple / Counterbore / Countersink` + `M3–M8 / 1/4"-20` bolt presets), `Box`, `Cylinder`, `Sphere`, `Torus`, `Pipe`, `Wedge`, `Rectangular & Circular Patterns`, `Mirror`, `Stock Blank`.
  - **MODIFY**: `Move / Copy (M)` (`Free / Translate / Rotate` + `Create Copy`), `Fillet (F)`, `Chamfer (45°)`, `Shell`, `Combine`, `Split Body`, `Scale`, `Align`, `Floor Snap`, `Appearance (A)` (per-body materials), and **`fx Change Parameters`** (live formula evaluation like `stock_w - wall * 2`).
  - **Direct 3D Viewport**: Interactive **ViewCube**, **Click-to-Select** bodies & sketches, **Double-Click-to-Edit** bodies, **Section Analysis** live cross-section cut, **Stock Envelope (`⬚ Stock`)**, **Right-Click Context Menu**, **`.STL` Solid Import / Per-Body Export**, **Browser Tree**, **Bottom Parametric Timeline** with **Rollback Marker**, and **1-Click `→ Send to CAM`**.

---

## 4. Tab 2: 3D Relief & Sculpting

- **Import Depth Map / Import .STL**: Load image depth maps or **Binary / ASCII `.STL`** 3D meshes (rasterized automatically onto your stock).
- **Mesh Detail**: Choose `High (640px)`, `Ultra HD (768px)`, `Extreme (1024px)`, `Studio 4K (1280px)`, or `Master 6K (1536px)`. While adjusting sliders above `640px`, HybridCAM previews at `384px` for smooth responsiveness and snaps to full resolution automatically.
- **Key Relief Sliders**:
  - `Carving Depth (Z Height)`: Total vertical range from deepest valley to highest peak.
  - `Base Height Offset`: Shifts the entire relief up or down relative to `Z=0`.
  - `Detail Sharpen` & `Micro-Contrast`: Enhances crisp edges, feathers, hair, and fine textures.
  - `Pillow Rounding`: Smoothly domes flat-topped shapes.
  - `JPG De-Blocking`: Cleans 8-bit JPG compression artifacts without blurring edges.
  - `Smoothing` + `Detail Protection`: Reduces noise while shielding sharp features.
  - `Draft Angle (Wall Taper)`: Slopes vertical cliffs (`0°`–`20°`) so ballnose/tapered bits can machine steep walls cleanly.
  - `Tilt Model` & `Auto Flat`: Compensates for tilted depth maps using least-squares plane fitting.
  - `Base Options`: **Solid Block** keeps the full rectangular stock; **Base Removal** (`Edge Connected` or `All Flat Base`) isolates the 3D subject.
- **3D Viewport Sculpting**: Click **Enable Sculpt**, choose a brush (`Raise`, `Carve`, `Smooth`, `Flatten`, `Pinch`, `Inflate`) and falloff (`Smooth`, `Sharp`, `Flat`), then left-drag directly on the 3D model (right-drag to orbit).
- **Cross-Section Z-Profile**: Live 2D slice graph at the bottom of the panel showing exact Z height across your stock.

---

## 5. Tab 3: Multi-Op Toolpaths

Build a complete machining sequence from roughing to final cutout:

1. **1-Click CAM Templates**:
   - Use built-in presets (**3D Rough+Fin**, **V-Carve+Cut**, **Pocket+Cut**) or type a name and click **`+ Save`** to save your own multi-op stack as a reusable 1-click button.
2. **Operation Stack**:
   - Enable/disable ops, reorder cut order (`↑` / `↓`), or delete. Each calculated card shows its **estimated cut time** and **deepest Z (`Z min`)**.
   - Quick helpers: **Surface Stock** (adds a full-bed flattening pass) and **Flip Dowels** (adds 2-sided alignment dowel holes).
3. **Endmill & Strategy Selection**:
   - Pick an endmill category (`Flat`, `O-Flute`, `Ballnose`, `Tapered`, `V-Bit`, `Engraving`, `Surfacing`) and diameter, or click **+ Add Endmill** to save custom bits.
   - Choose from 12 strategies:
     - *Roughing*: `3D Roughing`, `2D Adaptive`, `2D Offset + Arcs (G2/G3)`
     - *3D Finishing*: `3D Parallel`, `3D Spiral`, `3D Steep & Shallow`
     - *Detail & Carving*: `3D Pencil`, `V-Carving`, `PhotoVCarve`
     - *2D & Holes*: `2D Pocket`, `2D Contour + Tabs`, `Peck Drilling (Holes)`
4. **Cut Profiles (Collapsible)**:
   - Click **▸ Cut Profiles** to apply, save, edit, or delete reusable Feed / Speed / Stepdown / Stepover presets.
5. **Cut Telemetry & Machine Limit Warnings**:
   - Displays live **Chip Load (mm/tooth)**, **MRR (cm³/min)**, and **Scallop Height**, plus a safety badge (`Safe Cut`, `Aggressive`, `Too Heavy`).
   - Warns automatically if your stock size or tool RPM/feed/plunge exceeds your saved **Machine Setup & Limits**.
6. **Ramp Entry & Holding Tabs**:
   - Enable **Ramp Entry** to avoid straight vertical plunges, and **Holding Tabs** (`Tab Count`, `Tab Height`) on cutouts so parts don't break loose.

Click **Calculate & Simulate** to compute all enabled operations and jump to simulation.

---

## 6. Tab 4: Dexel Simulation & Verification

- **Telemetry Card**: Displays the active operation, tool, live G-code line, segment counter, remaining time, and **Collision / Gouge Check** (`0 Collisions / Gouges` or warning list).
- **Playback Controls**: `-2%`, `Play / Pause` (`Space`), `+2%`, `Reset`, speed (`0.5×` – `10×`), and **Jump Op** buttons.
- **Stock Inspection**:
  - **Material View**: Realistic carved stock preview.
  - **Stock Heatmap**: Color-codes accuracy (`Blue = Uncut Stock`, `Green = On Target`, `Red = Gouge`).
  - **Target Design Overlay**: Semi-transparent blue target overlay to compare carved vs desired shape.
  - **Cross-Section Slice (`Off` / `X` / `Y`)**: Instant real-time section cut through the stock.
- **Display & Clamps**: Enable **Hold-Down Clamp Zones** (`4 Corner Clamps` or `Front/Back Edges` + `Clamp Height`) to verify your spindle never hits a clamp.

---

## 7. Tab 5: Post-Processor & G-Code Export

- **Machine Firmware / Post-Processor**: Choose `GRBL`, `Marlin`, `LinuxCNC`, `Mach3 / Mach4`, `Masso G3`, `Generic Fanuc / ISO`, or any **Custom Post-Processor** you created in Settings.
- **Options**: File extension (`.gcode`, `.nc`, `.ngc`, `.tap`, `.cnc`, `.txt`), **Safe Retract Z (mm)**, **Program Name**, and **Emit M6 Tool Change Commands**.
- **Outputs**:
  - **Save Combined G-Code**: Single file with all enabled operations.
  - **Split by Tool**: Saves separate numbered files per tool (`01_Project_T1.nc`, `02_Project_T11.nc`, ...).
  - **Setup Sheet (`.html`)**: Printable workshop sheet with stock size, XY/Z datum, tools, speeds, and estimated times.

---

## 8. Tab 6: Run CNC (USB Sender)

Stream G-code directly to **GRBL / grblHAL / FluidNC** controllers over USB on Windows:

1. **Connect**: Click **Scan**, pick your `COM` port and baud (`115200` or `250000`), and click **Connect**.
2. **Home / Unlock**: Click **Home (`$H`)** if your machine has limit switches, or **Unlock (`$X`)** to clear an alarm.
3. **Jog & Zero**:
   - Select step (`0.1`, `1`, `10`, `50 mm`) and jog speed (`Slow`, `Med`, `Fast`).
   - Use `X± / Y± / Z±` to position your bit over your chosen **XY Datum** and **Z-Zero** point.
   - Click **Zero All** (or **Zero X / Y / Z** individually).
   - *Optional Touch Plate*: Enter your plate thickness (`mm`) and click **Probe Z** to run `G38.2` auto-zeroing.
4. **Run Job**:
   - Click **Start Job** to stream the G-code from Tab 5.
   - The 3D viewport's **red tool cone** tracks your live `WPos` coordinates in real time.
   - Use **Pause (`!`)**, **Resume (`~`)**, **Stop**, and **Feed ±10% / Spindle 100%** overrides as needed.
5. **Serial Console & MDI**: View controller responses or type manual commands (e.g. `$$`, `G0 X50 Y50`).

---

## 9. Settings

Settings is organized into 4 sub-tabs:

- **Themes**: Choose `Midnight Pro`, `Miami Vice`, `CNC Amber`, or `Studio Light`. Every panel, slider, checkbox, icon, and the 3D viewport background updates live.
- **Machine**:
  - Load 1-click machine presets (`3018 Pro`, `Shapeoko 4 XL`, `MPCNC / PrintNC`, `1200×1200 Router`).
  - Set permanent `Bed Width X`, `Bed Depth Y`, `Max Z Travel`, `Default Stock Z`, `Min/Max RPM`, `Max Rapid/Feed/Plunge`, `Spindle Spin-Up Dwell`, default **XY Datum** & **Z-Zero**, `M8/M9` Dust/Coolant, `Auto-Clamp Exported RPM & Feedrate`, and `Park Spindle at End`.
- **Posts (Custom Post-Processors)**:
  - Create custom post-processors with your choice of motion base, file extension, comment style (`(...)` vs `;`), coordinate decimals (`2` / `3` / `4`), `N10/N20` line numbering, and custom Header/Footer G-code using tokens:
    `{PROGRAM}` `{TOOL}` `{RPM}` `{SAFE_Z}` `{UNITS}`
- **General**:
  - **UI Control Scale** (`Compact 92%`, `Standard 100%`, `Large 108%`), **Show XYZ Axes & Floor Grid**, **Invert Mouse Wheel Zoom**, **Startup Page**, **Sim Resolution**, **Snap Grid Step (`1 / 2 / 5 / 10 mm`)**, **Ask to Save Project Before Closing App**, and **Export / Import Setup (`.json`)** backup.

---

## 10. Example Workflows

### Workflow 1: Carving a 3D Relief Plaque from a Photo/Depth Map
1. **Job Setup**: Set stock (e.g. `200×150×20 mm`), `Hardwood`, `Material Surface (Top)`, `Bottom-Left` datum.
2. **1. Design → Picture**: Click **+ Picture** to load your depth map. Click **Trim Bed** if you want the stock cropped to the image proportions.
3. **2. Relief**: Set `Carving Depth` (e.g. `10 mm`), adjust `Detail Sharpen` (`0.3`), and choose `Ultra HD (768px)` or `Extreme (1024px)`.
4. **3. Toolpaths**: Click the **`3D Rough+Fin`** 1-click template, then **Calculate & Simulate**.
5. **4. Simulate**: Verify `0 Collisions / Gouges` and inspect with `Material View`.
6. **5. Export** or **6. Run CNC**: Export `.gcode` or connect via USB and cut!

### Workflow 2: Mechanical Bracket with Holes (3D Model or DXF)
1. **1. Design → Vectors**: Click **`.DXF`** (or draw rectangles/circles) and set `Role = Cutout / Contour`.
2. **3. Toolpaths**: Add **Peck Drilling (Holes)** for the circles, then add **2D Contour + Tabs** (`Holding Tabs = ON`, 4 tabs).
3. **4. Simulate → 5. Export**: Verify tabs hold the part, then save or run G-code.

---

## 11. Keyboard Shortcuts & Troubleshooting

### Keyboard Shortcuts

#### Global & Simulation
| Shortcut | Action |
| :--- | :--- |
| `Ctrl + S` | Save Project (`.hcam`) |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo (Design & 3D Sculpt) |
| `Space` | Play / Pause Simulation (on **Simulate** tab) |

#### Design Workspace (Floating Top Toolbar)
| Shortcut | Action |
| :--- | :--- |
| `1` | Switch to **Photo** mode |
| `2` | Switch to unified **Design (CAD)** 3D workspace |
| `3` or `K` | **+ Create Sketch** inside Design (CAD) |
| `Delete` / `Backspace` | Delete selected shape, 3D solid, or photo layer |

#### Sketch Mode (2D CAD & 3D Create Sketch)
| Shortcut | Action |
| :--- | :--- |
| `V` | **Select** & drag shapes |
| `R` | **Rectangle** tool |
| `C` | **Circle** tool |
| `O` | **Slot** tool |
| `P` | **Polygon** tool |
| `L` | **Polyline** tool |
| `G` | Toggle **Snap to Grid** |
| `Tab` / `Shift + Tab` | Switch between size entry boxes (`W`, `H`, `S`) after dragging a shape |
| `Enter` | Commit shape with entered dimensions |
| `Escape` | Cancel pending shape / return to **Select** / finish 3D sketch |

#### Photo Mode
| Shortcut | Action |
| :--- | :--- |
| `V` or `M` | **Move** tool |
| `B` | **Raise +** brush |
| `N` | **Lower -** brush |
| `H` | **Smooth** brush |

#### 3D Model Mode
| Shortcut | Action |
| :--- | :--- |
| `K` | **+ Create Sketch** on selected Z plane |
| `E` | Quick **Extrude** |

### Troubleshooting
- **Wireframe looks too dense**: Use `Clay` or `Material` for visual inspection; `Wire` automatically decimates dense relief grids to `≤ 72×72` for readability.
- **No COM port shown in Run CNC**: Make sure your CNC controller is powered on via USB and no other sender (UGS, Candle, LightBurn) holds the port open, then click **Scan**.
- **App asks to save on close**: Check **Don't ask again** in the close popup (or toggle **Ask to Save Project Before Closing App** in **Settings → General**).


---

## 9. Woodworking Suite (`Woodworking` Tab)

Click **Woodworking** in the top navigation bar (or **`WOODWORKING ↗`** inside the Design ribbon) to open the dedicated woodworking studios:

### A. Plywood & Flat-Pack Studio
- **Measured Thickness & Fit Tolerance:** Enter your real caliper-measured plywood thickness (e.g., `17.6 mm` instead of nominal `18 mm`) and joint tolerance (`+0.15 mm` glue fit).
- **7 Parametric Builders:**
  1. **Finger-Joint Box:** Interlocking boxes/drawers with optional lid & dividers.
  2. **Cabinet Carcass:** Stopped dados, rear back-panel rabbet, optional toe-kick notch, and **32 mm system shelf-pin hole arrays**.
  3. **Slotted Furniture:** Cross-lap stool, laptop stand, and desk organizer.
  4. **3D Waffle Slicer:** Slices active 3D solids into interlocking X/Y plywood ribs.
  5. **90° V-Groove Mitre-Fold Box:** Flat grain-wrapped blank leaving a thin veneer hinge skin.
  6. **Kerf Bending / Living Hinge:** Straight, wave, and honeycomb slits with automatic **Face-Grain Safety Warnings**.
  7. **Fit Tolerance Comb:** 5-slot scrap-wood test gauge (`t-0.1` to `t+0.3 mm`) with engraved labels.
- **Auto Dogbones / T-Bones & Multi-Sheet Nesting:** Toggle **Flat Cut-Sheet ↔ 3D Assembled**, choose Dogbone (45°) or T-Bone (hidden) corner reliefs, enable grain-lock nesting, and click **Send Sheet to Toolpaths** for auto-ordered operations (Drilling → Dados → V-Fold/Labels → Inside → Outside with Tabs).

### B. Inlay Studio
- **Tapered V-Carve Inlays:** Pick existing sketches, text, shapes, or import SVG/DXF. Adjust Female Pocket Depth, Male Plug Start Depth, Plug Flat Depth, and V-Bit Flat-Tip Width while watching the **Live Cross-Section Geometry** cutaway and Bottom Glue-Gap safety check.
- **Test-Fit Troubleshooter:** Click *Too Tight / Sits High* or *Too Loose / Sinks Deep* after a test cut to auto-adjust depths.
- **Dual-Job Export:** Click **Send FEMALE Base Pocket** for the main board, then **Send MALE Plug (Auto-Mirrored)** for the horizontally flipped plug stock with clearing pass and tabbed outer cutout frame.
- **Straight-Bit & Bowtie Keys:** Auto-rounds sharp corners (`R ≥ bitRadius`) and batch-cuts 1–12 matching Butterfly/Bowtie (Dutchman) keys with radial glue clearance.

### C. Woodworking Wizards
- **Spoilboard & Slab Flattening:** Raster X/Y or Spiral-In surfacing + optional **20 mm MFT Bench-Dog** or **Threaded Insert** grids.
- **Board & Serving Tray:** Rounded board, Ballnose Juice Groove, Dish Tray pocket, and recessed underside finger handles.
- **Safe-Retract Keyhole Wall Slots:** Uses the dedicated `Keyhole` strategy (plunges at entry → feeds slot → returns to entry at full depth → retracts safely).
- **Fluted / Wave / Scallop / Basketweave Panels:** Ramped Ballnose textures.
- **CNC Joinery Library & Two-Sided Flip Dowels:** Rounded-end Mortise & Loose Tenon, Sliding Dovetail channels with air lead-in/out, and symmetrical flip-alignment dowel pin drilling.

---

## 10. New CAD & Run CNC Shortcuts (v0.2.0)
- **Vertical Sketch Planes:** Click **XZ (Front)** or **YZ (Right)** in the Browser Tree or 3D Plane Picker to sketch vertically and extrude horizontally along `±Y` or `±X`.
- **Multi-Profile Extrude:** Hold `Ctrl+Click`, `Shift+Click`, or drag a selection box across intersecting/nested sketch regions, then press **`E`** to Extrude all selected regions at once.
- **2D Trace Image Canvas:** Load a calibrated PNG/JPG reference image behind the sketch grid from the **Sketch Palette**.
- **Run CNC Frame Job & Keyboard Jogging:** Click **Frame Job Boundary (Dry Run · Spindle OFF)** to trace the job XY perimeter at safe height before cutting, jog with `Arrows` / `PgUp` / `PgDn`, and press `Space` for instant GRBL Feed Hold (`!`).
