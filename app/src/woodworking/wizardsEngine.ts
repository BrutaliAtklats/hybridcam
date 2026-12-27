import { VectorShape } from "../vectorSketch";
import { WoodworkingOperationSpec, WoodworkingSendPayload } from "./woodworkingTypes";

export type WizardKind =
  | "spoilboard"
  | "cuttingBoard"
  | "keyhole"
  | "flutedPanel"
  | "joinery"
  | "twoSidedFlip";

export interface WizardConfig {
  kind: WizardKind;
  // 1. Spoilboard / Slab Flattening
  surfWidthMm: number;
  surfDepthMm: number;
  surfSkimMm: number;
  surfBitToolNumber: 19 | 20;
  surfPattern: "rasterX" | "rasterY" | "spiral";
  surfStepoverPct: number;
  surfGridType: "none" | "mft20" | "inserts";
  surfGridSpacingMm: number;
  // 2. Cutting Board & Serving Tray
  boardWidthMm: number;
  boardDepthMm: number;
  boardThickMm: number;
  boardCornerRadiusMm: number;
  includeJuiceGroove: boolean;
  juiceInsetMm: number;
  juiceDepthMm: number;
  includeDishPocket: boolean;
  dishDepthMm: number;
  dishWallMm: number;
  includeFingerHandles: boolean;
  // 3. Keyhole Hanging Slots
  keyholeCount: 1 | 2;
  keyholeSpacingMm: number;
  keyholeSlotLengthMm: number;
  keyholeDepthMm: number;
  keyholeOrientation: "up" | "right";
  keyholeYOffsetMm: number;
  // 4. Fluted / Reeded / Textured Panels
  panelWidthMm: number;
  panelDepthMm: number;
  panelPattern: "fluted" | "wave" | "scallop" | "basketweave";
  fluteSpacingMm: number;
  fluteDepthMm: number;
  fluteMarginMm: number;
  fluteRampPct: number;
  // 5. Standalone CNC Joinery
  joineryKind: "mortiseTenon" | "slidingDovetail";
  jointLengthMm: number;
  jointWidthMm: number;
  jointDepthMm: number;
  jointCount: number;
  jointPitchMm: number;
  jointClearanceMm: number;
  // 6. Two-Sided Flip & Dowel Alignment
  flipAxis: "X" | "Y";
  dowelDiamMm: number;
  dowelDepthMm: number;
  dowelCount: 2 | 3 | 4;
  dowelMarginMm: number;
  asymmetricFoolproofPin: boolean;
}

export const DEFAULT_WIZARD_CONFIG: WizardConfig = {
  kind: "spoilboard",
  surfWidthMm: 400,
  surfDepthMm: 300,
  surfSkimMm: 0.5,
  surfBitToolNumber: 19,
  surfPattern: "rasterX",
  surfStepoverPct: 45,
  surfGridType: "mft20",
  surfGridSpacingMm: 96,
  boardWidthMm: 380,
  boardDepthMm: 260,
  boardThickMm: 28,
  boardCornerRadiusMm: 18,
  includeJuiceGroove: true,
  juiceInsetMm: 20,
  juiceDepthMm: 4.5,
  includeDishPocket: false,
  dishDepthMm: 12,
  dishWallMm: 24,
  includeFingerHandles: true,
  keyholeCount: 2,
  keyholeSpacingMm: 200,
  keyholeSlotLengthMm: 18,
  keyholeDepthMm: 9.5,
  keyholeOrientation: "up",
  keyholeYOffsetMm: 60,
  panelWidthMm: 320,
  panelDepthMm: 220,
  panelPattern: "fluted",
  fluteSpacingMm: 14,
  fluteDepthMm: 4.0,
  fluteMarginMm: 14,
  fluteRampPct: 12,
  joineryKind: "mortiseTenon",
  jointLengthMm: 50,
  jointWidthMm: 12,
  jointDepthMm: 15,
  jointCount: 2,
  jointPitchMm: 90,
  jointClearanceMm: 0.15,
  flipAxis: "X",
  dowelDiamMm: 6.0,
  dowelDepthMm: 12.0,
  dowelCount: 3,
  dowelMarginMm: 16,
  asymmetricFoolproofPin: true,
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export interface WizardPreviewResult {
  summary: string;
  notes: string[];
  shapes: VectorShape[];
  boundsW: number;
  boundsD: number;
  payload: WoodworkingSendPayload;
}

export function buildWizardResult(cfg: WizardConfig, jobW: number, jobD: number, jobThick: number): WizardPreviewResult {
  const stamp = Date.now();
  let seq = 1;

  if (cfg.kind === "spoilboard") {
    const W = Math.max(80, cfg.surfWidthMm);
    const D = Math.max(80, cfg.surfDepthMm);
    const shapes: VectorShape[] = [];
    const boundaryId = `wiz-surf-${stamp}-${seq++}`;
    shapes.push({
      id: boundaryId,
      name: "Surfacing Area",
      kind: "rect",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: W,
      heightMm: D,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 4,
      depthMm: cfg.surfSkimMm,
      role: "carve",
      sketchPlane: "XY",
      sketchZMm: 0,
    });

    const drillIds: string[] = [];
    if (cfg.surfGridType !== "none") {
      const pitch = Math.max(30, cfg.surfGridSpacingMm);
      const holeDiam = cfg.surfGridType === "mft20" ? 20.0 : 8.0;
      const holeDepth = cfg.surfGridType === "mft20" ? Math.min(18, jobThick) : 12.0;
      const nx = Math.max(2, Math.floor((W - 40) / pitch) + 1);
      const ny = Math.max(2, Math.floor((D - 40) / pitch) + 1);
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const hx = round2((ix - (nx - 1) * 0.5) * pitch);
          const hy = round2((iy - (ny - 1) * 0.5) * pitch);
          const id = `wiz-grid-${stamp}-${seq++}`;
          shapes.push({
            id,
            name: cfg.surfGridType === "mft20" ? `MFT Dog ${ix + 1},${iy + 1}` : `Insert ${ix + 1},${iy + 1}`,
            kind: "circle",
            visible: true,
            xMm: hx,
            yMm: hy,
            widthMm: holeDiam,
            heightMm: holeDiam,
            rotationDeg: 0,
            cornerRadiusMm: 0,
            sides: 24,
            depthMm: holeDepth,
            role: "carve",
            sketchPlane: "XY",
            sketchZMm: 0,
          });
          drillIds.push(id);
        }
      }
    }

    const ops: WoodworkingOperationSpec[] = [
      {
        name: `1. Flatten Surface (${cfg.surfPattern} · Skim ${cfg.surfSkimMm} mm)`,
        strategy: "Surfacing",
        toolNumber: cfg.surfBitToolNumber,
        maxCutDepthMm: cfg.surfSkimMm,
        overrides: { stepoverPct: cfg.surfStepoverPct, stepdownMm: cfg.surfSkimMm },
        surfacingPattern: cfg.surfPattern,
        selectedSketchIds: [boundaryId],
      },
    ];
    if (drillIds.length > 0) {
      ops.push({
        name: cfg.surfGridType === "mft20" ? `2. MFT 20mm Dog-Hole Grid (${drillIds.length} holes)` : `2. Threaded Insert Grid (${drillIds.length} holes)`,
        strategy: cfg.surfGridType === "mft20" ? "Pocket2D" : "Drilling",
        toolNumber: 1, // 1/4" flat endmill
        maxCutDepthMm: cfg.surfGridType === "mft20" ? Math.min(18, jobThick) : 12,
        rampEnabled: true,
        selectedSketchIds: drillIds,
      });
    }

    return {
      summary: `Flatten ${W}×${D} mm (${cfg.surfPattern}, ${cfg.surfSkimMm} mm skim)${drillIds.length ? ` + ${drillIds.length} grid holes` : ""}`,
      notes: [
        "Set Z-Zero at the HIGHEST spot of your spoilboard or slab before running.",
        cfg.surfGridType === "mft20" ? "20 mm MFT dog holes are pocketed with a 1/4\" flat endmill for exact bench-dog fit." : "Run a 0.5 mm skim pass; repeat if low spots remain.",
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: `Spoilboard Surfacing (${W}×${D} mm)`,
        jobPatch: { widthMm: W, depthMm: D, material: "MdfPlywood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "cuttingBoard") {
    const W = Math.max(120, cfg.boardWidthMm);
    const D = Math.max(100, cfg.boardDepthMm);
    const r = Math.min(cfg.boardCornerRadiusMm, W * 0.25, D * 0.25);
    const shapes: VectorShape[] = [];
    const ops: WoodworkingOperationSpec[] = [];

    const boardId = `wiz-board-${stamp}-${seq++}`;
    shapes.push({
      id: boardId,
      name: "Board Outer Profile",
      kind: "rect",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: W,
      heightMm: D,
      rotationDeg: 0,
      cornerRadiusMm: r,
      sides: 4,
      depthMm: cfg.boardThickMm,
      role: "cutout",
      sketchPlane: "XY",
      sketchZMm: 0,
    });

    if (cfg.includeJuiceGroove) {
      const inset = Math.max(10, Math.min(Math.min(W, D) * 0.25, cfg.juiceInsetMm));
      const jId = `wiz-juice-${stamp}-${seq++}`;
      shapes.push({
        id: jId,
        name: "Juice Groove",
        kind: "rect",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: round2(W - inset * 2),
        heightMm: round2(D - inset * 2),
        rotationDeg: 0,
        cornerRadiusMm: Math.max(4, round2(r - inset * 0.4)),
        sides: 4,
        depthMm: cfg.juiceDepthMm,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      ops.push({
        name: `1. Juice Groove (Ballnose · ${cfg.juiceDepthMm} mm deep)`,
        strategy: "Contour2D",
        toolNumber: 9, // 1/4" Ballnose
        maxCutDepthMm: cfg.juiceDepthMm,
        rampEnabled: true,
        selectedSketchIds: [jId],
      });
    }

    if (cfg.includeDishPocket) {
      const wall = Math.max(12, Math.min(Math.min(W, D) * 0.3, cfg.dishWallMm));
      const dId = `wiz-dish-${stamp}-${seq++}`;
      shapes.push({
        id: dId,
        name: "Serving Tray Dish Pocket",
        kind: "rect",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: round2(W - wall * 2),
        heightMm: round2(D - wall * 2),
        rotationDeg: 0,
        cornerRadiusMm: Math.max(8, round2(r * 0.7)),
        sides: 4,
        depthMm: cfg.dishDepthMm,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      ops.push({
        name: `2. Tray Dish Pocket (Bowl / Ballnose · ${cfg.dishDepthMm} mm)`,
        strategy: "Pocket2D",
        toolNumber: 9, // 1/4" Ballnose / Bowl bit
        maxCutDepthMm: Math.min(cfg.boardThickMm - 5, cfg.dishDepthMm),
        rampEnabled: true,
        selectedSketchIds: [dId],
      });
    }

    if (cfg.includeFingerHandles) {
      const handleLen = Math.min(110, D * 0.44);
      const handleW = 14;
      const edgeClearance = 6;
      const h1 = `wiz-hdl-l-${stamp}-${seq++}`;
      const h2 = `wiz-hdl-r-${stamp}-${seq++}`;
      for (const [id, name, hx] of [
        [h1, "Left Finger Handle", -W * 0.5 + handleW * 0.5 + edgeClearance],
        [h2, "Right Finger Handle", W * 0.5 - handleW * 0.5 - edgeClearance],
      ] as const) {
        shapes.push({
          id,
          name,
          kind: "rect",
          visible: true,
          xMm: round2(hx),
          yMm: 0,
          widthMm: handleW,
          heightMm: round2(handleLen),
          rotationDeg: 0,
          cornerRadiusMm: handleW * 0.48,
          sides: 4,
          depthMm: 9.0,
          role: "carve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
      }
      ops.push({
        name: "3. Recessed Finger Handles (Back Side · 9 mm)",
        strategy: "Pocket2D",
        toolNumber: 9,
        maxCutDepthMm: 9.0,
        rampEnabled: true,
        selectedSketchIds: [h1, h2],
      });
    }

    ops.push({
      name: "4. Outer Board Cutout (with Tabs)",
      strategy: "Contour2D",
      toolNumber: 1, // 1/4" upcut flat
      maxCutDepthMm: round2(cfg.boardThickMm + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 3.0,
      rampEnabled: true,
      selectedSketchIds: [boardId],
    });

    return {
      summary: `${W}×${D}×${cfg.boardThickMm} mm board${cfg.includeJuiceGroove ? " + Juice Groove" : ""}${cfg.includeDishPocket ? " + Dish Tray" : ""}${cfg.includeFingerHandles ? " + Handles" : ""}`,
      notes: [
        "Tip: Disable the Finger Handles op when cutting the top face, flip board, then run Finger Handles solo.",
        "Use a 1/4\" or 1/2\" ballnose / core-box bit for an authentic rounded juice groove.",
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: `Cutting Board (${W}×${D} mm)`,
        jobPatch: { widthMm: W + 20, depthMm: D + 20, thicknessMm: cfg.boardThickMm, material: "Hardwood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "keyhole") {
    const shapes: VectorShape[] = [];
    const slotIds: string[] = [];
    const xs = cfg.keyholeCount === 2 ? [-cfg.keyholeSpacingMm * 0.5, cfg.keyholeSpacingMm * 0.5] : [0];
    const len = Math.max(8, cfg.keyholeSlotLengthMm);

    xs.forEach((sx, idx) => {
      const startX = round2(sx);
      const startY = round2(cfg.keyholeYOffsetMm - (cfg.keyholeOrientation === "up" ? len * 0.5 : 0));
      const endX = round2(cfg.keyholeOrientation === "right" ? startX + len : startX);
      const endY = round2(cfg.keyholeOrientation === "up" ? startY + len : startY);
      const id = `wiz-kh-${stamp}-${seq++}`;
      shapes.push({
        id,
        name: `Keyhole Slot ${idx + 1}`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: Math.max(10, Math.abs(endX - startX)),
        heightMm: Math.max(10, Math.abs(endY - startY)),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 2,
        points: [[startX, startY], [endX, endY]],
        depthMm: cfg.keyholeDepthMm,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      slotIds.push(id);
    });

    return {
      summary: `${cfg.keyholeCount}× Safe-Retract Keyhole Slot(s) · ${len} mm long · ${cfg.keyholeDepthMm} mm deep`,
      notes: [
        "GUARANTEED SAFE MOTION: Plunges full depth at entry circle → feeds along slot → feeds BACK to entry circle at full depth → retracts straight up.",
        "Never retracts inside the T-slot undercut, protecting your workpiece and keyhole bit!",
      ],
      shapes,
      boundsW: Math.max(jobW, cfg.keyholeSpacingMm + 80),
      boundsD: Math.max(jobD, Math.abs(cfg.keyholeYOffsetMm) * 2 + len + 60),
      payload: {
        title: `Keyhole Hanging Slots (${cfg.keyholeCount}×)`,
        shapes,
        operations: [
          {
            name: `1. Keyhole Slots (Safe Entry-Retract · ${cfg.keyholeDepthMm} mm)`,
            strategy: "Keyhole",
            toolNumber: 21, // 3/8" Keyhole / T-Slot bit
            maxCutDepthMm: cfg.keyholeDepthMm,
            selectedSketchIds: slotIds,
          },
        ],
        replaceExisting: false,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "flutedPanel") {
    const W = Math.max(80, cfg.panelWidthMm);
    const D = Math.max(80, cfg.panelDepthMm);
    const m = Math.max(4, Math.min(Math.min(W, D) * 0.25, cfg.fluteMarginMm));
    const pitch = Math.max(4, cfg.fluteSpacingMm);
    const shapes: VectorShape[] = [];
    const fluteIds: string[] = [];

    const x0 = -W * 0.5 + m;
    const x1 = W * 0.5 - m;
    const y0 = -D * 0.5 + m;
    const y1 = D * 0.5 - m;
    const count = Math.max(2, Math.floor((x1 - x0) / pitch) + 1);

    for (let i = 0; i < count; i++) {
      const x = round2(x0 + ((x1 - x0) * i) / Math.max(1, count - 1));
      const pts: [number, number][] = [];
      if (cfg.panelPattern === "fluted") {
        pts.push([x, round2(y0)], [x, round2(y1)]);
      } else if (cfg.panelPattern === "wave") {
        const steps = 24;
        const phase = i * 0.55;
        const amp = Math.min(pitch * 0.42, 8);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const y = y0 + (y1 - y0) * t;
          const wx = Math.max(-W * 0.5 + 4, Math.min(W * 0.5 - 4, x + Math.sin(t * Math.PI * 4 + phase) * amp));
          pts.push([round2(wx), round2(y)]);
        }
      } else if (cfg.panelPattern === "scallop") {
        // Staggered short hand-carved gouge strokes
        const segLen = Math.max(18, (y1 - y0) / 5);
        const offset = (i % 2) * segLen * 0.5;
        for (let y = y0 + offset; y + segLen * 0.6 <= y1; y += segLen * 1.15) {
          const id = `wiz-fl-${stamp}-${seq++}`;
          shapes.push({
            id,
            name: `Scallop ${seq}`,
            kind: "polyline",
            visible: true,
            xMm: 0,
            yMm: 0,
            widthMm: 4,
            heightMm: round2(segLen),
            rotationDeg: 0,
            cornerRadiusMm: 0,
            sides: 2,
            points: [[x, round2(y)], [x, round2(Math.min(y1, y + segLen))]],
            depthMm: cfg.fluteDepthMm,
            role: "carve",
            sketchPlane: "XY",
            sketchZMm: 0,
          });
          fluteIds.push(id);
        }
        continue;
      } else {
        // Basketweave alternating vertical & horizontal short bands
        const cell = Math.max(22, pitch * 2.2);
        const row = i;
        if (row * cell < y1 - y0) {
          const cy = y0 + (row + 0.5) * cell;
          const id = `wiz-bw-${stamp}-${seq++}`;
          shapes.push({
            id,
            name: `Weave H-${row}`,
            kind: "polyline",
            visible: true,
            xMm: 0,
            yMm: 0,
            widthMm: round2(x1 - x0),
            heightMm: 4,
            rotationDeg: 0,
            cornerRadiusMm: 0,
            sides: 2,
            points: [[round2(x0), round2(cy)], [round2(x1), round2(cy)]],
            depthMm: cfg.fluteDepthMm * 0.75,
            role: "carve",
            sketchPlane: "XY",
            sketchZMm: 0,
          });
          fluteIds.push(id);
        }
        pts.push([x, round2(y0)], [x, round2(y1)]);
      }

      if (pts.length >= 2) {
        const id = `wiz-fl-${stamp}-${seq++}`;
        shapes.push({
          id,
          name: `Flute ${i + 1}`,
          kind: "polyline",
          visible: true,
          xMm: 0,
          yMm: 0,
          widthMm: 4,
          heightMm: round2(y1 - y0),
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 2,
          points: pts,
          depthMm: cfg.fluteDepthMm,
          role: "carve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        fluteIds.push(id);
      }
    }

    return {
      summary: `${fluteIds.length} ${cfg.panelPattern} strokes across ${W}×${D} mm · ${cfg.fluteDepthMm} mm depth · ${cfg.fluteRampPct}% smooth end-ramps`,
      notes: [
        "Fluted toolpath automatically ramps smoothly in and out at both ends of every flute with a 1/4\" Ballnose bit.",
        "Ideal for modern fluted cabinet doors, headboard slats, and decorative accent panels.",
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: `Fluted Panel (${cfg.panelPattern} · ${W}×${D} mm)`,
        jobPatch: { widthMm: W, depthMm: D, material: "Hardwood" },
        shapes,
        operations: [
          {
            name: `1. ${cfg.panelPattern.toUpperCase()} Texture (Ballnose · ${cfg.fluteDepthMm} mm)`,
            strategy: "Fluted",
            toolNumber: 9, // 1/4" Ballnose
            maxCutDepthMm: cfg.fluteDepthMm,
            fluteDepthMm: cfg.fluteDepthMm,
            fluteRampPct: cfg.fluteRampPct,
            selectedSketchIds: fluteIds,
          },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "joinery") {
    const shapes: VectorShape[] = [];
    const ops: WoodworkingOperationSpec[] = [];
    const cnt = Math.max(1, Math.min(6, cfg.jointCount));
    const pitch = Math.max(cfg.jointLengthMm + 14, cfg.jointPitchMm);

    if (cfg.joineryKind === "mortiseTenon") {
      const mortiseIds: string[] = [];
      const tenonIds: string[] = [];
      for (let i = 0; i < cnt; i++) {
        const cx = round2((i - (cnt - 1) * 0.5) * pitch);
        const mId = `wiz-mort-${stamp}-${seq++}`;
        const tId = `wiz-ten-${stamp}-${seq++}`;
        // Rounded-end mortise (Domino / loose-tenon friendly, no square corner chiseling!)
        shapes.push({
          id: mId,
          name: `Mortise ${i + 1}`,
          kind: "rect",
          visible: true,
          xMm: cx,
          yMm: 28,
          widthMm: cfg.jointLengthMm,
          heightMm: round2(cfg.jointWidthMm + cfg.jointClearanceMm),
          rotationDeg: 0,
          cornerRadiusMm: round2((cfg.jointWidthMm + cfg.jointClearanceMm) * 0.48),
          sides: 4,
          depthMm: cfg.jointDepthMm,
          role: "carve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        mortiseIds.push(mId);

        shapes.push({
          id: tId,
          name: `Matching Loose Tenon ${i + 1}`,
          kind: "rect",
          visible: true,
          xMm: cx,
          yMm: -28,
          widthMm: round2(cfg.jointLengthMm - cfg.jointClearanceMm),
          heightMm: round2(cfg.jointWidthMm - cfg.jointClearanceMm),
          rotationDeg: 0,
          cornerRadiusMm: round2((cfg.jointWidthMm - cfg.jointClearanceMm) * 0.48),
          sides: 4,
          depthMm: Math.min(jobThick, cfg.jointDepthMm),
          role: "cutout",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        tenonIds.push(tId);
      }
      ops.push(
        {
          name: `1. Mortise Pockets (${cnt}× · ${cfg.jointDepthMm} mm deep)`,
          strategy: "Pocket2D",
          toolNumber: 1,
          maxCutDepthMm: cfg.jointDepthMm,
          rampEnabled: true,
          selectedSketchIds: mortiseIds,
        },
        {
          name: `2. Matching Loose Tenons (${cnt}× · Tabs)`,
          strategy: "Contour2D",
          toolNumber: 1,
          maxCutDepthMm: Math.min(jobThick + 0.3, cfg.jointDepthMm + 0.3),
          tabsEnabled: true,
          tabCount: 2,
          tabHeightMm: 2.0,
          selectedSketchIds: tenonIds,
        }
      );
      return {
        summary: `${cnt}× Rounded-End Mortise & Loose-Tenon Pair (${cfg.jointLengthMm}×${cfg.jointWidthMm} mm · +${cfg.jointClearanceMm} mm fit)`,
        notes: [
          "Rounded ends match cylindrical CNC endmills with zero hand-chiseling required.",
          "Cut mortises in workpiece, then cut matching floating/loose tenons from hardwood stock.",
        ],
        shapes,
        boundsW: Math.max(180, cnt * pitch + 40),
        boundsD: 140,
        payload: {
          title: `Mortise & Tenon Joinery (${cnt}×)`,
          shapes,
          operations: ops,
          replaceExisting: true,
          targetStep: "toolpaths",
        },
      };
    }

    // Sliding Dovetail Slots (safe air lead-in & lead-out!)
    const dtIds: string[] = [];
    const leadIn = 18;
    for (let i = 0; i < cnt; i++) {
      const cx = round2((i - (cnt - 1) * 0.5) * pitch);
      const id = `wiz-dt-${stamp}-${seq++}`;
      const halfSpan = cfg.jointLengthMm * 0.5 + leadIn;
      shapes.push({
        id,
        name: `Sliding Dovetail ${i + 1}`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: cfg.jointWidthMm,
        heightMm: round2(halfSpan * 2),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 2,
        points: [[cx, round2(-halfSpan)], [cx, round2(halfSpan)]],
        depthMm: cfg.jointDepthMm,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      dtIds.push(id);
    }
    ops.push(
      {
        name: `1. Dovetail Relief Slot (Flat Endmill Pre-Clear · ${cfg.jointDepthMm} mm)`,
        strategy: "Contour2D",
        toolNumber: 1,
        maxCutDepthMm: cfg.jointDepthMm,
        selectedSketchIds: dtIds,
      },
      {
        name: `2. Sliding Dovetail Pass (Safe Lead-In/Out · ${cfg.jointDepthMm} mm)`,
        strategy: "Keyhole",
        toolNumber: 21,
        maxCutDepthMm: cfg.jointDepthMm,
        selectedSketchIds: dtIds,
      }
    );
    return {
      summary: `${cnt}× Sliding Dovetail Channels (${cfg.jointLengthMm} mm + ${leadIn} mm air lead-in/out)`,
      notes: [
        "Op 1 clears center waste with a 1/4\" straight endmill to reduce load on the dovetail bit.",
        "Op 2 enters & exits in air 18 mm past the board edge using safe single-depth return motion.",
      ],
      shapes,
      boundsW: Math.max(180, cnt * pitch + 50),
      boundsD: cfg.jointLengthMm + leadIn * 2 + 30,
      payload: {
        title: `Sliding Dovetails (${cnt}×)`,
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 6. Two-Sided Flip & Dowel-Pin Alignment Helper
  const W = Math.max(100, jobW);
  const D = Math.max(100, jobD);
  const margin = Math.max(8, cfg.dowelMarginMm);
  const shapes: VectorShape[] = [];
  const dowelIds: string[] = [];

  // Symmetrical pins along the flip axis centerline!
  const span = (cfg.flipAxis === "X" ? W : D) - margin * 2;
  for (let i = 0; i < cfg.dowelCount; i++) {
    const t = i / Math.max(1, cfg.dowelCount - 1);
    const pos = round2(-span * 0.5 + t * span);
    // Optional foolproof asymmetric pin shift on the middle pin so board can't be flipped 180° wrong
    const asymShift = cfg.asymmetricFoolproofPin && i === 1 && cfg.dowelCount >= 3 ? 14 : 0;
    const hx = cfg.flipAxis === "X" ? round2(pos + asymShift) : 0;
    const hy = cfg.flipAxis === "Y" ? round2(pos + asymShift) : 0;
    const id = `wiz-dowel-${stamp}-${seq++}`;
    shapes.push({
      id,
      name: `Alignment Dowel ${i + 1} (Ø${cfg.dowelDiamMm}mm)`,
      kind: "circle",
      visible: true,
      xMm: hx,
      yMm: hy,
      widthMm: cfg.dowelDiamMm,
      heightMm: cfg.dowelDiamMm,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 24,
      depthMm: cfg.dowelDepthMm,
      role: "carve",
      sketchPlane: "XY",
      sketchZMm: 0,
    });
    dowelIds.push(id);
  }

  // Reference flip-axis construction line
  shapes.push({
    id: `wiz-flip-axis-${stamp}-${seq++}`,
    name: `Flip Centerline (${cfg.flipAxis}-Axis)`,
    kind: "polyline",
    visible: true,
    construction: true,
    xMm: 0,
    yMm: 0,
    widthMm: W,
    heightMm: D,
    rotationDeg: 0,
    cornerRadiusMm: 0,
    sides: 2,
    points: cfg.flipAxis === "X" ? [[-W * 0.5, 0], [W * 0.5, 0]] : [[0, -D * 0.5], [0, D * 0.5]],
    depthMm: 1,
    role: "carve",
    sketchPlane: "XY",
    sketchZMm: 0,
  });

  return {
    summary: `${cfg.dowelCount}× Alignment Dowels (Ø${cfg.dowelDiamMm} mm × ${cfg.dowelDepthMm} mm) along ${cfg.flipAxis}-Flip Axis${cfg.asymmetricFoolproofPin ? " · Foolproof Offset" : ""}`,
    notes: [
      `Step 1: Run "Board Dowel Holes" on Top Side, then flip workpiece over the ${cfg.flipAxis}-axis.`,
      "Step 2: Run \"Spoilboard Dowel Holes\" directly into your spoilboard, insert dowel pins, and drop the flipped board onto the pins!",
    ],
    shapes,
    boundsW: W,
    boundsD: D,
    payload: {
      title: `Two-Sided Dowel Alignment (${cfg.flipAxis}-Axis)`,
      shapes,
      operations: [
        {
          name: `1. Board Alignment Dowels (Ø${cfg.dowelDiamMm} mm · ${cfg.dowelDepthMm} mm)`,
          strategy: "Drilling",
          toolNumber: cfg.dowelDiamMm <= 3.5 ? 4 : 5, // 6mm flat/drill
          maxCutDepthMm: cfg.dowelDepthMm,
          selectedSketchIds: dowelIds,
        },
        {
          name: `2. Spoilboard Dowel Sockets (Ø${cfg.dowelDiamMm} mm · ${cfg.dowelDepthMm} mm)`,
          strategy: "Drilling",
          toolNumber: cfg.dowelDiamMm <= 3.5 ? 4 : 5,
          maxCutDepthMm: cfg.dowelDepthMm,
          selectedSketchIds: dowelIds,
        },
      ],
      replaceExisting: false,
      targetStep: "toolpaths",
    },
  };
}
