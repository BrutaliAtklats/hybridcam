import React, { useEffect } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string;
  label: string;
}

const SECTIONS: Array<{ title: string; color: string; items: ShortcutRow[] }> = [
  {
    title: "3D SOLID — CREATE & MODIFY",
    color: "#38bdf8",
    items: [
      { keys: "K", label: "Create Sketch (Pick Plane / Face)" },
      { keys: "E", label: "Extrude (Blue Pull Arrow)" },
      { keys: "Q", label: "Edit Selected Feature" },
      { keys: "H", label: "Hole (Simple / C'bore / C'sink)" },
      { keys: "B", label: "Box Primitive" },
      { keys: "Y", label: "Cylinder Primitive" },
      { keys: "Shift+R", label: "Revolve" },
      { keys: "Shift+L", label: "Loft" },
      { keys: "Shift+W", label: "Sweep" },
      { keys: "F", label: "Fillet (Rounded)" },
      { keys: "Shift+F", label: "Chamfer (45°)" },
      { keys: "Shift+H", label: "Shell (Hollow)" },
      { keys: "J", label: "Combine (Join / Cut / Intersect)" },
      { keys: "M", label: "Move / Copy (3D Gizmo)" },
      { keys: "Shift+K", label: "Scale Body" },
      { keys: "Shift+P", label: "Rectangular Pattern" },
      { keys: "Shift+M", label: "Mirror Body" },
      { keys: "P", label: "Offset Construction Plane" },
      { keys: "A", label: "Appearance / Material" },
      { keys: "I", label: "Inspect / Measure" },
      { keys: "Shift+X", label: "Section Analysis" },
    ],
  },
  {
    title: "2D SKETCH — DRAW & MODIFY",
    color: "#4ade80",
    items: [
      { keys: "V", label: "Select / Drag / Resize Handles" },
      { keys: "L", label: "Line / Polyline (Type Length + Tab + Angle)" },
      { keys: "R", label: "2-Point Rectangle" },
      { keys: "Shift+R", label: "Center Rectangle" },
      { keys: "C", label: "Center-Diameter Circle (Ø)" },
      { keys: "A", label: "3-Point Arc" },
      { keys: "Shift+S", label: "Fit-Point Spline" },
      { keys: "U", label: "Slot" },
      { keys: "Shift+G", label: "Polygon" },
      { keys: "D", label: "Sketch Dimension (Inline Edit)" },
      { keys: "T", label: "Trim (Red Hover Preview)" },
      { keys: "O", label: "Offset (+ / -)" },
      { keys: "F", label: "Fillet Corner (+2 mm)" },
      { keys: "M", label: "Mirror Sketch X" },
      { keys: "P", label: "Project 3D Body" },
      { keys: "X", label: "Toggle Construction Line" },
      { keys: "G", label: "Toggle Snap to Grid" },
      { keys: "Tab / Enter", label: "Switch Dimension / Commit Shape" },
      { keys: "Esc", label: "Select Tool → Finish Sketch" },
    ],
  },
  {
    title: "GENERAL, VIEWPORT & CLIPBOARD",
    color: "#fbbf24",
    items: [
      { keys: "S", label: "Design Shortcuts Search Popup" },
      { keys: "?", label: "Toggle This Shortcuts Sheet" },
      { keys: "Ctrl+Z", label: "Undo (CAD / Sketch)" },
      { keys: "Ctrl+Y / Ctrl+Shift+Z", label: "Redo (CAD / Sketch)" },
      { keys: "Ctrl+D", label: "Duplicate Active Body / Sketch" },
      { keys: "Ctrl+C / Ctrl+V", label: "Copy / Paste Body or Sketch" },
      { keys: "Del / Backspace", label: "Delete Active Body / Sketch" },
      { keys: "Alt+P", label: "Change Parameters (fx)" },
      { keys: "V (3D)", label: "Hide / Show Active Body" },
      { keys: "G (3D)", label: "Toggle 3D Grid & Axes" },
      { keys: "O (3D)", label: "Toggle Stock Envelope Box" },
      { keys: "W (3D)", label: "Cycle Shading (Shaded / Clay / Wire)" },
      { keys: "R / Home", label: "Reset / Home Isometric View" },
      { keys: "Alt+T / F / R / B / L", label: "Top / Front / Right / Back / Left View" },
      { keys: "1 / 2 / 3", label: "Photo Tab / Solid Tab / Quick Sketch" },
    ],
  },
];

export const FusionShortcutsModal: React.FC<Props> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 160,
        background: "rgba(6, 10, 18, 0.72)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(960px, 94vw)",
          maxHeight: "86vh",
          overflowY: "auto",
          borderRadius: 10,
          background: "#202225",
          border: "1px solid #44484e",
          boxShadow: "0 20px 60px rgba(0,0,0,0.75)",
          padding: 18,
          display: "flex",
          flexDirection: "column",
          gap: 14,
          color: "#e5e7eb",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #35383d", paddingBottom: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#ffffff", letterSpacing: "0.02em" }}>
              ⌨️ HybridCAM Modeling Keyboard Shortcuts
            </div>
            <div style={{ fontSize: 11, color: "#9aa0a6", marginTop: 2 }}>
              Autodesk Fusion-style hotkeys for 3D Solid Modeling, 2D Sketching, and Viewport Navigation
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "5px 10px",
              borderRadius: 5,
              border: "1px solid #4a4e54",
              background: "#2b2d30",
              color: "#e5e7eb",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Esc · Close
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 14 }}>
          {SECTIONS.map((sec) => (
            <div
              key={sec.title}
              style={{
                background: "#26282b",
                border: "1px solid #35383d",
                borderRadius: 8,
                padding: 10,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.07em", color: sec.color, borderBottom: "1px solid #35383d", paddingBottom: 5 }}>
                {sec.title}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {sec.items.map((it) => (
                  <div
                    key={it.keys + it.label}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 11.5 }}
                  >
                    <span style={{ color: "#d4d7dc" }}>{it.label}</span>
                    <kbd
                      style={{
                        padding: "2px 6px",
                        borderRadius: 4,
                        background: "#141619",
                        border: "1px solid #44484e",
                        color: sec.color,
                        fontSize: 10,
                        fontWeight: 700,
                        fontFamily: "monospace",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}
                    >
                      {it.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
