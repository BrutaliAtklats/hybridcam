import { VectorShape } from "../vectorSketch";
import { WoodworkingOperationSpec, WoodworkingSendPayload } from "./woodworkingTypes";

export type WizardKind =
  | "spoilboard"
  | "cuttingBoard"
  | "valetTray"
  | "endGrainBoard"
  | "bitOrganizer"
  | "pictureFrame"
  | "cncDovetail"
  | "signPlaque"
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
  // 7. EDC & Valet Catch-All Tray
  valetWidthMm: number;
  valetDepthMm: number;
  valetThickMm: number;
  valetPocketDepthMm: number;
  valetIncludeMagSafe: boolean;
  // 8. End-Grain Cutting Board Glue-Up Planner
  egWidthMm: number;
  egDepthMm: number;
  egThickMm: number;
  egStripWidthMm: number;
  egPattern: "checkerboard" | "brick" | "chevron" | "chaos";
  egPrimaryWood: "walnut" | "cherry" | "padauk";
  egSecondaryWood: "maple" | "oak";
  egIncludeJuiceGroove: boolean;
  // 9. Router-Bit & Shop Tool Organizer Tray
  bitOrgShankMode: "mixed" | "quarter" | "half";
  bitOrgCols: number;
  bitOrgRows: number;
  bitOrgIncludeWrenchPocket: boolean;
  // 10. Mitered Picture Frame & Spline / Half-Lap
  frameArtWidthMm: number;
  frameArtHeightMm: number;
  frameRailWidthMm: number;
  frameThickMm: number;
  frameRabbetDepthMm: number;
  frameCornerStyle: "onePiece" | "halfLap" | "miterSpline";
  // 11. CNC Half-Blind & Through Dovetails (Vertical Overhang Fixture)
  dtBoardWidthMm: number;
  dtBoardThickMm: number;
  dtStyle: "through" | "halfBlind";
  dtBitAngleDeg: 7 | 8 | 14;
  dtTailCount: number;
  dtFitMm: number;
  // 12. 3D Relief Sign Plaque & Raised-Letter Sign Builder
  signShape: "oval" | "arch" | "shield" | "tavern" | "rect";
  signWidthMm: number;
  signHeightMm: number;
  signHeadline: string;
  signSubtitle: string;
  signIncludeKeyhole: boolean;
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
  valetWidthMm: 260,
  valetDepthMm: 180,
  valetThickMm: 22,
  valetPocketDepthMm: 12,
  valetIncludeMagSafe: true,
  egWidthMm: 380,
  egDepthMm: 260,
  egThickMm: 38,
  egStripWidthMm: 38,
  egPattern: "brick",
  egPrimaryWood: "walnut",
  egSecondaryWood: "maple",
  egIncludeJuiceGroove: true,
  bitOrgShankMode: "mixed",
  bitOrgCols: 8,
  bitOrgRows: 3,
  bitOrgIncludeWrenchPocket: true,
  frameArtWidthMm: 210,
  frameArtHeightMm: 297,
  frameRailWidthMm: 36,
  frameThickMm: 20,
  frameRabbetDepthMm: 9,
  frameCornerStyle: "onePiece",
  dtBoardWidthMm: 160,
  dtBoardThickMm: 18,
  dtStyle: "through",
  dtBitAngleDeg: 14,
  dtTailCount: 4,
  dtFitMm: 0.1,
  signShape: "arch",
  signWidthMm: 340,
  signHeightMm: 200,
  signHeadline: "WORKSHOP",
  signSubtitle: "EST. 2026",
  signIncludeKeyhole: true,
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export interface EndGrainTileVisual {
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  fillHex: string;
}

export interface WizardPreviewResult {
  summary: string;
  notes: string[];
  shapes: VectorShape[];
  boundsW: number;
  boundsD: number;
  endGrainTiles?: EndGrainTileVisual[];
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

  if (cfg.kind === "valetTray") {
    const W = Math.max(160, cfg.valetWidthMm);
    const D = Math.max(120, cfg.valetDepthMm);
    const T = Math.max(16, cfg.valetThickMm);
    const pocketD = Math.min(T - 5, Math.max(5, cfg.valetPocketDepthMm));
    const wall = 12;
    const divider = 10;
    const innerW = W - wall * 2;
    const innerD = D - wall * 2;
    const phoneW = round2(innerW * 0.42);
    const rightW = round2(innerW - phoneW - divider);
    const phoneCx = round2(-W * 0.5 + wall + phoneW * 0.5);
    const rightCx = round2(W * 0.5 - wall - rightW * 0.5);
    const topRightH = round2(innerD * 0.54);
    const botRightH = round2(innerD - topRightH - divider);
    const topRightCy = round2(D * 0.5 - wall - topRightH * 0.5);
    const botRightCy = round2(-D * 0.5 + wall + botRightH * 0.5);

    const shapes: VectorShape[] = [];
    const outerId = `wiz-val-out-${stamp}-${seq++}`;
    const phoneId = `wiz-val-ph-${stamp}-${seq++}`;
    const watchId = `wiz-val-wt-${stamp}-${seq++}`;
    const coinId = `wiz-val-cn-${stamp}-${seq++}`;
    const magIds: string[] = [];

    shapes.push(
      { id: outerId, name: "Valet Tray Outer Profile", kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: W, heightMm: D, rotationDeg: 0, cornerRadiusMm: 14, sides: 4, depthMm: T, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      { id: phoneId, name: "Phone Compartment Bay", kind: "rect", visible: true, xMm: phoneCx, yMm: 0, widthMm: phoneW, heightMm: round2(innerD), rotationDeg: 0, cornerRadiusMm: 10, sides: 4, depthMm: pocketD, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
      { id: watchId, name: "Watch / Wallet Bay", kind: "rect", visible: true, xMm: rightCx, yMm: topRightCy, widthMm: rightW, heightMm: topRightH, rotationDeg: 0, cornerRadiusMm: 10, sides: 4, depthMm: pocketD, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
      { id: coinId, name: "Keys / Coins Scoop Bay", kind: "rect", visible: true, xMm: rightCx, yMm: botRightCy, widthMm: rightW, heightMm: botRightH, rotationDeg: 0, cornerRadiusMm: 10, sides: 4, depthMm: pocketD, role: "carve", sketchPlane: "XY", sketchZMm: 0 }
    );

    if (cfg.valetIncludeMagSafe && phoneW >= 68) {
      const magId = `wiz-val-mag-${stamp}-${seq++}`;
      const cordId = `wiz-val-crd-${stamp}-${seq++}`;
      const cordLen = round2(D * 0.5 - 28);
      shapes.push(
        { id: magId, name: "MagSafe Charger Recess (Ø56.4mm)", kind: "circle", visible: true, xMm: phoneCx, yMm: 0, widthMm: 56.4, heightMm: 56.4, rotationDeg: 0, cornerRadiusMm: 0, sides: 36, depthMm: Math.min(T - 3, pocketD + 5.5), role: "carve", sketchPlane: "XY", sketchZMm: 0 },
        { id: cordId, name: "USB-C Cord Channel", kind: "rect", visible: true, xMm: phoneCx, yMm: round2(28 + cordLen * 0.5 - 2), widthMm: 8, heightMm: Math.max(12, cordLen), rotationDeg: 0, cornerRadiusMm: 3, sides: 4, depthMm: Math.min(T - 3, pocketD + 5.5), role: "carve", sketchPlane: "XY", sketchZMm: 0 }
      );
      magIds.push(magId, cordId);
    }

    const ops: WoodworkingOperationSpec[] = [
      {
        name: `1. Carve 3× Valet Bays (Bowl / Ballnose · ${pocketD} mm)`,
        strategy: "Pocket2D",
        toolNumber: 9,
        maxCutDepthMm: pocketD,
        rampEnabled: true,
        selectedSketchIds: [phoneId, watchId, coinId],
      },
    ];
    if (magIds.length > 0) {
      ops.push({
        name: `2. MagSafe Puck Ø56.4mm + Cord Channel (${Math.min(T - 3, pocketD + 5.5)} mm)`,
        strategy: "Pocket2D",
        toolNumber: 4,
        startDepthMm: pocketD,
        maxCutDepthMm: Math.min(5.5, T - 3 - pocketD),
        rampEnabled: true,
        selectedSketchIds: magIds,
      });
    }
    ops.push({
      name: `3. Outer Valet Tray Cutout (${T} mm + Tabs)`,
      strategy: "Contour2D",
      toolNumber: 1,
      maxCutDepthMm: round2(T + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 2.5,
      rampEnabled: true,
      selectedSketchIds: [outerId],
    });

    return {
      summary: `${W}×${D}×${T} mm EDC Valet Tray · 3 Bays${cfg.valetIncludeMagSafe ? " + MagSafe Ø56.4mm Puck Recess" : ""}`,
      notes: [
        "Use a 1/2\" bowl & tray bit (or 1/4\" ballnose) for smooth, finger-friendly scooped compartment walls.",
        cfg.valetIncludeMagSafe
          ? "MagSafe recess (Ø56.4 mm, 5.5 mm deeper than phone bay) press-fits an Apple MagSafe puck with top cord exit."
          : "Enable MagSafe Recess to embed a flush wireless charger right inside the phone bay.",
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: `EDC Valet Tray (${W}×${D} mm)`,
        jobPatch: { widthMm: W + 24, depthMm: D + 24, thicknessMm: T, material: "Hardwood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "endGrainBoard") {
    const W = Math.max(200, cfg.egWidthMm);
    const D = Math.max(160, cfg.egDepthMm);
    const T = Math.max(24, cfg.egThickMm);
    const stripW = Math.max(18, Math.min(70, cfg.egStripWidthMm));

    const woodHex: Record<string, string> = {
      walnut: "#4e301c",
      cherry: "#984a2a",
      padauk: "#b13c1d",
      maple: "#e4c590",
      oak: "#c39b66",
    };
    const c1 = woodHex[cfg.egPrimaryWood] ?? "#4e301c";
    const c2 = woodHex[cfg.egSecondaryWood] ?? "#e4c590";
    const c3 = "#7d4524";

    const cols = Math.max(4, Math.round(W / stripW));
    const rows = Math.max(3, Math.round(D / stripW));
    const tileW = W / cols;
    const tileH = D / rows;
    const endGrainTiles: EndGrainTileVisual[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let fill = c1;
        if (cfg.egPattern === "checkerboard") {
          fill = (r + c) % 2 === 0 ? c1 : c2;
        } else if (cfg.egPattern === "brick") {
          // Running bond brick with thin maple mortar lines
          const offset = r % 2 === 1 ? 0.5 : 0;
          fill = (Math.floor(c + offset) + r) % 3 === 0 ? c2 : c1;
        } else if (cfg.egPattern === "chevron") {
          const diag = (c + (r % 2 === 0 ? r : -r) + 20) % 4;
          fill = diag < 2 ? c1 : diag === 2 ? c2 : c3;
        } else {
          // Deterministic Chaos end-grain shuffle
          const hash = Math.abs(Math.sin((r + 1) * 12.9898 + (c + 1) * 78.233) * 43758.5453) % 1;
          fill = hash < 0.45 ? c1 : hash < 0.8 ? c2 : c3;
        }
        endGrainTiles.push({
          xMm: round2(-W * 0.5 + c * tileW),
          yMm: round2(-D * 0.5 + r * tileH),
          wMm: round2(tileW + 0.3),
          hMm: round2(tileH + 0.3),
          fillHex: fill,
        });
      }
    }

    const shapes: VectorShape[] = [];
    const boardId = `wiz-eg-out-${stamp}-${seq++}`;
    shapes.push({
      id: boardId,
      name: "End-Grain Board Outer Profile",
      kind: "rect",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: W,
      heightMm: D,
      rotationDeg: 0,
      cornerRadiusMm: 14,
      sides: 4,
      depthMm: T,
      role: "cutout",
      sketchPlane: "XY",
      sketchZMm: 0,
    });

    const ops: WoodworkingOperationSpec[] = [
      {
        name: "1. CNC End-Grain Flattening Pass (1\" Flycutter · 0.5 mm)",
        strategy: "Surfacing",
        toolNumber: 19,
        maxCutDepthMm: 0.5,
        surfacingPattern: "rasterX",
        selectedSketchIds: [boardId],
      },
    ];

    if (cfg.egIncludeJuiceGroove) {
      const jId = `wiz-eg-jg-${stamp}-${seq++}`;
      shapes.push({
        id: jId,
        name: "Juice Groove",
        kind: "rect",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: round2(W - 40),
        heightMm: round2(D - 40),
        rotationDeg: 0,
        cornerRadiusMm: 8,
        sides: 4,
        depthMm: 4.5,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      ops.push({
        name: "2. Rounded Juice Groove (Ballnose · 4.5 mm)",
        strategy: "Contour2D",
        toolNumber: 9,
        maxCutDepthMm: 4.5,
        rampEnabled: true,
        selectedSketchIds: [jId],
      });
    }

    ops.push({
      name: `3. Outer Perimeter Trim (${T} mm + Tabs)`,
      strategy: "Contour2D",
      toolNumber: 1,
      maxCutDepthMm: round2(T + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 3.0,
      rampEnabled: true,
      selectedSketchIds: [boardId],
    });

    const phase1Len = round2(rows * (T + 4) + 35);
    return {
      summary: `${W}×${D}×${T} mm End-Grain Board (${cfg.egPattern}) · ${cols} strips × ${rows} crosscuts`,
      notes: [
        `Phase 1 Glue-Up: Rip ${cols} hardwood strips @ ${round2(tileW)} mm wide × ${phase1Len} mm long (${cfg.egPrimaryWood} + ${cfg.egSecondaryWood}) and glue edge-to-edge.`,
        `Phase 2 End-Grain Flip: Crosscut glued panel into ${rows} slices @ ${round2(T + 2)} mm thick (allow 2 mm for CNC flattening), rotate end-grain UP, alternate/flip rows for ${cfg.egPattern}, and clamp flat!`,
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      endGrainTiles,
      payload: {
        title: `End-Grain Board (${cfg.egPattern} · ${W}×${D} mm)`,
        jobPatch: { widthMm: W + 20, depthMm: D + 20, thicknessMm: T, material: "Hardwood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "bitOrganizer") {
    const cols = Math.max(3, Math.min(14, Math.round(cfg.bitOrgCols)));
    const rows = Math.max(1, Math.min(6, Math.round(cfg.bitOrgRows)));
    const pitchX = cfg.bitOrgShankMode === "quarter" ? 28 : 34;
    const pitchY = cfg.bitOrgShankMode === "quarter" ? 28 : 34;
    const margin = 22;
    const wrenchBayW = cfg.bitOrgIncludeWrenchPocket ? 64 : 0;
    const holesSpanW = (cols - 1) * pitchX;
    const W = round2(holesSpanW + margin * 2 + wrenchBayW + (wrenchBayW > 0 ? 14 : 0));
    const D = round2((rows - 1) * pitchY + margin * 2 + 12);

    const shapes: VectorShape[] = [];
    const quarterIds: string[] = [];
    const halfIds: string[] = [];
    const wrenchIds: string[] = [];
    const outId = `wiz-bo-out-${stamp}-${seq++}`;

    shapes.push({
      id: outId,
      name: "Router-Bit Organizer Tray",
      kind: "rect",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: W,
      heightMm: D,
      rotationDeg: 0,
      cornerRadiusMm: 10,
      sides: 4,
      depthMm: 22,
      role: "cutout",
      sketchPlane: "XY",
      sketchZMm: 0,
    });

    const startX = -W * 0.5 + margin;
    for (let r = 0; r < rows; r++) {
      const isHalf =
        cfg.bitOrgShankMode === "half" ||
        (cfg.bitOrgShankMode === "mixed" && r >= Math.ceil(rows * 0.5));
      const holeD = isHalf ? 13.2 : 6.8;
      const cy = round2(-D * 0.5 + margin + 6 + r * pitchY);
      for (let c = 0; c < cols; c++) {
        const cx = round2(startX + c * pitchX);
        const hid = `wiz-bo-h-${stamp}-${seq++}`;
        shapes.push({
          id: hid,
          name: `${isHalf ? '1/2"' : '1/4"'} Bit Socket R${r + 1}C${c + 1}`,
          kind: "circle",
          visible: true,
          xMm: cx,
          yMm: cy,
          widthMm: holeD,
          heightMm: holeD,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 24,
          depthMm: 16,
          role: "carve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        if (isHalf) halfIds.push(hid);
        else quarterIds.push(hid);
      }
    }

    if (cfg.bitOrgIncludeWrenchPocket) {
      const wId = `wiz-bo-wr-${stamp}-${seq++}`;
      shapes.push({
        id: wId,
        name: "Collet Wrench & Bearings Pocket",
        kind: "rect",
        visible: true,
        xMm: round2(W * 0.5 - margin * 0.65 - wrenchBayW * 0.5),
        yMm: 0,
        widthMm: wrenchBayW - 10,
        heightMm: round2(D - margin * 1.4),
        rotationDeg: 0,
        cornerRadiusMm: 8,
        sides: 4,
        depthMm: 12,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      wrenchIds.push(wId);
    }

    const ops: WoodworkingOperationSpec[] = [];
    if (quarterIds.length > 0) {
      ops.push({
        name: `1. Bore ${quarterIds.length}× 1/4" Shank Sockets (Ø6.8 mm × 16 mm)`,
        strategy: "Pocket2D",
        toolNumber: 4, // 1/8" upcut
        maxCutDepthMm: 16,
        rampEnabled: true,
        selectedSketchIds: quarterIds,
      });
    }
    if (halfIds.length > 0) {
      ops.push({
        name: `2. Bore ${halfIds.length}× 1/2" Shank Sockets (Ø13.2 mm × 16 mm)`,
        strategy: "Pocket2D",
        toolNumber: 1, // 1/4" upcut
        maxCutDepthMm: 16,
        rampEnabled: true,
        selectedSketchIds: halfIds,
      });
    }
    if (wrenchIds.length > 0) {
      ops.push({
        name: "3. Collet Wrench & Bearings Pocket (12 mm)",
        strategy: "Pocket2D",
        toolNumber: 1,
        maxCutDepthMm: 12,
        rampEnabled: true,
        selectedSketchIds: wrenchIds,
      });
    }
    ops.push({
      name: "4. Cut Organizer Tray Outline (22 mm + Tabs)",
      strategy: "Contour2D",
      toolNumber: 1,
      maxCutDepthMm: 22.3,
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 2.5,
      rampEnabled: true,
      selectedSketchIds: [outId],
    });

    return {
      summary: `${W}×${D} mm Router-Bit Tray · ${quarterIds.length}× 1/4" + ${halfIds.length}× 1/2" sockets${cfg.bitOrgIncludeWrenchPocket ? " + Wrench Bay" : ""}`,
      notes: [
        "1/4\" sockets are bored to Ø6.8 mm (+0.45 mm easy slide fit) and 1/2\" sockets to Ø13.2 mm (+0.5 mm).",
        "Cut from 22–25 mm hardwood or double-laminated 12 mm Baltic Birch for deep shank support.",
      ],
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: `Router-Bit Organizer (${quarterIds.length + halfIds.length} bits)`,
        jobPatch: { widthMm: W + 24, depthMm: D + 24, thicknessMm: 22, material: "Hardwood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "pictureFrame") {
    const artW = Math.max(80, cfg.frameArtWidthMm);
    const artH = Math.max(80, cfg.frameArtHeightMm);
    const railW = Math.max(18, cfg.frameRailWidthMm);
    const T = Math.max(12, cfg.frameThickMm);
    const rabOverlap = 6; // artwork sits on 6 mm rabbet lip around inside opening
    const rabD = Math.min(T - 5, Math.max(4, cfg.frameRabbetDepthMm));
    const openW = round2(artW - rabOverlap * 2);
    const openH = round2(artH - rabOverlap * 2);
    const outerW = round2(openW + railW * 2);
    const outerH = round2(openH + railW * 2);

    const shapes: VectorShape[] = [];
    const outerId = `wiz-pf-out-${stamp}-${seq++}`;
    const openId = `wiz-pf-open-${stamp}-${seq++}`;
    const rabId = `wiz-pf-rab-${stamp}-${seq++}`;
    const khId = `wiz-pf-kh-${stamp}-${seq++}`;
    const cornerIds: string[] = [];

    shapes.push(
      { id: outerId, name: "Frame Outer Profile", kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: outerW, heightMm: outerH, rotationDeg: 0, cornerRadiusMm: 4, sides: 4, depthMm: T, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      { id: rabId, name: `Rear Artwork Rabbet (${artW}×${artH} mm)`, kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: round2(artW + 1), heightMm: round2(artH + 1), rotationDeg: 0, cornerRadiusMm: 3.5, sides: 4, depthMm: rabD, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
      { id: openId, name: "Inner Sight Opening", kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: openW, heightMm: openH, rotationDeg: 0, cornerRadiusMm: 3.5, sides: 4, depthMm: T, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      {
        id: khId,
        name: "Top Keyhole Hanger Slot",
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: 10,
        heightMm: 16,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 2,
        points: [[0, round2(outerH * 0.5 - railW * 0.5 - 6)], [0, round2(outerH * 0.5 - railW * 0.5 + 8)]],
        depthMm: 9.5,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      }
    );

    if (cfg.frameCornerStyle === "halfLap" || cfg.frameCornerStyle === "miterSpline") {
      const cOffX = round2(outerW * 0.5 - railW * 0.5);
      const cOffY = round2(outerH * 0.5 - railW * 0.5);
      const corners: Array<[number, number, string]> = [
        [-cOffX, -cOffY, "BL"],
        [cOffX, -cOffY, "BR"],
        [cOffX, cOffY, "TR"],
        [-cOffX, cOffY, "TL"],
      ];
      corners.forEach(([cx, cy, tag]) => {
        const cid = `wiz-pf-c-${stamp}-${seq++}`;
        if (cfg.frameCornerStyle === "halfLap") {
          shapes.push({
            id: cid,
            name: `Half-Lap Pocket ${tag}`,
            kind: "rect",
            visible: true,
            xMm: cx,
            yMm: cy,
            widthMm: railW,
            heightMm: railW,
            rotationDeg: 0,
            cornerRadiusMm: 2,
            sides: 4,
            depthMm: round2(T * 0.5),
            role: "carve",
            sketchPlane: "XY",
            sketchZMm: 0,
          });
        } else {
          // 45° Corner Spline Slot guide
          const sl = railW * 0.55;
          const sx = Math.sign(cx) * sl * 0.5;
          const sy = Math.sign(cy) * sl * 0.5;
          shapes.push({
            id: cid,
            name: `45° Spline Slot ${tag}`,
            kind: "polyline",
            visible: true,
            xMm: 0,
            yMm: 0,
            widthMm: sl,
            heightMm: sl,
            rotationDeg: 0,
            cornerRadiusMm: 0,
            sides: 2,
            points: [[round2(cx - sx), round2(cy - sy)], [round2(cx + sx), round2(cy + sy)]],
            depthMm: round2(T * 0.6),
            role: "carve",
            sketchPlane: "XY",
            sketchZMm: 0,
          });
        }
        cornerIds.push(cid);
      });
    }

    const ops: WoodworkingOperationSpec[] = [
      { name: `1. Rear Artwork Rabbet (${rabD} mm deep · ${artW}×${artH} mm)`, strategy: "Pocket2D", toolNumber: 1, maxCutDepthMm: rabD, rampEnabled: true, selectedSketchIds: [rabId] },
      { name: "2. Top Keyhole Hanging Slot (Safe Return)", strategy: "Keyhole", toolNumber: 21, maxCutDepthMm: 9.5, selectedSketchIds: [khId] },
    ];
    if (cornerIds.length > 0) {
      ops.push({
        name: cfg.frameCornerStyle === "halfLap" ? "3. Half-Lap Corner Pockets (50% Depth)" : "3. 45° Corner Spline Slots",
        strategy: cfg.frameCornerStyle === "halfLap" ? "Pocket2D" : "Contour2D",
        toolNumber: 4,
        maxCutDepthMm: round2(T * 0.5),
        selectedSketchIds: cornerIds,
      });
    }
    ops.push(
      { name: "4. Cut Inner Sight Opening", strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(T + 0.3), rampEnabled: true, selectedSketchIds: [openId] },
      { name: "5. Cut Outer Frame Profile (Tabs)", strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(T + 0.3), tabsEnabled: true, tabCount: 4, tabHeightMm: 2.5, rampEnabled: true, selectedSketchIds: [outerId] }
    );

    return {
      summary: `${outerW}×${outerH} mm Picture Frame (fits ${artW}×${artH} mm art) · ${rabD} mm rabbet + Keyhole${cfg.frameCornerStyle !== "onePiece" ? ` · ${cfg.frameCornerStyle}` : ""}`,
      notes: [
        `Sight opening is ${openW}×${openH} mm with a 6 mm lip around the ${artW}×${artH} mm rear glass/artwork rabbet.`,
        "Machine face-down so the rear artwork rabbet, keyhole slot, and optional half-lap/spline joints cut in one single setup!",
      ],
      shapes,
      boundsW: outerW,
      boundsD: outerH,
      payload: {
        title: `Picture Frame (${artW}×${artH} mm art)`,
        jobPatch: { widthMm: outerW + 24, depthMm: outerH + 24, thicknessMm: T, material: "Hardwood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "cncDovetail") {
    const W = Math.max(80, cfg.dtBoardWidthMm);
    const T = Math.max(10, cfg.dtBoardThickMm);
    const nTails = Math.max(2, Math.min(10, Math.round(cfg.dtTailCount)));
    const pitch = W / nTails;
    const cutDepth = cfg.dtStyle === "halfBlind" ? round2(T * 0.72) : round2(T + 0.4);
    const bitHalfW = round2(6.35 + cutDepth * Math.tan((cfg.dtBitAngleDeg * Math.PI) / 180));
    const shapes: VectorShape[] = [];
    const tailStrokeIds: string[] = [];
    const pinPocketIds: string[] = [];

    // Upper visual band = Tails Board (vertical overhang fixture, safe air lead-in & lead-out!)
    const tailBandY = 34;
    const pinBandY = -34;
    const leadIn = 14;
    for (let i = 0; i < nTails; i++) {
      const cx = round2(-W * 0.5 + (i + 0.5) * pitch);
      const tId = `wiz-dt-tail-${stamp}-${seq++}`;
      shapes.push({
        id: tId,
        name: `Tail Cut ${i + 1} (${cfg.dtBitAngleDeg}° Dovetail Bit)`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: bitHalfW,
        heightMm: round2(T + leadIn * 2),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 2,
        points: [[cx, round2(tailBandY - T * 0.5 - leadIn)], [cx, round2(tailBandY + T * 0.5 + leadIn)]],
        depthMm: cutDepth,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      tailStrokeIds.push(tId);
    }

    // Lower visual band = Pins Board (mating tapered pins between tails)
    const pinW = round2(Math.max(8, pitch * 0.46 + cfg.dtFitMm));
    for (let i = 0; i <= nTails; i++) {
      const px = round2(-W * 0.5 + i * pitch);
      const pw = i === 0 || i === nTails ? round2(pinW * 0.55) : pinW;
      const cx = i === 0 ? round2(px + pw * 0.5) : i === nTails ? round2(px - pw * 0.5) : px;
      const pId = `wiz-dt-pin-${stamp}-${seq++}`;
      shapes.push({
        id: pId,
        name: `Pin Socket ${i + 1}`,
        kind: "rect",
        visible: true,
        xMm: cx,
        yMm: pinBandY,
        widthMm: pw,
        heightMm: round2(cutDepth),
        rotationDeg: 0,
        cornerRadiusMm: 2,
        sides: 4,
        depthMm: cutDepth,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      pinPocketIds.push(pId);
    }

    return {
      summary: `${nTails}-Tail ${cfg.dtStyle === "halfBlind" ? "Half-Blind" : "Through"} CNC Dovetails (${W}×${T} mm · ${cfg.dtBitAngleDeg}° bit · fit +${cfg.dtFitMm} mm)`,
      notes: [
        "Clamp Tail Board vertically in your CNC front-overhang jig; Op 1 pre-clears waste, Op 2 enters/exits in air 14 mm clear using safe return motion.",
        `Pin Board cuts flat or in vertical mating fixture at ${cutDepth} mm depth — tweak Fit (±0.05 mm) on scrap to dial in hand-press tightness.`,
      ],
      shapes,
      boundsW: Math.max(180, W + 24),
      boundsD: 145,
      payload: {
        title: `CNC ${cfg.dtStyle === "halfBlind" ? "Half-Blind" : "Through"} Dovetails (${nTails} tails)`,
        jobPatch: { widthMm: W + 20, depthMm: 140, thicknessMm: T, material: "Hardwood" },
        shapes,
        operations: [
          { name: `1. Tail Relief Pre-Clear (1/4" Flat · ${cutDepth} mm)`, strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: cutDepth, selectedSketchIds: tailStrokeIds },
          { name: `2. ${cfg.dtBitAngleDeg}° Dovetail Tail Pass (Safe Air Entry/Return)`, strategy: "Keyhole", toolNumber: 21, maxCutDepthMm: cutDepth, selectedSketchIds: tailStrokeIds },
          { name: `3. Mating Pin Sockets (${pinPocketIds.length}× · ${cutDepth} mm)`, strategy: "Pocket2D", toolNumber: 4, maxCutDepthMm: cutDepth, rampEnabled: true, selectedSketchIds: pinPocketIds },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  if (cfg.kind === "signPlaque") {
    const W = Math.max(140, cfg.signWidthMm);
    const H = Math.max(90, cfg.signHeightMm);
    const hw = W * 0.5;
    const hh = H * 0.5;
    const borderW = Math.min(18, Math.min(W, H) * 0.1);

    const buildPlaqueRing = (rw: number, rh: number): [number, number][] => {
      const pts: [number, number][] = [];
      if (cfg.signShape === "oval") {
        for (let i = 0; i <= 56; i++) {
          const a = (i / 56) * Math.PI * 2;
          pts.push([round2(Math.cos(a) * rw), round2(Math.sin(a) * rh)]);
        }
      } else if (cfg.signShape === "arch") {
        const archR = Math.min(rw, rh * 0.65);
        pts.push([-rw, -rh], [rw, -rh], [rw, rh - archR]);
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI;
          pts.push([round2(Math.cos(a) * rw), round2(rh - archR + Math.sin(a) * archR)]);
        }
        pts.push([-rw, -rh]);
      } else if (cfg.signShape === "shield") {
        pts.push([-rw * 0.92, rh], [rw * 0.92, rh], [rw, rh * 0.25], [rw * 0.65, -rh * 0.55], [0, -rh], [-rw * 0.65, -rh * 0.55], [-rw, rh * 0.25], [-rw * 0.92, rh]);
      } else if (cfg.signShape === "tavern") {
        // Scalloped concave-corner classic hanging tavern plaque
        const sc = Math.min(rw, rh) * 0.28;
        const corners: Array<[number, number, number, number]> = [
          [rw, -rh, Math.PI, Math.PI * 0.5],
          [rw, rh, Math.PI * 1.5, Math.PI],
          [-rw, rh, 0, -Math.PI * 0.5],
          [-rw, -rh, Math.PI * 0.5, 0],
        ];
        for (const [cx, cy, a0, a1] of corners) {
          for (let i = 0; i <= 6; i++) {
            const a = a0 + (i / 6) * (a1 - a0);
            pts.push([round2(cx + Math.cos(a) * sc), round2(cy + Math.sin(a) * sc)]);
          }
        }
        pts.push([pts[0][0], pts[0][1]]);
      } else {
        const cr = 14;
        const corners: Array<[number, number, number, number]> = [
          [rw - cr, -rh + cr, -Math.PI * 0.5, 0],
          [rw - cr, rh - cr, 0, Math.PI * 0.5],
          [-rw + cr, rh - cr, Math.PI * 0.5, Math.PI],
          [-rw + cr, -rh + cr, Math.PI, Math.PI * 1.5],
        ];
        for (const [cx, cy, a0, a1] of corners) {
          for (let i = 0; i <= 6; i++) {
            const a = a0 + (i / 6) * (a1 - a0);
            pts.push([round2(cx + Math.cos(a) * cr), round2(cy + Math.sin(a) * cr)]);
          }
        }
        pts.push([pts[0][0], pts[0][1]]);
      }
      return pts;
    };

    const outerPts = buildPlaqueRing(hw, hh);
    const innerPts = buildPlaqueRing(hw - borderW, hh - borderW);
    const shapes: VectorShape[] = [];
    const outerId = `wiz-sg-out-${stamp}-${seq++}`;
    const innerId = `wiz-sg-in-${stamp}-${seq++}`;
    const textIds: string[] = [];

    shapes.push(
      { id: outerId, name: `Sign Plaque Outline (${cfg.signShape})`, kind: "polyline", visible: true, xMm: 0, yMm: 0, widthMm: W, heightMm: H, rotationDeg: 0, cornerRadiusMm: 0, sides: outerPts.length, points: outerPts, depthMm: jobThick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      { id: innerId, name: "Raised Border Inner Frame", kind: "polyline", visible: true, xMm: 0, yMm: 0, widthMm: round2(W - borderW * 2), heightMm: round2(H - borderW * 2), rotationDeg: 0, cornerRadiusMm: 0, sides: innerPts.length, points: innerPts, depthMm: 3.5, role: "carve", sketchPlane: "XY", sketchZMm: 0 }
    );

    const headText = (cfg.signHeadline || "WORKSHOP").trim();
    if (headText) {
      const hId = `wiz-sg-h1-${stamp}-${seq++}`;
      shapes.push({
        id: hId,
        name: `Sign Headline: ${headText}`,
        kind: "text",
        visible: true,
        xMm: 0,
        yMm: cfg.signSubtitle.trim() ? round2(hh * 0.14) : 0,
        widthMm: round2(W * 0.68),
        heightMm: round2(Math.min(H * 0.28, 42)),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: headText,
        depthMm: 3.2,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      textIds.push(hId);
    }

    const subText = cfg.signSubtitle.trim();
    if (subText) {
      const sId = `wiz-sg-h2-${stamp}-${seq++}`;
      shapes.push({
        id: sId,
        name: `Sign Subtitle: ${subText}`,
        kind: "text",
        visible: true,
        xMm: 0,
        yMm: round2(-hh * 0.28),
        widthMm: round2(W * 0.46),
        heightMm: round2(Math.min(H * 0.15, 22)),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: subText,
        depthMm: 2.2,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      textIds.push(sId);
    }

    const khIds: string[] = [];
    if (cfg.signIncludeKeyhole) {
      const khId = `wiz-sg-kh-${stamp}-${seq++}`;
      shapes.push({
        id: khId,
        name: "Back-Side Keyhole Slot",
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: 10,
        heightMm: 16,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 2,
        points: [[0, round2(hh - borderW * 1.4 - 14)], [0, round2(hh - borderW * 1.4)]],
        depthMm: 9.5,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      khIds.push(khId);
    }

    const ops: WoodworkingOperationSpec[] = [
      { name: "1. Carve Recessed Sign Background (Leaves Raised Border & Letters)", strategy: "Pocket2D", toolNumber: 4, maxCutDepthMm: 3.0, rampEnabled: true, selectedSketchIds: [innerId] },
      { name: "2. V-Carve Crisp Sign Lettering & Border Bevel (60° V-Bit)", strategy: "VCarve", toolNumber: 15, maxCutDepthMm: 3.5, selectedSketchIds: [...textIds, innerId] },
    ];
    if (khIds.length > 0) {
      ops.push({ name: "3. Back-Side Safe Keyhole Hanger (Flip Board)", strategy: "Keyhole", toolNumber: 21, maxCutDepthMm: 9.5, selectedSketchIds: khIds });
    }
    ops.push({
      name: `4. Cut ${cfg.signShape.toUpperCase()} Plaque Perimeter (Tabs)`,
      strategy: "Contour2D",
      toolNumber: 1,
      maxCutDepthMm: round2(jobThick + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 2.5,
      rampEnabled: true,
      selectedSketchIds: [outerId],
    });

    return {
      summary: `${W}×${H} mm ${cfg.signShape.toUpperCase()} Sign Plaque · "${headText}" + Raised Border${cfg.signIncludeKeyhole ? " + Keyhole" : ""}`,
      notes: [
        "Paint or mask the board before V-carving, then sand the top face after carving for razor-sharp high-contrast raised borders & letters!",
        "Disable the Keyhole op on the front pass, flip the finished sign, and run the safe keyhole hanger on the back.",
      ],
      shapes,
      boundsW: W,
      boundsD: H,
      payload: {
        title: `Sign Plaque (${cfg.signShape} · ${headText})`,
        jobPatch: { widthMm: W + 24, depthMm: H + 24, thicknessMm: jobThick, material: "Hardwood" },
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
