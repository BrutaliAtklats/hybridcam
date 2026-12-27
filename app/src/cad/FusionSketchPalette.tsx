import React from "react";
import { DesignIcon } from "../DesignIcons";
import { ParamInput } from "../ParametricModal";
import { UI } from "../uiTheme";
import { SketchPlaneAxis, SketchRegion, VectorRole, VectorShape } from "../vectorSketch";
import { SketchTraceImage } from "../VectorSketchView";
import { WoodworkingImportTarget } from "../woodworking/woodworkingTypes";

interface Props {
  sketchPlaneAxis?: SketchPlaneAxis;
  sketchPlaneZMm: number;
  units?: "mm" | "in";
  snapToGrid: boolean;
  snapStepMm: number;
  showDimensions: boolean;
  traceImage?: SketchTraceImage | null;
  onChangeTraceImage?: (next: SketchTraceImage | null) => void;
  activeShape: VectorShape | null;
  resolvedShape: VectorShape | null;
  activeRegion?: SketchRegion | null;
  selectedRegionCount?: number;
  paramEnv: Record<string, number>;
  onChangeSnap: (v: boolean) => void;
  onChangeSnapStep: (step: number) => void;
  onChangeShowDimensions: (v: boolean) => void;
  onPatchShape: (id: string, patch: Partial<VectorShape>) => void;
  onExtrudeRegion?: (reg: SketchRegion) => void;
  onExtrudeSelected?: () => void;
  onClearMultiSelect?: () => void;
  onApplyConstraint: (kind: "concentric" | "equal" | "alignH" | "alignV") => void;
  onProjectActiveSolid: () => void;
  onOpenSketchPattern: () => void;
  onSendToWoodworking?: (target: WoodworkingImportTarget) => void;
  onFinishSketch: () => void;
}

export const FusionSketchPalette: React.FC<Props> = ({
  sketchPlaneAxis = "XY",
  sketchPlaneZMm,
  units = "mm",
  snapToGrid,
  snapStepMm,
  showDimensions,
  traceImage = null,
  onChangeTraceImage,
  activeShape,
  resolvedShape,
  activeRegion = null,
  selectedRegionCount = 0,
  paramEnv,
  onChangeSnap,
  onChangeSnapStep,
  onChangeShowDimensions,
  onPatchShape,
  onExtrudeRegion,
  onExtrudeSelected,
  onClearMultiSelect,
  onApplyConstraint,
  onProjectActiveSolid,
  onOpenSketchPattern,
  onSendToWoodworking,
  onFinishSketch,
}) => {
  const patchParam = (field: keyof VectorShape, numVal: number, expr?: string) => {
    if (!activeShape) return;
    const nextExprs = { ...(activeShape.paramExprs ?? {}) };
    if (expr) nextExprs[field] = expr;
    else delete nextExprs[field];
    onPatchShape(activeShape.id, {
      [field]: numVal,
      paramExprs: Object.keys(nextExprs).length ? nextExprs : undefined,
    } as Partial<VectorShape>);
  };

  return (
    <div
      style={{
        position: "absolute",
        top: 94,
        right: 14,
        width: 244,
        maxHeight: "calc(100% - 115px)",
        overflowY: "auto",
        zIndex: 32,
        display: "flex",
        flexDirection: "column",
        gap: 9,
        padding: 11,
        borderRadius: 6,
        background: "#2b2d30",
        border: "1px solid #44484e",
        boxShadow: "0 14px 36px rgba(0,0,0,0.6)",
        color: "#e5e7eb",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #3c3f44", paddingBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.03em", color: "#ffffff" }}>SKETCH PALETTE</span>
        <span style={{ fontSize: 10, color: sketchPlaneAxis === "XZ" ? "#06b6d4" : sketchPlaneAxis === "YZ" ? "#ec4899" : "#9aa0a6", fontWeight: 700 }}>
          {sketchPlaneAxis} · {sketchPlaneAxis === "XZ" ? "Y" : sketchPlaneAxis === "YZ" ? "X" : "Z"}={units === "in" ? `${(sketchPlaneZMm / 25.4).toFixed(2)}"` : `${sketchPlaneZMm.toFixed(1)}mm`}
        </span>
      </div>

      {/* Options */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={snapToGrid} onChange={(e) => onChangeSnap(e.target.checked)} />
            <span>Snap to Grid</span>
          </label>
          <select
            value={snapStepMm}
            onChange={(e) => onChangeSnapStep(Number(e.target.value))}
            style={{ ...UI.input, width: 64, padding: "2px 4px", fontSize: 11 }}
          >
            <option value={1}>1 mm</option>
            <option value={2}>2 mm</option>
            <option value={5}>5 mm</option>
            <option value={10}>10 mm</option>
          </select>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={showDimensions} onChange={(e) => onChangeShowDimensions(e.target.checked)} />
          <span>Show Dimensions</span>
        </label>

        {activeShape && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", color: activeShape.construction ? "#fbbf24" : "#e2e8f0" }}>
            <input
              type="checkbox"
              checked={Boolean(activeShape.construction)}
              onChange={(e) => onPatchShape(activeShape.id, { construction: e.target.checked })}
            />
            <span>Construction Line (X)</span>
          </label>
        )}
      </div>

      {/* Geometric Constraints & Project */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid #334155", paddingTop: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>CONSTRAINTS & PROJECT</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          <button
            type="button"
            disabled={!activeShape}
            onClick={() => onApplyConstraint("concentric")}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchConcentric" size={14} />
            <span>Concentric</span>
          </button>
          <button
            type="button"
            disabled={!activeShape}
            onClick={() => onApplyConstraint("equal")}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchEqual" size={14} />
            <span>Equal Size</span>
          </button>
          <button
            type="button"
            disabled={!activeShape}
            onClick={() => onApplyConstraint("alignH")}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchHoriz" size={14} />
            <span>Horizontal</span>
          </button>
          <button
            type="button"
            disabled={!activeShape}
            onClick={() => onApplyConstraint("alignV")}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchVert" size={14} />
            <span>Vertical</span>
          </button>
          <button
            type="button"
            onClick={onProjectActiveSolid}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", color: "#c084fc", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchProject" size={14} />
            <span>Project (P)</span>
          </button>
          <button
            type="button"
            disabled={!activeShape}
            onClick={onOpenSketchPattern}
            style={{ ...UI.btnSecondary, fontSize: 10, padding: "4px 6px", color: "#38bdf8", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <DesignIcon name="sketchPattern" size={14} />
            <span>Pattern</span>
          </button>
        </div>
      </div>

      {/* Reference Trace Image Canvas (Upload PNG/JPG + Opacity + Calibrate Width) */}
      {onChangeTraceImage && (
        <div style={{ display: "flex", flexDirection: "column", gap: 5, borderTop: "1px solid #334155", paddingTop: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>TRACE CANVAS</span>
            {traceImage && (
              <button
                type="button"
                onClick={() => onChangeTraceImage(null)}
                style={{ background: "transparent", border: "none", color: "#f87171", fontSize: 10, cursor: "pointer" }}
              >
                Remove
              </button>
            )}
          </div>
          {!traceImage ? (
            <label style={{ ...UI.btnSecondary, fontSize: 10.5, padding: "5px 8px", textAlign: "center", cursor: "pointer" }}>
              📷 Load Trace Image (PNG/JPG)
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  e.target.value = "";
                  const reader = new FileReader();
                  reader.onload = () => {
                    const dataUrl = String(reader.result || "");
                    const img = new Image();
                    img.onload = () => {
                      const aspect = img.width / Math.max(1, img.height);
                      const wMm = 120;
                      onChangeTraceImage({
                        dataUrl,
                        widthMm: wMm,
                        heightMm: Number((wMm / aspect).toFixed(1)),
                        opacity: 0.45,
                        offsetXMm: 0,
                        offsetYMm: 0,
                      });
                    };
                    img.src = dataUrl;
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </label>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 10.5 }}>
              <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ color: "#94a3b8" }}>Opacity</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(traceImage.opacity * 100)}
                  onChange={(e) => onChangeTraceImage({ ...traceImage, opacity: Number(e.target.value) / 100 })}
                  style={{ flex: 1 }}
                />
                <span>{Math.round(traceImage.opacity * 100)}%</span>
              </label>
              <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ color: "#94a3b8" }}>Calibrate W (mm)</span>
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={traceImage.widthMm}
                  onChange={(e) => {
                    const nw = Math.max(5, Number(e.target.value) || 50);
                    const ratio = traceImage.heightMm / Math.max(1, traceImage.widthMm);
                    onChangeTraceImage({ ...traceImage, widthMm: nw, heightMm: Number((nw * ratio).toFixed(1)) });
                  }}
                  style={{ ...UI.input, width: 72, padding: "2px 4px", fontSize: 11 }}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Multi-Profile Selection Card (Ctrl+Click / Shift+Click / Box Select) */}
      {selectedRegionCount >= 2 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            borderTop: "1px solid #334155",
            paddingTop: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>◈ {selectedRegionCount} Profiles Selected</span>
            {onClearMultiSelect && (
              <button
                type="button"
                onClick={onClearMultiSelect}
                style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: 10, cursor: "pointer" }}
              >
                Clear
              </button>
            )}
          </div>
          {onExtrudeSelected && (
            <button
              type="button"
              onClick={onExtrudeSelected}
              style={{
                padding: "7px 8px",
                borderRadius: 6,
                border: "1px solid #0696d7",
                background: "#0696d7",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              ↑ Extrude {selectedRegionCount} Profiles (E)
            </button>
          )}
        </div>
      )}

      {/* Selected Intersected / Split Region Card */}
      {selectedRegionCount < 2 && !activeShape && activeRegion && activeRegion.isDerivedRegion && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            borderTop: "1px solid #334155",
            paddingTop: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>◈ {activeRegion.name}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, fontSize: 10.5, color: "#cbd5e1" }}>
            <div>Size: <strong>{activeRegion.widthMm.toFixed(1)}×{activeRegion.heightMm.toFixed(1)}</strong></div>
            <div>Area: <strong>{activeRegion.area.toFixed(1)} mm²</strong></div>
            <div>Center: <strong>{activeRegion.xMm.toFixed(1)}, {activeRegion.yMm.toFixed(1)}</strong></div>
            <div>Holes: <strong>{activeRegion.holes.length}</strong></div>
          </div>
          {onExtrudeRegion && (
            <button
              type="button"
              onClick={() => onExtrudeRegion(activeRegion)}
              style={{
                padding: "6px 8px",
                borderRadius: 6,
                border: "1px solid #0696d7",
                background: "rgba(6, 150, 215, 0.25)",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              ↑ Extrude Region (E)
            </button>
          )}
        </div>
      )}

      {/* Selected Profile Parametric Editor */}
      {activeShape && resolvedShape && (
        <div style={{ display: "flex", flexDirection: "column", gap: 7, borderTop: "1px solid #334155", paddingTop: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd" }}>{activeShape.name}</div>
          {activeShape.kind === "text" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Text String</span>
              <input
                type="text"
                value={activeShape.text ?? ""}
                onChange={(e) =>
                  onPatchShape(activeShape.id, {
                    text: e.target.value,
                    name: `Text: ${(e.target.value || "Text").slice(0, 14)}`,
                  })
                }
                style={{ ...UI.input, padding: "4px 6px", fontSize: 11.5, fontWeight: 600 }}
              />
            </label>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <ParamInput
              label="Width"
              value={resolvedShape.widthMm}
              expr={activeShape.paramExprs?.widthMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("widthMm", Math.max(0.5, v), ex)}
            />
            <ParamInput
              label="Height"
              value={resolvedShape.heightMm}
              expr={activeShape.paramExprs?.heightMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("heightMm", Math.max(0.5, v), ex)}
            />
            <ParamInput
              label="Center X"
              value={resolvedShape.xMm}
              expr={activeShape.paramExprs?.xMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("xMm", v, ex)}
            />
            <ParamInput
              label="Center Y"
              value={resolvedShape.yMm}
              expr={activeShape.paramExprs?.yMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("yMm", v, ex)}
            />
            <ParamInput
              label="Corner R"
              value={resolvedShape.cornerRadiusMm}
              expr={activeShape.paramExprs?.cornerRadiusMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("cornerRadiusMm", Math.max(0, v), ex)}
            />
            <ParamInput
              label="Chamfer"
              value={resolvedShape.chamferMm ?? 0}
              env={paramEnv}
              onChange={(v) =>
                onPatchShape(activeShape.id, {
                  chamferMm: Math.max(0, Number(v.toFixed(2))),
                  ...(v > 0 ? { cornerRadiusMm: 0, dogboneMode: "none" } : {}),
                })
              }
            />
            <ParamInput
              label="Rotate °"
              value={resolvedShape.rotationDeg}
              expr={activeShape.paramExprs?.rotationDeg}
              env={paramEnv}
              onChange={(v, ex) => patchParam("rotationDeg", v, ex)}
            />
            <ParamInput
              label="Depth"
              value={resolvedShape.depthMm}
              expr={activeShape.paramExprs?.depthMm}
              env={paramEnv}
              onChange={(v, ex) => patchParam("depthMm", Math.max(0.5, v), ex)}
            />
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>CAM Role</span>
            <select
              value={activeShape.role}
              onChange={(e) => onPatchShape(activeShape.id, { role: e.target.value as VectorRole })}
              style={{ ...UI.input, padding: "4px 6px", fontSize: 11 }}
            >
              <option value="cutout">2D Cutout / Profile</option>
              <option value="carve">2D Pocket / Carve</option>
              <option value="vcarve">V-Carve / Engrave</option>
              <option value="model3d">3D Boss / Extrude</option>
            </select>
          </label>
        </div>
      )}

      {onSendToWoodworking && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid #334155", paddingTop: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#fbbf24", letterSpacing: "0.06em" }}>
            SEND TO WOODWORKING
          </span>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            <button
              type="button"
              onClick={() => onSendToWoodworking("templateFromSketch")}
              title="Turn this custom sketch into a compensated MDF/acrylic router template"
              style={{ ...UI.btnSecondary, fontSize: 10, padding: "5px 6px", color: "#7dd3fc", borderColor: "rgba(56,189,248,0.45)" }}
            >
              ◎ Router Template
            </button>
            <button
              type="button"
              onClick={() => onSendToWoodworking("inlayFromSketch")}
              title="Use this custom sketch as V-Carve or Straight Inlay artwork"
              style={{ ...UI.btnSecondary, fontSize: 10, padding: "5px 6px", color: "#fbbf24", borderColor: "rgba(251,191,36,0.4)" }}
            >
              ❖ Inlay Studio
            </button>
            <button
              type="button"
              onClick={() => onSendToWoodworking("cutlistFromDesign")}
              title="Import sketch bounding sizes into the Cut-List & Cost Optimizer"
              style={{ ...UI.btnSecondary, fontSize: 10, padding: "5px 6px", color: "#86efac" }}
            >
              ▦ Cut-List &amp; Cost
            </button>
            <button
              type="button"
              onClick={() => onSendToWoodworking("waffleFrom3d")}
              title="Slice 3D design into interlocking plywood waffle ribs"
              style={{ ...UI.btnSecondary, fontSize: 10, padding: "5px 6px", color: "#cbd5e1" }}
            >
              ▤ Waffle Slicer
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onFinishSketch}
        style={{
          padding: "8px 10px",
          borderRadius: 7,
          border: "none",
          background: "#16a34a",
          color: "#fff",
          fontWeight: 700,
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        ✓ FINISH SKETCH
      </button>
    </div>
  );
};
