import React, { useState } from "react";
import { JobConfig } from "../camEngine";
import { SolidModelNode } from "../solidCsg";
import { VectorShape } from "../vectorSketch";
import { InlayStudioPage } from "./InlayStudioPage";
import { PlywoodStudioPage } from "./PlywoodStudioPage";
import { WoodworkingWizardsPage } from "./WoodworkingWizardsPage";
import { WoodworkingSendPayload, WoodworkingSubTab } from "./woodworkingTypes";

interface WoodworkingWorkspaceProps {
  job: JobConfig;
  vectorShapes: VectorShape[];
  solidModels: SolidModelNode[];
  onImportShapes: (shapes: VectorShape[]) => void;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const SUBTABS: Array<{ id: WoodworkingSubTab; title: string; subtitle: string; icon: string }> = [
  { id: "plywood", title: "Plywood & Flat-Pack", subtitle: "Boxes, Cabinets, Dogbones, Kerf Bends & Nesting", icon: "▤" },
  { id: "inlay", title: "Inlay Studio", subtitle: "V-Carve Tapered Inlays, Straight Inlays & Bowties", icon: "❖" },
  { id: "wizards", title: "Woodworking Wizards", subtitle: "Spoilboard, Boards, Keyholes, Fluted Panels & Joinery", icon: "✦" },
];

export const WoodworkingWorkspace: React.FC<WoodworkingWorkspaceProps> = ({
  job,
  vectorShapes,
  solidModels,
  onImportShapes,
  onSendPayload,
}) => {
  const [subTab, setSubTab] = useState<WoodworkingSubTab>("plywood");

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "10px 14px", gap: 10, overflow: "hidden", boxSizing: "border-box" }}>
      {/* Sub-Navigation Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "var(--hc-panel-bg, #161b22)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 10, padding: "6px 10px" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
                  gap: 8,
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: active ? "1px solid #38bdf8" : "1px solid transparent",
                  background: active ? "rgba(37, 99, 235, 0.25)" : "transparent",
                  color: active ? "#f8fafc" : "#94a3b8",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 15, color: active ? "#38bdf8" : "#64748b" }}>{t.icon}</span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.15 }}>{t.title}</div>
                  <div style={{ fontSize: 10, color: active ? "#bae6fd" : "#64748b" }}>{t.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: "#94a3b8" }}>
          Active Stock: <strong style={{ color: "#f8fafc" }}>{job.widthMm}×{job.depthMm}×{job.thicknessMm} mm</strong>
        </div>
      </div>

      {/* Active Sub-Page */}
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {subTab === "plywood" && (
          <PlywoodStudioPage job={job} solidModels={solidModels} onSendPayload={onSendPayload} />
        )}
        {subTab === "inlay" && (
          <InlayStudioPage vectorShapes={vectorShapes} onImportShapes={onImportShapes} onSendPayload={onSendPayload} />
        )}
        {subTab === "wizards" && (
          <WoodworkingWizardsPage job={job} onSendPayload={onSendPayload} />
        )}
      </div>
    </div>
  );
};
