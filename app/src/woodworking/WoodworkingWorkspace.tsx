import React, { useEffect, useRef, useState } from "react";
import { JobConfig } from "../camEngine";
import { SolidModelNode } from "../solidCsg";
import { shapeToPolylineMm, VectorShape } from "../vectorSketch";
import { CutListPage, ImportedCutListSeed } from "./CutListPage";
import { FeedsSpeedsPage } from "./FeedsSpeedsPage";
import { InlayStudioPage } from "./InlayStudioPage";
import { PlywoodBuilderKind } from "./plywoodEngine";
import { PlywoodStudioPage } from "./PlywoodStudioPage";
import { TemplatesJigsPage } from "./TemplatesJigsPage";
import { WoodworkingWizardsPage } from "./WoodworkingWizardsPage";
import {
  WoodworkingHandoffRequest,
  WoodworkingSendPayload,
  WoodworkingSubTab,
} from "./woodworkingTypes";
import { usePersistedWoodworkingState } from "./woodworkingStorage";

interface WoodworkingWorkspaceProps {
  job: JobConfig;
  vectorShapes: VectorShape[];
  solidModels: SolidModelNode[];
  handoff?: WoodworkingHandoffRequest | null;
  onImportShapes: (shapes: VectorShape[]) => void;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
  onApplyFeedsToOps?: (feeds: { feedMmMin: number; plungeMmMin: number; rpm: number; stepdownMm: number; label: string }) => void;
}

const SUBTABS: Array<{ id: WoodworkingSubTab; title: string; subtitle: string; icon: string }> = [
  { id: "plywood", title: "Plywood & Cabinets", subtitle: "Boxes, Drawers, Cleats & Tambour", icon: "▤" },
  { id: "cutlist", title: "Cut-List & Lumber", subtitle: "Sheets, Board-Feet, CSV & PDF", icon: "▦" },
  { id: "templates", title: "Templates & Jigs", subtitle: "SVG/DXF/3D, Bending Forms & Jigs", icon: "◎" },
  { id: "inlay", title: "Inlay Studio", subtitle: "V-Carve Tapered Inlays & Bowties", icon: "❖" },
  { id: "wizards", title: "Shop Wizards", subtitle: "Boards, Frames, Dovetails & Signs", icon: "✦" },
  { id: "feeds", title: "Feeds & Speeds", subtitle: "Chip-Load Gauge & Wood Advisor", icon: "⚡" },
];

export const WoodworkingWorkspace: React.FC<WoodworkingWorkspaceProps> = ({
  job,
  vectorShapes,
  solidModels,
  handoff = null,
  onImportShapes,
  onSendPayload,
  onApplyFeedsToOps,
}) => {
  const [subTab, setSubTab] = usePersistedWoodworkingState<WoodworkingSubTab>("subTab", "plywood");
  const [cutListSeed, setCutListSeed] = useState<ImportedCutListSeed | null>(null);
  const [templateSource, setTemplateSource] = useState<{ seq: number; preset: "activeSketches" | "activeSolids" } | null>(null);
  const [inlaySketchesSeq, setInlaySketchesSeq] = useState<number>(0);
  const [plywoodBuilderReq, setPlywoodBuilderReq] = useState<{ seq: number; builder: PlywoodBuilderKind } | null>(null);
  const lastHandoffSeqRef = useRef<number>(0);

  // Route deep-link handoffs sent directly from Design / Sketch mode!
  useEffect(() => {
    if (!handoff || handoff.seq === lastHandoffSeqRef.current) return;
    lastHandoffSeqRef.current = handoff.seq;

    if (handoff.target === "templateFromSketch") {
      setTemplateSource({ seq: handoff.seq, preset: "activeSketches" });
      setSubTab("templates");
    } else if (handoff.target === "templateFrom3d") {
      setTemplateSource({ seq: handoff.seq, preset: "activeSolids" });
      setSubTab("templates");
    } else if (handoff.target === "inlayFromSketch") {
      setInlaySketchesSeq(handoff.seq);
      setSubTab("inlay");
    } else if (handoff.target === "waffleFrom3d") {
      setPlywoodBuilderReq({ seq: handoff.seq, builder: "waffleSlicer" });
      setSubTab("plywood");
    } else if (handoff.target === "cutlistFromDesign") {
      const items: Array<{ label: string; widthMm: number; depthMm: number; thicknessMm: number; qty: number }> = [];
      const visSolids = solidModels.filter((s) => s.visible && !s.suppressed && s.boolOp !== "subtract");
      for (const s of visSolids) {
        items.push({
          label: s.name || "3D Solid",
          widthMm: Number(Math.max(10, s.widthMm).toFixed(1)),
          depthMm: Number(Math.max(10, s.depthMm).toFixed(1)),
          thicknessMm: Number(Math.max(3, s.heightMm).toFixed(1)),
          qty: 1,
        });
      }
      if (items.length === 0) {
        const visSketches = vectorShapes.filter((s) => s.visible && !s.construction && (s.sketchPlane ?? "XY") === "XY");
        for (const s of visSketches) {
          const pts = shapeToPolylineMm(s);
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const [x, y] of pts) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          const w = Number.isFinite(minX) ? Math.max(10, maxX - minX) : Math.max(10, s.widthMm);
          const d = Number.isFinite(minY) ? Math.max(10, maxY - minY) : Math.max(10, s.heightMm);
          items.push({
            label: s.name || "Sketch Part",
            widthMm: Number(w.toFixed(1)),
            depthMm: Number(d.toFixed(1)),
            thicknessMm: Number(Math.max(3, job.thicknessMm).toFixed(1)),
            qty: 1,
          });
        }
      }
      if (items.length > 0) {
        setCutListSeed({ seq: handoff.seq, sheetW: Math.max(600, job.widthMm), sheetD: Math.max(600, job.depthMm), items });
      }
      setSubTab("cutlist");
    }
  }, [handoff, solidModels, vectorShapes, job.widthMm, job.depthMm, job.thicknessMm]);

  const handleOpenCutListFromPlywood = (
    items: Array<{ label: string; widthMm: number; depthMm: number; thicknessMm: number; qty: number }>,
    sheetW: number,
    sheetD: number
  ) => {
    setCutListSeed((prev) => ({ seq: (prev?.seq ?? 0) + 1, sheetW, sheetD, items }));
    setSubTab("cutlist");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "10px 14px", gap: 10, overflow: "hidden", boxSizing: "border-box" }}>
      {/* Theme-Harmonized Sub-Navigation Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          background: "var(--hc-panel-bg, #161b22)",
          border: "1px solid var(--hc-border-strong, #30363d)",
          borderRadius: 10,
          padding: "5px 8px",
        }}
      >
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {SUBTABS.map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "5px 10px",
                  borderRadius: 8,
                  border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid transparent",
                  background: active ? "rgba(56, 189, 248, 0.14)" : "transparent",
                  color: active ? "var(--hc-text, #f8fafc)" : "var(--hc-muted, #94a3b8)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 14, color: active ? "var(--hc-accent-secondary, #38bdf8)" : "var(--hc-muted, #64748b)" }}>
                  {t.icon}
                </span>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, lineHeight: 1.15 }}>{t.title}</div>
                  <div style={{ fontSize: 9.5, color: active ? "var(--hc-section-title, #bae6fd)" : "var(--hc-muted, #64748b)" }}>
                    {t.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)" }}>
          Stock: <strong style={{ color: "var(--hc-text, #f8fafc)" }}>{job.widthMm}×{job.depthMm}×{job.thicknessMm} mm</strong>
        </div>
      </div>

      {/* Active Sub-Page */}
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {subTab === "plywood" && (
          <PlywoodStudioPage
            job={job}
            solidModels={solidModels}
            incomingBuilder={plywoodBuilderReq}
            onSendPayload={onSendPayload}
            onOpenCutList={handleOpenCutListFromPlywood}
          />
        )}
        {subTab === "cutlist" && (
          <CutListPage importedSeed={cutListSeed} onSendPayload={onSendPayload} />
        )}
        {subTab === "templates" && (
          <TemplatesJigsPage
            solidModels={solidModels}
            vectorShapes={vectorShapes}
            incomingSource={templateSource}
            onSendPayload={onSendPayload}
          />
        )}
        {subTab === "inlay" && (
          <InlayStudioPage
            vectorShapes={vectorShapes}
            incomingSketchesSeq={inlaySketchesSeq}
            onImportShapes={onImportShapes}
            onSendPayload={onSendPayload}
          />
        )}
        {subTab === "wizards" && (
          <WoodworkingWizardsPage job={job} onSendPayload={onSendPayload} />
        )}
        {subTab === "feeds" && (
          <FeedsSpeedsPage onApplyFeedsToOps={onApplyFeedsToOps} />
        )}
      </div>
    </div>
  );
};
