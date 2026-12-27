import React, { useEffect, useRef } from "react";
import { ParamInput } from "../ParametricModal";
import { BooleanOp, resolveSolidNode, SolidModelNode } from "../solidCsg";
import { UI } from "../uiTheme";
import { SketchRegion, VectorShape } from "../vectorSketch";
import {
  APPEARANCE_PRESETS,
  BOLT_HOLE_PRESETS,
  ConstructionPlane,
  FusionOpDialogState,
  SectionAnalysisState,
} from "./fusionTypes";

interface Props {
  dialog: FusionOpDialogState | null;
  stock: { widthMm: number; depthMm: number; thicknessMm: number };
  sketches: VectorShape[];
  sketchRegions?: SketchRegion[];
  solidModels: SolidModelNode[];
  constructionPlanes: ConstructionPlane[];
  activeSolid: SolidModelNode | null;
  sectionAnalysis: SectionAnalysisState;
  paramEnv: Record<string, number>;
  snap3dToFloor: boolean;
  measurePoints?: Array<[number, number, number]>;
  onClearMeasurePoints?: () => void;
  onUpdateDialog: (next: FusionOpDialogState) => void;
  onChangeSectionAnalysis: (next: SectionAnalysisState) => void;
  onApplyAppearance: (hex: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onPickSketchPlane: (zMm: number, plane?: "XY" | "XZ" | "YZ") => void;
}

export const FusionOperationDialog: React.FC<Props> = ({
  dialog,
  stock,
  sketches,
  sketchRegions = [],
  solidModels,
  constructionPlanes,
  activeSolid,
  sectionAnalysis,
  paramEnv,
  snap3dToFloor,
  measurePoints = [],
  onClearMeasurePoints,
  onUpdateDialog,
  onChangeSectionAnalysis,
  onApplyAppearance,
  onConfirm,
  onCancel,
  onPickSketchPlane,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const dialogKey = dialog ? `${dialog.kind}:${dialog.draftSolid?.id ?? dialog.editingSolidId ?? ""}` : "";

  // Auto-focus the primary numeric/dimension input when opening a Fusion dialog (so E -> type 15 -> Enter works!)
  useEffect(() => {
    if (!dialogKey || !dialogRef.current) return;
    const id = window.setTimeout(() => {
      const root = dialogRef.current;
      if (!root) return;
      const inputs = Array.from(root.querySelectorAll<HTMLInputElement>("input:not([type='checkbox']):not([type='radio'])"));
      // Prefer the H / Dist input for extrude/hole/box, otherwise first numeric/param input
      const preferred =
        inputs.find((inp) => inp.closest("label")?.textContent?.includes("H / Dist")) ??
        inputs.find((inp) => inp.type === "number" || inp.inputMode === "decimal") ??
        inputs.find((inp) => inp.closest("label")?.textContent !== "Feature Name") ??
        inputs[0];
      if (preferred) {
        preferred.focus();
        preferred.select();
      }
    }, 20);
    return () => window.clearTimeout(id);
  }, [dialogKey]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Enter" && dialog.kind !== "sketchPlane" && dialog.kind !== "measure") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "SELECT" && tag !== "TEXTAREA") {
          e.preventDefault();
          onConfirm();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onConfirm, onCancel]);

  if (!dialog) return null;

  const draft = dialog.draftSolid;
  const resolvedDraft = draft ? resolveSolidNode(draft, paramEnv) : null;

  const patchDraft = (patch: Partial<SolidModelNode>) => {
    if (!draft) return;
    onUpdateDialog({ ...dialog, draftSolid: { ...draft, ...patch } });
  };

  const patchDraftParam = (field: keyof SolidModelNode, numVal: number, expr?: string) => {
    if (!draft) return;
    const nextExprs = { ...(draft.paramExprs ?? {}) };
    if (expr) nextExprs[field] = expr;
    else delete nextExprs[field];
    const extra: Partial<SolidModelNode> = {};
    if (field === "heightMm" && snap3dToFloor && draft.boolOp !== "subtract") {
      extra.zMm = Number((-stock.thicknessMm + numVal * 0.5).toFixed(2));
    }
    patchDraft({
      [field]: numVal,
      ...extra,
      paramExprs: Object.keys(nextExprs).length ? nextExprs : undefined,
    } as Partial<SolidModelNode>);
  };

  return (
    <div
      ref={dialogRef}
      style={{
        position: "absolute",
        top: 196,
        right: 14,
        width: 274,
        maxHeight: "calc(100% - 240px)",
        overflowY: "auto",
        zIndex: 34,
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
      {/* Dialog Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #3c3f44", paddingBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", color: "#ffffff" }}>
          {dialog.title}
        </span>
        <button
          type="button"
          onClick={onCancel}
          style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 13 }}
        >
          ✕
        </button>
      </div>

      {/* 1. CREATE SKETCH PLANE PICKER (color-coded 1-to-1 with glowing 3D planes, including XZ Front & YZ Right!) */}
      {dialog.kind === "sketchPlane" && (() => {
        const planeBtn = (hex: string, label: string, zMm: number, key: string, planeAxis: "XY" | "XZ" | "YZ" = "XY") => (
          <button
            key={key}
            type="button"
            onClick={() => onPickSketchPlane(zMm, planeAxis)}
            style={{
              ...UI.btnSecondary,
              textAlign: "left",
              padding: "7px 10px",
              borderLeft: `4px solid ${hex}`,
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "#f1f5f9",
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 3,
                background: hex,
                boxShadow: `0 0 6px ${hex}`,
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 11.5 }}>{label}</span>
          </button>
        );
        const cpPalette = ["#fb923c", "#38bdf8", "#e879f9", "#facc15"];
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Click a color-coded 3D plane or pick below:</div>
            {planeBtn("#f59e0b", "XY Top of Stock (Z = 0.0 mm)", 0, "xy-top", "XY")}
            {planeBtn("#a855f7", `XY Midplane (Z = ${(-stock.thicknessMm * 0.5).toFixed(1)} mm)`, Number((-stock.thicknessMm * 0.5).toFixed(2)), "xy-mid", "XY")}
            {planeBtn("#f43f5e", `XY Stock Floor (Z = ${(-stock.thicknessMm).toFixed(1)} mm)`, -stock.thicknessMm, "xy-floor", "XY")}
            {planeBtn("#06b6d4", "XZ Front Vertical Plane (Y = 0.0 mm)", 0, "xz-front", "XZ")}
            {planeBtn("#ec4899", "YZ Right Vertical Plane (X = 0.0 mm)", 0, "yz-right", "YZ")}
            {activeSolid && (
              <>
                {planeBtn(
                  "#22c55e",
                  `${activeSolid.name} Top Face (Z = ${(activeSolid.zMm + activeSolid.heightMm * 0.5).toFixed(1)} mm)`,
                  Number((activeSolid.zMm + activeSolid.heightMm * 0.5).toFixed(2)),
                  "body-top",
                  "XY"
                )}
                {planeBtn(
                  "#14b8a6",
                  `${activeSolid.name} Midplane (Z = ${activeSolid.zMm.toFixed(1)} mm)`,
                  Number(activeSolid.zMm.toFixed(2)),
                  "body-mid",
                  "XY"
                )}
                {planeBtn(
                  "#ec4899",
                  `${activeSolid.name} Bottom Face (Z = ${(activeSolid.zMm - activeSolid.heightMm * 0.5).toFixed(1)} mm)`,
                  Number((activeSolid.zMm - activeSolid.heightMm * 0.5).toFixed(2)),
                  "body-bot",
                  "XY"
                )}
              </>
            )}
            {constructionPlanes.map((pl, idx) =>
              planeBtn(
                cpPalette[idx % cpPalette.length],
                `${pl.name} (${pl.axis} · ${pl.offsetMm.toFixed(1)} mm)`,
                pl.offsetMm,
                pl.id,
                pl.axis
              )
            )}
          </div>
        );
      })()}

      {/* 2. CREATE / EDIT SOLID FEATURE DIALOG */}
      {(dialog.kind === "createSolid" || dialog.kind === "editSolid") && draft && resolvedDraft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Feature Name</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => patchDraft({ name: e.target.value })}
              style={UI.input}
            />
          </label>

          {/* Operation: Join / Cut / Intersect */}
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>Operation</span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
              {(
                [
                  ["union", "Join / New", "#16a34a"],
                  ["subtract", "Cut", "#dc2626"],
                  ["intersect", "Intersect", "#d97706"],
                ] as [BooleanOp, string, string][]
              ).map(([op, lbl, col]) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => patchDraft({ boolOp: op })}
                  style={{
                    padding: "5px 4px",
                    borderRadius: 6,
                    border: `1px solid ${draft.boolOp === op ? col : "#334155"}`,
                    background: draft.boolOp === op ? col : "#0f172a",
                    color: "#fff",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-Region Extrude Badge & Live 3D Profile Pick Tip */}
          {draft.kind === "extrude" && (
            <div style={{ padding: "5px 8px", borderRadius: 5, background: "rgba(6, 150, 215, 0.16)", border: "1px solid rgba(56, 189, 248, 0.45)", fontSize: 10.5, color: "#bae6fd" }}>
              {draft.customProfiles && draft.customProfiles.length > 1 ? (
                <strong style={{ color: "#38bdf8" }}>◈ {draft.customProfiles.length} Profiles Selected · </strong>
              ) : null}
              Click or Ctrl+Click sketch profiles in 3D to add/remove them!
            </div>
          )}

          {/* Profile Sketch Selectors (includes decomposed intersection/split regions + normal sketches!) */}
          {(draft.kind === "extrude" || draft.kind === "revolve" || draft.kind === "loft" || draft.kind === "sweep") && (sketches.length > 0 || sketchRegions.length > 0) && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>{draft.kind === "loft" ? "Profile 1 (Bottom)" : draft.kind === "sweep" ? "Path Sketch" : draft.kind === "revolve" ? "Revolve Profile Sketch" : "Profile Sketch / Region"}</span>
              <select
                value={draft.sketchId ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  const reg = sketchRegions.find((r) => r.id === val);
                  if (reg && draft.kind === "extrude") {
                    const customProfile = reg.isDerivedRegion
                      ? {
                          outer: reg.outer.map(([px, py]): [number, number] => [px - reg.xMm, py - reg.yMm]),
                          holes: reg.holes.map((h) => h.map(([px, py]): [number, number] => [px - reg.xMm, py - reg.yMm])),
                        }
                      : undefined;
                    patchDraft({
                      sketchId: reg.id,
                      xMm: reg.xMm,
                      yMm: reg.yMm,
                      widthMm: reg.widthMm,
                      depthMm: reg.heightMm,
                      rotZDeg: 0,
                      customProfile,
                      customProfiles: undefined,
                    });
                    return;
                  }
                  const sk = sketches.find((s) => s.id === val);
                  patchDraft({
                    sketchId: val,
                    customProfile: undefined,
                    customProfiles: undefined,
                    ...(sk ? { xMm: sk.xMm, yMm: sk.yMm, widthMm: sk.widthMm, depthMm: sk.heightMm, rotZDeg: sk.rotationDeg } : {}),
                  });
                }}
                style={UI.input}
              >
                {draft.kind === "revolve" && <option value="">Default Dome Profile</option>}
                {draft.kind === "extrude" &&
                  sketchRegions.map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.isDerivedRegion ? `◈ ${reg.name}` : reg.name}
                    </option>
                  ))}
                {sketches
                  .filter((sk) => draft.kind !== "extrude" || !sketchRegions.some((r) => r.id === sk.id))
                  .map((sk) => (
                    <option key={sk.id} value={sk.id}>{sk.name}</option>
                  ))}
              </select>
            </label>
          )}

          {/* True Body Shell Target Picker */}
          {draft.kind === "shell" && solidModels.length > 0 && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Target Body to Hollow</span>
              <select
                value={draft.shellTargetId ?? ""}
                onChange={(e) => {
                  const tgt = solidModels.find((m) => m.id === e.target.value);
                  patchDraft({
                    shellTargetId: e.target.value || undefined,
                    ...(tgt
                      ? {
                          name: `Shell ${tgt.name}`,
                          xMm: tgt.xMm,
                          yMm: tgt.yMm,
                          zMm: tgt.zMm,
                          widthMm: tgt.widthMm,
                          depthMm: tgt.depthMm,
                          heightMm: tgt.heightMm,
                          rotZDeg: tgt.rotZDeg,
                        }
                      : {}),
                  });
                }}
                style={UI.input}
              >
                <option value="">Standalone Hollow Box</option>
                {solidModels
                  .filter((m) => m.boolOp !== "subtract")
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.kind})</option>
                  ))}
              </select>
            </label>
          )}

          {draft.kind === "loft" && sketches.length > 1 && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Profile 2 (Top)</span>
              <select
                value={draft.sketchId2 ?? ""}
                onChange={(e) => patchDraft({ sketchId2: e.target.value || undefined })}
                style={UI.input}
              >
                <option value="">Auto-Tapered Circle</option>
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
            </label>
          )}

          {/* Parametric Size Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
            <ParamInput label="W (X)" value={resolvedDraft.widthMm} expr={draft.paramExprs?.widthMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("widthMm", Math.max(0.5, v), ex)} />
            <ParamInput label="D (Y)" value={resolvedDraft.depthMm} expr={draft.paramExprs?.depthMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("depthMm", Math.max(0.5, v), ex)} />
            <ParamInput label="H / Dist" value={resolvedDraft.heightMm} expr={draft.paramExprs?.heightMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("heightMm", Math.max(0.5, v), ex)} />
            <ParamInput label="Pos X" value={resolvedDraft.xMm} expr={draft.paramExprs?.xMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("xMm", v, ex)} />
            <ParamInput label="Pos Y" value={resolvedDraft.yMm} expr={draft.paramExprs?.yMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("yMm", v, ex)} />
            <ParamInput label="Pos Z" value={resolvedDraft.zMm} expr={draft.paramExprs?.zMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("zMm", v, ex)} />
          </div>

          {/* Feature-specific Fusion parameters */}
          {draft.kind === "emboss" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Emboss / Deboss Text</span>
              <input
                type="text"
                value={draft.embossText ?? "HYBRIDCAM"}
                onChange={(e) => patchDraft({ embossText: e.target.value })}
                style={{ ...UI.input, fontWeight: 700 }}
              />
            </label>
          )}
          {draft.kind === "extrude" && (() => {
            const curDir = draft.extrudeDir ?? "oneSide";
            const curH1 = Math.max(0.5, draft.heightMm);
            const curH2 = Math.max(0.5, draft.heightMm2 ?? curH1 * 0.5);
            // Recover exact sketch plane Z so switching One Side <-> Symmetric <-> Two Sides always anchors cleanly to the sketch plane!
            const planeZ =
              curDir === "symmetric"
                ? draft.zMm
                : curDir === "twoSides"
                ? draft.zMm - (curH1 - curH2) * 0.5
                : draft.zMm - (draft.boolOp === "subtract" ? -curH1 * 0.5 : curH1 * 0.5);
            const setDir = (nextDir: "oneSide" | "symmetric" | "twoSides") => {
              const nextZ =
                nextDir === "symmetric"
                  ? planeZ
                  : nextDir === "twoSides"
                  ? planeZ + (curH1 - curH2) * 0.5
                  : planeZ + (draft.boolOp === "subtract" ? -curH1 * 0.5 : curH1 * 0.5);
              patchDraft({
                extrudeDir: nextDir,
                heightMm2: nextDir === "twoSides" ? curH2 : draft.heightMm2,
                zMm: Number(nextZ.toFixed(2)),
              });
            };
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>Direction</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
                  {(
                    [
                      ["oneSide", "One Side"],
                      ["symmetric", "Symmetric"],
                      ["twoSides", "Two Sides"],
                    ] as ["oneSide" | "symmetric" | "twoSides", string][]
                  ).map(([dir, lbl]) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setDir(dir)}
                      style={{
                        padding: "4px 4px",
                        borderRadius: 5,
                        border: `1px solid ${curDir === dir ? "#0696d7" : "#3c3f44"}`,
                        background: curDir === dir ? "#0696d7" : "#202225",
                        color: "#fff",
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {curDir === "twoSides" && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                    <span>Side 2 Distance (mm)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={curH2}
                      onChange={(e) => {
                        const nextH2 = Math.max(0.5, Number(e.target.value) || 0.5);
                        patchDraft({
                          heightMm2: nextH2,
                          zMm: Number((planeZ + (curH1 - nextH2) * 0.5).toFixed(2)),
                        });
                      }}
                      style={UI.input}
                    />
                  </label>
                )}
              </div>
            );
          })()}
          {(draft.kind === "extrude" || draft.kind === "loft" || draft.kind === "box" || draft.kind === "cylinder") && (
            <ParamInput label="Draft / Taper Angle" unit="°" value={resolvedDraft.taperDeg ?? 0} expr={draft.paramExprs?.taperDeg} env={paramEnv} onChange={(v, ex) => patchDraftParam("taperDeg", Math.max(-45, Math.min(45, v)), ex)} />
          )}
          {draft.kind === "revolve" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Revolve Axis</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                {(["Y", "X"] as const).map((ax) => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => patchDraft({ revolveAxis: ax })}
                    style={{
                      padding: "4px 4px",
                      borderRadius: 5,
                      border: `1px solid ${(draft.revolveAxis ?? "Y") === ax ? "#0696d7" : "#3c3f44"}`,
                      background: (draft.revolveAxis ?? "Y") === ax ? "#0696d7" : "#202225",
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {ax === "Y" ? "Y Axis (Vertical)" : "X Axis (Horizontal)"}
                  </button>
                ))}
              </div>
              <ParamInput label="Revolve Angle" unit="°" value={resolvedDraft.revolveDeg ?? 360} expr={draft.paramExprs?.revolveDeg} env={paramEnv} onChange={(v, ex) => patchDraftParam("revolveDeg", Math.max(15, Math.min(360, v)), ex)} />
            </div>
          )}
          {(draft.kind === "shell" || draft.kind === "sweep" || draft.kind === "rib") && (
            <ParamInput
              label={draft.kind === "shell" ? "Wall Thickness" : draft.kind === "rib" ? "Rib Thickness" : "Tube Diameter"}
              value={resolvedDraft.wallThicknessMm ?? 3}
              expr={draft.paramExprs?.wallThicknessMm}
              env={paramEnv}
              onChange={(v, ex) => patchDraftParam("wallThicknessMm", Math.max(0.5, v), ex)}
            />
          )}
          {draft.kind === "hole" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 10.5, color: "#38bdf8", background: "rgba(6, 150, 215, 0.14)", border: "1px solid rgba(56, 189, 248, 0.35)", borderRadius: 5, padding: "4px 7px" }}>
                Tip: Click any 3D body face to drop this hole right where you click!
              </div>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Standard Bolt Presets</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
                {BOLT_HOLE_PRESETS.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() =>
                      patchDraft({
                        name: `${bp.label} Hole`,
                        widthMm: bp.clearanceMm,
                        depthMm: bp.clearanceMm,
                        counterboreDiamMm: bp.cbDiamMm,
                        counterboreDepthMm: bp.cbDepthMm,
                      })
                    }
                    style={{
                      padding: "3px 4px",
                      borderRadius: 4,
                      border: "1px solid #3c3f44",
                      background: "#202225",
                      color: "#38bdf8",
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {bp.label}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>Hole Type</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
                {(["simple", "counterbore", "countersink"] as const).map((ht) => (
                  <button
                    key={ht}
                    type="button"
                    onClick={() => patchDraft({ holeType: ht })}
                    style={{
                      padding: "4px 4px",
                      borderRadius: 5,
                      border: `1px solid ${(draft.holeType ?? "simple") === ht ? "#38bdf8" : "#334155"}`,
                      background: (draft.holeType ?? "simple") === ht ? "#2563eb" : "#0f172a",
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                      textTransform: "capitalize",
                    }}
                  >
                    {ht}
                  </button>
                ))}
              </div>
              {(draft.holeType === "counterbore" || draft.holeType === "countersink") && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                    <span>Head Ø (mm)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={draft.counterboreDiamMm ?? Number((draft.widthMm * 1.6).toFixed(1))}
                      onChange={(e) => patchDraft({ counterboreDiamMm: Math.max(draft.widthMm + 1, Number(e.target.value)) })}
                      style={UI.input}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                    <span>Head Depth (mm)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={draft.counterboreDepthMm ?? 4}
                      onChange={(e) => patchDraft({ counterboreDepthMm: Math.max(0.5, Number(e.target.value)) })}
                      style={UI.input}
                    />
                  </label>
                </div>
              )}
            </div>
          )}
          {(draft.kind === "box" || draft.kind === "extrude" || draft.kind === "pipe") && (
            <ParamInput label="Fillet / Chamfer" value={resolvedDraft.bevelMm} expr={draft.paramExprs?.bevelMm} env={paramEnv} onChange={(v, ex) => patchDraftParam("bevelMm", Math.max(0, v), ex)} />
          )}
        </div>
      )}

      {/* 3. FILLET / CHAMFER DIALOG */}
      {(dialog.kind === "fillet" || dialog.kind === "chamfer") && draft && resolvedDraft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>Target Body: <strong style={{ color: "#f8fafc" }}>{draft.name}</strong></div>
          <ParamInput
            label={dialog.kind === "chamfer" ? "Chamfer Distance (45°)" : "Fillet Radius (mm)"}
            value={resolvedDraft.bevelMm}
            expr={draft.paramExprs?.bevelMm}
            env={paramEnv}
            onChange={(v, ex) => patchDraftParam("bevelMm", Math.max(0, Math.min(12, v)), ex)}
          />
        </div>
      )}

      {/* 3b. FUSION 360 MOVE / COPY (M) DIALOG */}
      {dialog.kind === "moveCopy" && draft && dialog.origSolid && (() => {
        const orig = dialog.origSolid;
        const dx = dialog.moveDx ?? 0;
        const dy = dialog.moveDy ?? 0;
        const dz = dialog.moveDz ?? 0;
        const rx = dialog.moveRx ?? 0;
        const ry = dialog.moveRy ?? 0;
        const rz = dialog.moveRz ?? 0;
        const mode = dialog.moveMode ?? "free";
        const updateDelta = (patch: Partial<FusionOpDialogState>) => {
          const next = { ...dialog, ...patch };
          const ndx = next.moveDx ?? 0;
          const ndy = next.moveDy ?? 0;
          const ndz = next.moveDz ?? 0;
          const nrx = next.moveRx ?? 0;
          const nry = next.moveRy ?? 0;
          const nrz = next.moveRz ?? 0;
          onUpdateDialog({
            ...next,
            draftSolid: {
              ...orig,
              id: next.moveCreateCopy ? `solid-${Date.now()}-copy` : orig.id,
              name: next.moveCreateCopy ? `${orig.name} (Copy)` : orig.name,
              xMm: Number((orig.xMm + ndx).toFixed(2)),
              yMm: Number((orig.yMm + ndy).toFixed(2)),
              zMm: Number((orig.zMm + ndz).toFixed(2)),
              rotXDeg: Number((orig.rotXDeg + nrx).toFixed(1)),
              rotYDeg: Number((orig.rotYDeg + nry).toFixed(1)),
              rotZDeg: Number((orig.rotZDeg + nrz).toFixed(1)),
            },
          });
        };
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Selection: <strong style={{ color: "#f8fafc" }}>{orig.name}</strong></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
              {(
                [
                  ["free", "Free Move"],
                  ["translate", "Translate"],
                  ["rotate", "Rotate"],
                ] as ["free" | "translate" | "rotate", string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateDelta({ moveMode: m })}
                  style={{
                    padding: "4px 4px",
                    borderRadius: 5,
                    border: `1px solid ${mode === m ? "#38bdf8" : "#334155"}`,
                    background: mode === m ? "#2563eb" : "#0f172a",
                    color: "#fff",
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {(mode === "free" || mode === "translate") && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#f87171" }}>
                  <span>X Dist (mm)</span>
                  <input type="number" step="1" value={dx} onChange={(e) => updateDelta({ moveDx: Number(e.target.value) })} style={UI.input} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#4ade80" }}>
                  <span>Y Dist (mm)</span>
                  <input type="number" step="1" value={dy} onChange={(e) => updateDelta({ moveDy: Number(e.target.value) })} style={UI.input} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#60a5fa" }}>
                  <span>Z Dist (mm)</span>
                  <input type="number" step="1" value={dz} onChange={(e) => updateDelta({ moveDz: Number(e.target.value) })} style={UI.input} />
                </label>
              </div>
            )}
            {(mode === "free" || mode === "rotate") && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#f87171" }}>
                  <span>X Angle (°)</span>
                  <input type="number" step="5" value={rx} onChange={(e) => updateDelta({ moveRx: Number(e.target.value) })} style={UI.input} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#4ade80" }}>
                  <span>Y Angle (°)</span>
                  <input type="number" step="5" value={ry} onChange={(e) => updateDelta({ moveRy: Number(e.target.value) })} style={UI.input} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#60a5fa" }}>
                  <span>Z Angle (°)</span>
                  <input type="number" step="5" value={rz} onChange={(e) => updateDelta({ moveRz: Number(e.target.value) })} style={UI.input} />
                </label>
              </div>
            )}
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#e2e8f0", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(dialog.moveCreateCopy)}
                onChange={(e) => updateDelta({ moveCreateCopy: e.target.checked })}
              />
              <span>Create Copy</span>
            </label>
          </div>
        );
      })()}

      {/* 3c. SCALE DIALOG */}
      {dialog.kind === "scale" && draft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={dialog.scaleUniform !== false}
              onChange={(e) => onUpdateDialog({ ...dialog, scaleUniform: e.target.checked })}
            />
            <span>Uniform Scale</span>
          </label>
          {dialog.scaleUniform !== false ? (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Scale Factor</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="10"
                value={draft.scaleX ?? 1}
                onChange={(e) => {
                  const s = Math.max(0.1, Number(e.target.value) || 1);
                  patchDraft({ scaleX: s, scaleY: s, scaleZ: s });
                }}
                style={UI.input}
              />
            </label>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Scale X</span>
                <input type="number" step="0.1" min="0.1" value={draft.scaleX ?? 1} onChange={(e) => patchDraft({ scaleX: Math.max(0.1, Number(e.target.value) || 1) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Scale Y</span>
                <input type="number" step="0.1" min="0.1" value={draft.scaleY ?? 1} onChange={(e) => patchDraft({ scaleY: Math.max(0.1, Number(e.target.value) || 1) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Scale Z</span>
                <input type="number" step="0.1" min="0.1" value={draft.scaleZ ?? 1} onChange={(e) => patchDraft({ scaleZ: Math.max(0.1, Number(e.target.value) || 1) })} style={UI.input} />
              </label>
            </div>
          )}
        </div>
      )}

      {/* 3d. ALIGN DIALOG */}
      {dialog.kind === "align" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Alignment Mode</span>
            <select
              value={dialog.alignMode ?? "floor"}
              onChange={(e) => onUpdateDialog({ ...dialog, alignMode: e.target.value as FusionOpDialogState["alignMode"] })}
              style={UI.input}
            >
              <option value="floor">Bottom to Stock Floor</option>
              <option value="centerXY">Center at Origin (X=0, Y=0)</option>
              <option value="topOfTarget">Stack on Top of Target Body</option>
              <option value="centerOfTarget">Center on Target Body (X, Y)</option>
            </select>
          </label>
          {(dialog.alignMode === "topOfTarget" || dialog.alignMode === "centerOfTarget") && solidModels.length > 1 && (
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
              <span>Target Body</span>
              <select
                value={dialog.alignTargetId ?? solidModels[0]?.id ?? ""}
                onChange={(e) => onUpdateDialog({ ...dialog, alignTargetId: e.target.value })}
                style={UI.input}
              >
                {solidModels.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {/* 3e. COMBINE DIALOG */}
      {dialog.kind === "combine" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Tool Body (Boolean Operation Target)</span>
            <select
              value={dialog.combineToolId ?? activeSolid?.id ?? ""}
              onChange={(e) => onUpdateDialog({ ...dialog, combineToolId: e.target.value })}
              style={UI.input}
            >
              {solidModels.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
            {(
              [
                ["union", "Join", "#16a34a"],
                ["subtract", "Cut", "#dc2626"],
                ["intersect", "Intersect", "#d97706"],
              ] as [BooleanOp, string, string][]
            ).map(([op, lbl, col]) => (
              <button
                key={op}
                type="button"
                onClick={() => onUpdateDialog({ ...dialog, combineOp: op })}
                style={{
                  padding: "5px 4px",
                  borderRadius: 5,
                  border: `1px solid ${(dialog.combineOp ?? "subtract") === op ? col : "#334155"}`,
                  background: (dialog.combineOp ?? "subtract") === op ? col : "#0f172a",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(dialog.combineKeepTools)}
              onChange={(e) => onUpdateDialog({ ...dialog, combineKeepTools: e.target.checked })}
            />
            <span>Keep Tool Body (Duplicate)</span>
          </label>
        </div>
      )}

      {/* 3f. SPLIT BODY DIALOG */}
      {dialog.kind === "splitBody" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>Splits the active body into two independent bodies along a plane:</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
            {(["X", "Y", "Z"] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onUpdateDialog({ ...dialog, splitAxis: ax })}
                style={{
                  padding: "5px",
                  borderRadius: 5,
                  border: `1px solid ${(dialog.splitAxis ?? "X") === ax ? "#38bdf8" : "#334155"}`,
                  background: (dialog.splitAxis ?? "X") === ax ? "#2563eb" : "#0f172a",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: "pointer",
                }}
              >
                Split {ax}
              </button>
            ))}
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Split Plane Offset (mm)</span>
            <input type="number" step="1" value={dialog.splitPosMm ?? 0} onChange={(e) => onUpdateDialog({ ...dialog, splitPosMm: Number(e.target.value) })} style={UI.input} />
          </label>
        </div>
      )}

      {/* 3g. SECTION ANALYSIS (LIVE CROSS-SECTION) */}
      {dialog.kind === "sectionAnalysis" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={sectionAnalysis.enabled}
              onChange={(e) => onChangeSectionAnalysis({ ...sectionAnalysis, enabled: e.target.checked })}
            />
            <span>Enable Live Cross-Section</span>
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
            {(["x", "y", "z"] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onChangeSectionAnalysis({ ...sectionAnalysis, enabled: true, axis: ax })}
                style={{
                  padding: "5px",
                  borderRadius: 5,
                  border: `1px solid ${sectionAnalysis.axis === ax ? "#38bdf8" : "#334155"}`,
                  background: sectionAnalysis.axis === ax ? "#2563eb" : "#0f172a",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 11,
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                Slice {ax}
              </button>
            ))}
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: "#94a3b8" }}>
            <span>Cut Plane Offset: <strong style={{ color: "#f8fafc" }}>{sectionAnalysis.offsetMm.toFixed(1)} mm</strong></span>
            <input
              type="range"
              min={-Math.max(stock.widthMm, stock.depthMm) * 0.5}
              max={Math.max(stock.widthMm, stock.depthMm) * 0.5}
              step={0.5}
              value={sectionAnalysis.offsetMm}
              onChange={(e) => onChangeSectionAnalysis({ ...sectionAnalysis, enabled: true, offsetMm: Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            onClick={() => onChangeSectionAnalysis({ ...sectionAnalysis, flipped: !sectionAnalysis.flipped })}
            style={UI.btnSecondary}
          >
            Flip Section Direction
          </button>
        </div>
      )}

      {/* 3h. APPEARANCE / MATERIAL LIBRARY */}
      {dialog.kind === "appearance" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {APPEARANCE_PRESETS.map((ap) => (
            <button
              key={ap.id}
              type="button"
              onClick={() => onApplyAppearance(ap.hex)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "6px 7px",
                borderRadius: 6,
                border: activeSolid?.colorHex === ap.hex ? "1px solid #38bdf8" : "1px solid #334155",
                background: "#0f172a",
                color: "#e2e8f0",
                fontSize: 11,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <span style={{ width: 14, height: 14, borderRadius: 4, background: ap.hex, border: "1px solid rgba(255,255,255,0.25)", flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ap.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* 3i. SKETCH PATTERN DIALOG */}
      {dialog.kind === "sketchPattern" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {(
              [
                ["rect", "Rectangular"],
                ["circ", "Circular (Bolt Circle)"],
              ] as ["rect" | "circ", string][]
            ).map(([t, lbl]) => (
              <button
                key={t}
                type="button"
                onClick={() => onUpdateDialog({ ...dialog, sketchPatternType: t })}
                style={{
                  padding: "5px",
                  borderRadius: 5,
                  border: `1px solid ${(dialog.sketchPatternType ?? "rect") === t ? "#38bdf8" : "#334155"}`,
                  background: (dialog.sketchPatternType ?? "rect") === t ? "#2563eb" : "#0f172a",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
          {(dialog.sketchPatternType ?? "rect") === "rect" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Count X</span>
                <input type="number" min={1} max={12} value={dialog.countX ?? 3} onChange={(e) => onUpdateDialog({ ...dialog, countX: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Spacing X</span>
                <input type="number" step="1" value={dialog.spacingX ?? 20} onChange={(e) => onUpdateDialog({ ...dialog, spacingX: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Count Y</span>
                <input type="number" min={1} max={12} value={dialog.countY ?? 2} onChange={(e) => onUpdateDialog({ ...dialog, countY: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Spacing Y</span>
                <input type="number" step="1" value={dialog.spacingY ?? 20} onChange={(e) => onUpdateDialog({ ...dialog, spacingY: Number(e.target.value) })} style={UI.input} />
              </label>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Quantity</span>
                <input type="number" min={2} max={24} value={dialog.circCount ?? 6} onChange={(e) => onUpdateDialog({ ...dialog, circCount: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
                <span>Bolt Circle R (mm)</span>
                <input type="number" min={2} step="1" value={dialog.circRadius ?? 25} onChange={(e) => onUpdateDialog({ ...dialog, circRadius: Number(e.target.value) })} style={UI.input} />
              </label>
            </div>
          )}
        </div>
      )}

      {/* 3j. SKETCH OFFSET DIALOG (+ / - with Flip button) */}
      {dialog.kind === "sketchOffset" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#9aa0a6" }}>
            Positive (<code>+</code>) offsets outward; negative (<code>-</code>) offsets inward.
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8", flex: 1 }}>
              <span>Offset Position (mm)</span>
              <input
                type="number"
                step="0.5"
                value={dialog.sketchOffsetMm ?? 2}
                onChange={(e) => onUpdateDialog({ ...dialog, sketchOffsetMm: Number(e.target.value) })}
                style={UI.input}
                autoFocus
              />
            </label>
            <button
              type="button"
              title="Flip Offset Direction (+ / -)"
              onClick={() => onUpdateDialog({ ...dialog, sketchOffsetMm: Number((-(dialog.sketchOffsetMm ?? 2)).toFixed(2)) })}
              style={{ ...UI.btnSecondary, padding: "6px 10px", fontWeight: 700, color: "#38bdf8" }}
            >
              ⇄ Flip ({(dialog.sketchOffsetMm ?? 2) >= 0 ? "+" : "-"})
            </button>
          </div>
        </div>
      )}

      {/* 4. OFFSET CONSTRUCTION PLANE DIALOG */}
      {dialog.kind === "offsetPlane" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Plane Name</span>
            <input type="text" value={dialog.planeName ?? "Plane 1"} onChange={(e) => onUpdateDialog({ ...dialog, planeName: e.target.value })} style={UI.input} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Offset Z Distance (mm from Top Z=0)</span>
            <input type="number" step="1" value={dialog.planeOffsetMm ?? 0} onChange={(e) => onUpdateDialog({ ...dialog, planeOffsetMm: Number(e.target.value) })} style={UI.input} />
          </label>
        </div>
      )}

      {/* 5. RECTANGULAR PATTERN DIALOG */}
      {dialog.kind === "rectPattern" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Count X</span>
            <input type="number" min={1} max={10} value={dialog.countX ?? 3} onChange={(e) => onUpdateDialog({ ...dialog, countX: Math.max(1, Math.min(10, Number(e.target.value))) })} style={UI.input} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Spacing X (mm)</span>
            <input type="number" step="1" value={dialog.spacingX ?? 25} onChange={(e) => onUpdateDialog({ ...dialog, spacingX: Number(e.target.value) })} style={UI.input} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Count Y</span>
            <input type="number" min={1} max={10} value={dialog.countY ?? 1} onChange={(e) => onUpdateDialog({ ...dialog, countY: Math.max(1, Math.min(10, Number(e.target.value))) })} style={UI.input} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Spacing Y (mm)</span>
            <input type="number" step="1" value={dialog.spacingY ?? 25} onChange={(e) => onUpdateDialog({ ...dialog, spacingY: Number(e.target.value) })} style={UI.input} />
          </label>
        </div>
      )}

      {/* 6. CIRCULAR PATTERN DIALOG */}
      {dialog.kind === "circPattern" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Quantity</span>
            <input type="number" min={2} max={24} value={dialog.circCount ?? 6} onChange={(e) => onUpdateDialog({ ...dialog, circCount: Math.max(2, Math.min(24, Number(e.target.value))) })} style={UI.input} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11, color: "#94a3b8" }}>
            <span>Orbit Radius (mm)</span>
            <input type="number" min={5} step="1" value={dialog.circRadius ?? 30} onChange={(e) => onUpdateDialog({ ...dialog, circRadius: Math.max(1, Number(e.target.value)) })} style={UI.input} />
          </label>
        </div>
      )}

      {/* 7. MIRROR DIALOG */}
      {dialog.kind === "mirror" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>Mirror Plane:</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {(["X", "Y"] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onUpdateDialog({ ...dialog, mirrorAxis: ax })}
                style={{
                  padding: "7px 8px",
                  borderRadius: 6,
                  border: `1px solid ${(dialog.mirrorAxis ?? "X") === ax ? "#38bdf8" : "#334155"}`,
                  background: (dialog.mirrorAxis ?? "X") === ax ? "#2563eb" : "#0f172a",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Across {ax} = 0
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 8. MEASURE / INSPECT DIALOG (True 2-Point 3D Measure + Body Summary) */}
      {dialog.kind === "measure" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }}>
          <div style={{ padding: 8, borderRadius: 6, background: "#1e2126", border: "1px solid #35383d", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10, fontWeight: 800, color: "#38bdf8", letterSpacing: "0.06em" }}>
                2-POINT 3D DISTANCE
              </span>
              {measurePoints.length > 0 && onClearMeasurePoints && (
                <button
                  type="button"
                  onClick={onClearMeasurePoints}
                  style={{ ...UI.btnSecondary, fontSize: 10, padding: "1px 6px" }}
                >
                  Clear
                </button>
              )}
            </div>
            {measurePoints.length === 0 && (
              <div style={{ fontSize: 11, color: "#9aa0a6" }}>
                Click any 2 points on 3D bodies or sketches in the viewport to measure exact distance.
              </div>
            )}
            {measurePoints.length === 1 && (
              <div style={{ fontSize: 11, color: "#fbbf24" }}>
                Point 1: ({measurePoints[0][0].toFixed(2)}, {measurePoints[0][1].toFixed(2)}, {measurePoints[0][2].toFixed(2)}) mm — click Point 2...
              </div>
            )}
            {measurePoints.length >= 2 && (() => {
              const [a, b] = measurePoints;
              const dx = b[0] - a[0];
              const dy = b[1] - a[1];
              const dz = b[2] - a[2];
              const dist = Math.hypot(dx, dy, dz);
              return (
                <>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#4ade80" }}>
                    {dist.toFixed(2)} mm
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
                    <div>ΔX: <strong>{Math.abs(dx).toFixed(2)}</strong></div>
                    <div>ΔY: <strong>{Math.abs(dy).toFixed(2)}</strong></div>
                    <div>ΔZ: <strong>{Math.abs(dz).toFixed(2)}</strong></div>
                  </div>
                  <div style={{ fontSize: 10, color: "#94a3b8" }}>
                    P1: ({a[0].toFixed(1)}, {a[1].toFixed(1)}, {a[2].toFixed(1)}) → P2: ({b[0].toFixed(1)}, {b[1].toFixed(1)}, {b[2].toFixed(1)})
                  </div>
                </>
              );
            })()}
          </div>

          {activeSolid ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 3, borderTop: "1px solid #35383d", paddingTop: 6 }}>
              <div>Selected Body: <strong>{activeSolid.name}</strong></div>
              <div>Bounding Box: <strong>{activeSolid.widthMm.toFixed(2)} × {activeSolid.depthMm.toFixed(2)} × {activeSolid.heightMm.toFixed(2)} mm</strong></div>
              <div>Center (X, Y, Z): <strong>({activeSolid.xMm.toFixed(1)}, {activeSolid.yMm.toFixed(1)}, {activeSolid.zMm.toFixed(1)}) mm</strong></div>
              <div>Approx. Volume: <strong>{((activeSolid.widthMm * activeSolid.depthMm * activeSolid.heightMm) / 1000).toFixed(2)} cm³</strong></div>
            </div>
          ) : (
            <div style={{ color: "#94a3b8", fontSize: 11 }}>Select a body in the Browser to also inspect its bounding box and volume.</div>
          )}
        </div>
      )}

      {/* OK / Cancel Footer */}
      {dialog.kind !== "sketchPlane" && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, borderTop: "1px solid #334155", paddingTop: 8 }}>
          <button type="button" onClick={onCancel} style={{ ...UI.btnSecondary, padding: "5px 12px" }}>
            {dialog.kind === "measure" || dialog.kind === "sectionAnalysis" || dialog.kind === "appearance" ? "Close" : "Cancel"}
          </button>
          {dialog.kind !== "measure" && dialog.kind !== "sectionAnalysis" && dialog.kind !== "appearance" && (
            <button type="button" onClick={onConfirm} style={{ ...UI.btnAccentSmall, padding: "5px 16px" }}>
              OK
            </button>
          )}
        </div>
      )}
    </div>
  );
};
