import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { KerfBend3DMeta, PlywoodBuilderKind, PlywoodPart } from "./plywoodEngine";

export interface VFold3DMeta {
  W: number;
  D: number;
  H: number;
  t: number;
  skinMm: number;
}

interface Plywood3DPreviewProps {
  parts: PlywoodPart[];
  builder: PlywoodBuilderKind;
  thicknessMm: number;
  vFoldMeta?: VFold3DMeta;
  kerfMeta?: KerfBend3DMeta;
  explodeAmount: number; // 0..1 (Explode / Unfold / Bend)
  cameraTrigger?: { preset: "iso" | "front" | "top"; seq: number };
}

/** Generate a realistic procedural Baltic Birch plywood face texture on an offscreen canvas. */
function createBirchTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#d9b382";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic wood grain streaks
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * 512;
    const alpha = 0.04 + ((i * 37) % 10) * 0.008;
    ctx.strokeStyle = i % 3 === 0 ? `rgba(120, 74, 34, ${alpha})` : `rgba(255, 236, 204, ${alpha * 0.9})`;
    ctx.lineWidth = 1 + ((i * 13) % 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.015 + i * 0.35) * 3.5 + Math.cos(x * 0.04 - i * 0.2) * 1.5;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 180, 1 / 180);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generate a laminated multi-ply edge texture (signature Baltic Birch ply layers!). */
function createPlyEdgeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#c89c66" : "#8e5e32";
    ctx.fillRect(0, (i / layers) * 128, 128, 128 / layers + 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 48, 1 / 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Convert a closed local 2D part ring + circular through-cutout holes into a clean centered THREE.Shape. */
function buildPartShape(part: PlywoodPart): THREE.Shape | null {
  const hw = part.widthMm * 0.5;
  const hh = part.heightMm * 0.5;
  const cleaned: [number, number][] = [];
  for (const [px, py] of part.outerRing) {
    const cx = px - hw;
    const cy = py - hh;
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(cx - prev[0], cy - prev[1]) > 0.03) {
      cleaned.push([cx, cy]);
    }
  }
  if (
    cleaned.length > 2 &&
    Math.hypot(cleaned[0][0] - cleaned[cleaned.length - 1][0], cleaned[0][1] - cleaned[cleaned.length - 1][1]) < 0.03
  ) {
    cleaned.pop();
  }
  if (cleaned.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(cleaned[0][0], cleaned[0][1]);
  for (let i = 1; i < cleaned.length; i++) {
    shape.lineTo(cleaned[i][0], cleaned[i][1]);
  }
  shape.closePath();

  // Add circular through-cutout holes (e.g., Stool finger-handle hole) as true extruded holes!
  for (const feat of part.features) {
    if (
      feat.role === "cutout" &&
      feat.kind === "circle" &&
      feat.cx !== undefined &&
      feat.cy !== undefined &&
      feat.diamMm &&
      feat.diamMm > 1
    ) {
      const hole = new THREE.Path();
      hole.absarc(feat.cx - hw, feat.cy - hh, feat.diamMm * 0.5, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }
  return shape;
}

/** Add carved dados, rabbets, 32mm shelf-pin holes, and through-kerf slits onto an extruded panel mesh! */
function attachPartFeatureMeshes(part: PlywoodPart, parent: THREE.Object3D, thick: number): void {
  if (part.features.length === 0) return;
  const hw = part.widthMm * 0.5;
  const hh = part.heightMm * 0.5;
  const topZ = thick * 0.5;

  const dadoMat = new THREE.MeshStandardMaterial({
    color: 0x3b2210,
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const pinMat = new THREE.MeshStandardMaterial({
    color: 0x1a0e06,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const kerfMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.95,
    metalness: 0.0,
  });
  const vGrooveMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

  for (const feat of part.features) {
    const zSign = feat.backFace ? -1 : 1;
    if (feat.kind === "rect" && feat.cx !== undefined && feat.cy !== undefined && feat.wMm && feat.hMm) {
      // Stopped dado, back rabbet, or Shaker panel pocket on front (+Z) or back (-Z) face
      const g = new THREE.BoxGeometry(feat.wMm, feat.hMm, 0.4);
      const m = new THREE.Mesh(g, dadoMat);
      m.position.set(feat.cx - hw, feat.cy - hh, zSign * (topZ + 0.06));
      parent.add(m);
    } else if (
      feat.kind === "circle" &&
      feat.role !== "cutout" &&
      feat.cx !== undefined &&
      feat.cy !== undefined &&
      feat.diamMm
    ) {
      // 32mm shelf-pin bore, pull hole, or 35mm Euro cup hinge bore
      const g = new THREE.CylinderGeometry(feat.diamMm * 0.5, feat.diamMm * 0.5, 0.45, feat.diamMm > 15 ? 28 : 16);
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, pinMat);
      m.position.set(feat.cx - hw, feat.cy - hh, zSign * (topZ + 0.08));
      parent.add(m);
    } else if (feat.kind === "polyline" && feat.points && feat.points.length >= 2) {
      // Living-hinge kerf through-slits or V-groove channels
      const slitW = feat.role === "vcarve" ? 1.8 : 1.4;
      const slitH = feat.role === "vcarve" ? 0.5 : thick + 0.5;
      const mat = feat.role === "vcarve" ? vGrooveMat : kerfMat;
      const zPos = feat.role === "vcarve" ? topZ + 0.12 : 0;

      for (let i = 0; i < feat.points.length - 1; i++) {
        const [x0, y0] = feat.points[i];
        const [x1, y1] = feat.points[i + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len < 0.2) continue;
        const segGeo = new THREE.BoxGeometry(len + slitW * 0.3, slitW, slitH);
        const segMesh = new THREE.Mesh(segGeo, mat);
        segMesh.position.set((x0 + x1) * 0.5 - hw, (y0 + y1) * 0.5 - hh, zPos);
        segMesh.rotation.z = Math.atan2(dy, dx);
        parent.add(segMesh);
      }
    }
  }
}

/** Build an interactive 90° V-Groove Mitre-Fold box that smoothly unfolds flat as Explode moves 0 -> 1! */
function buildVFoldGroup(
  meta: VFold3DMeta,
  explodeAmount: number,
  birchTex: THREE.CanvasTexture,
  edgeTex: THREE.CanvasTexture
): THREE.Group {
  const { W, D, H, t } = meta;
  const foldRad = (1 - explodeAmount) * (Math.PI * 0.5);
  const root = new THREE.Group();

  const makePanelMesh = (pw: number, pd: number, tintHex: string) => {
    const tint = new THREE.Color(tintHex);
    const faceMat = new THREE.MeshStandardMaterial({
      map: birchTex,
      color: tint.clone().lerp(new THREE.Color(0xffffff), 0.3),
      roughness: 0.62,
      metalness: 0.02,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      map: edgeTex,
      color: tint.clone().multiplyScalar(0.88),
      roughness: 0.72,
      metalness: 0.02,
    });
    const shape = new THREE.Shape();
    shape.moveTo(-pw * 0.5, -pd * 0.5);
    shape.lineTo(pw * 0.5, -pd * 0.5);
    shape.lineTo(pw * 0.5, pd * 0.5);
    shape.lineTo(-pw * 0.5, pd * 0.5);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
    geo.translate(0, 0, -t * 0.5);
    const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 22),
      new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.5 })
    );
    mesh.add(edges);
    return mesh;
  };

  // Base panel on Z = t/2
  const base = makePanelMesh(W, D, "#deb887");
  base.position.set(0, 0, t * 0.5);
  root.add(base);

  const grooveMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

  // Front flap hinged along Y = -D/2 (outer bottom skin at Z = 0 -> folds UP into +Z!)
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, -D * 0.5, 0);
  frontPivot.rotation.x = -foldRad;
  const frontMesh = makePanelMesh(W, H, "#d6a874");
  frontMesh.position.set(0, -H * 0.5, t * 0.5);
  frontPivot.add(frontMesh);
  root.add(frontPivot);

  // Back flap hinged along Y = +D/2 (folds UP into +Z!)
  const backPivot = new THREE.Group();
  backPivot.position.set(0, D * 0.5, 0);
  backPivot.rotation.x = foldRad;
  const backMesh = makePanelMesh(W, H, "#d6a874");
  backMesh.position.set(0, H * 0.5, t * 0.5);
  backPivot.add(backMesh);
  root.add(backPivot);

  // Left flap hinged along X = -W/2 (folds UP into +Z!)
  const leftPivot = new THREE.Group();
  leftPivot.position.set(-W * 0.5, 0, 0);
  leftPivot.rotation.y = foldRad;
  const leftMesh = makePanelMesh(H, D, "#c99660");
  leftMesh.position.set(-H * 0.5, 0, t * 0.5);
  leftPivot.add(leftMesh);
  root.add(leftPivot);

  // Right flap hinged along X = +W/2 (folds UP into +Z!)
  const rightPivot = new THREE.Group();
  rightPivot.position.set(W * 0.5, 0, 0);
  rightPivot.rotation.y = -foldRad;
  const rightMesh = makePanelMesh(H, D, "#c99660");
  rightMesh.position.set(H * 0.5, 0, t * 0.5);
  rightPivot.add(rightMesh);
  root.add(rightPivot);

  // Glowing 90° V-groove hinge highlights along the 4 inner fold seams
  const seamH1 = new THREE.Mesh(new THREE.BoxGeometry(W, 1.8, 1.2), grooveMat);
  seamH1.position.set(0, -D * 0.5, t + 0.1);
  const seamH2 = new THREE.Mesh(new THREE.BoxGeometry(W, 1.8, 1.2), grooveMat);
  seamH2.position.set(0, D * 0.5, t + 0.1);
  const seamV1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, D, 1.2), grooveMat);
  seamV1.position.set(-W * 0.5, 0, t + 0.1);
  const seamV2 = new THREE.Mesh(new THREE.BoxGeometry(1.8, D, 1.2), grooveMat);
  seamV2.position.set(W * 0.5, 0, t + 0.1);
  root.add(seamH1, seamH2, seamV1, seamV2);

  return root;
}

/**
 * Build a real animated 3D Kerf-Bent Plywood Panel with recessed V-Grooves or Square Relief Kerfs!
 * Dragging Bend (0 -> 1) smoothly curls the panel around the intact bottom veneer skin so you watch
 * every V-groove / relief kerf physically close tight into a curved plywood corner!
 */
function buildKerfBendGroup(
  meta: KerfBend3DMeta,
  bendAmount: number,
  birchTex: THREE.CanvasTexture,
  edgeTex: THREE.CanvasTexture
): THREE.Group {
  const { W, H, t, skinMm, grooveDepthMm, bendAngleDeg, mode, grooveXs } = meta;
  const root = new THREE.Group();
  const sortedXs = grooveXs.slice().sort((a, b) => a - b);
  const boundaries = [0, ...sortedXs, W];
  const grooveCount = Math.max(1, sortedXs.length);
  const totalBendRad = bendAmount * ((bendAngleDeg * Math.PI) / 180);
  const stepAngleRad = totalBendRad / grooveCount;

  const tint = new THREE.Color("#d6a874");
  const faceMat = new THREE.MeshStandardMaterial({
    map: birchTex,
    color: tint.clone().lerp(new THREE.Color(0xffffff), 0.32),
    roughness: 0.62,
    metalness: 0.02,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    map: edgeTex,
    color: tint.clone().multiplyScalar(0.86),
    roughness: 0.72,
    metalness: 0.02,
  });
  const grooveWallMat = new THREE.MeshStandardMaterial({
    color: 0x5c3718,
    roughness: 0.85,
    metalness: 0.02,
  });

  // Compute half-groove bevel/cutout width at the top (back face) so grooves visually open flat & close when bent!
  const halfGrooveTop =
    mode === "vGrooveBend"
      ? Math.min(grooveDepthMm * Math.tan(((meta.vBitAngleDeg * 0.5) * Math.PI) / 180), 9)
      : Math.min(meta.bitDiamMm * 0.5, 5);

  // Chain hinged segments from left wing (x = 0) to right wing (x = W)
  const chainStart = new THREE.Group();
  chainStart.position.set(-W * 0.5, 0, 0);
  root.add(chainStart);

  let parentPivot: THREE.Group = chainStart;

  for (let i = 0; i < boundaries.length - 1; i++) {
    const segLen = Math.max(1.5, boundaries[i + 1] - boundaries[i]);
    const hasLeftGroove = i > 0;
    const hasRightGroove = i < boundaries.length - 2;
    const gL = hasLeftGroove ? Math.min(halfGrooveTop, segLen * 0.36) : 0;
    const gR = hasRightGroove ? Math.min(halfGrooveTop, segLen * 0.36) : 0;

    // Cross-section profile in XZ plane (extruded along Y for full panel depth H!)
    const prof = new THREE.Shape();
    prof.moveTo(0, 0);
    prof.lineTo(segLen, 0);
    if (mode === "vGrooveBend" && hasRightGroove) {
      prof.lineTo(segLen, skinMm);
      prof.lineTo(segLen - gR, t);
    } else if (mode === "flatGrooveBend" && hasRightGroove) {
      prof.lineTo(segLen, skinMm);
      prof.lineTo(segLen - gR, skinMm);
      prof.lineTo(segLen - gR, t);
    } else {
      prof.lineTo(segLen, t);
    }

    if (mode === "vGrooveBend" && hasLeftGroove) {
      prof.lineTo(gL, t);
      prof.lineTo(0, skinMm);
    } else if (mode === "flatGrooveBend" && hasLeftGroove) {
      prof.lineTo(gL, t);
      prof.lineTo(gL, skinMm);
      prof.lineTo(0, skinMm);
    } else {
      prof.lineTo(0, t);
    }
    prof.closePath();

    const geo = new THREE.ExtrudeGeometry(prof, { depth: H, bevelEnabled: false });
    // ExtrudeGeometry extrudes along +Z; rotate +90° around X so profile (X, Z) stands upright and extrusion runs along Y!
    geo.rotateX(Math.PI * 0.5);
    geo.translate(0, H * 0.5, 0);

    const mesh = new THREE.Mesh(geo, [edgeMat, faceMat]);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 22),
      new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.45 })
    );
    mesh.add(edges);
    parentPivot.add(mesh);

    // Highlight groove bottom seam for clarity
    if (hasRightGroove && mode !== "through") {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.9, H, 0.9), grooveWallMat);
      seam.position.set(segLen, 0, skinMm);
      parentPivot.add(seam);
    }

    // Create next hinge pivot at the end of this segment (at intact bottom veneer Z = 0)
    if (i < boundaries.length - 2) {
      const nextPivot = new THREE.Group();
      nextPivot.position.set(segLen, 0, 0);
      // Negative rotation around Y curls the +X wing UPWARD into +Z, closing the top-side grooves!
      nextPivot.rotation.y = -stepAngleRad;
      parentPivot.add(nextPivot);
      parentPivot = nextPivot;
    }
  }

  return root;
}

export const Plywood3DPreview: React.FC<Plywood3DPreviewProps> = ({
  parts,
  builder,
  thicknessMm,
  vFoldMeta,
  kerfMeta,
  explodeAmount,
  cameraTrigger,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    group: THREE.Group;
    birchTex: THREE.CanvasTexture;
    edgeTex: THREE.CanvasTexture;
    fitRadius: number;
    center: THREE.Vector3;
    lastStructureKey: string;
    explodedEntries: Array<{
      group: THREE.Group;
      basePos: [number, number, number];
      dir: [number, number, number];
    }>;
  } | null>(null);

  // Initialize Three.js WebGL context once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1018);

    const w = Math.max(200, el.clientWidth);
    const h = Math.max(200, el.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, w / h, 1, 8000);
    camera.up.set(0, 0, 1);
    camera.position.set(340, -340, 260);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0, 60);

    // Studio 3-point lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.92);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.38);
    keyLight.position.set(280, -260, 420);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.58);
    fillLight.position.set(-280, 220, 180);
    scene.add(fillLight);

    // Subtle workbench grid on Z = 0
    const grid = new THREE.GridHelper(1000, 40, 0x334155, 0x1b2433);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.25;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);

    const birchTex = createBirchTexture();
    const edgeTex = createPlyEdgeTexture();

    sceneRef.current = {
      scene,
      camera,
      renderer,
      controls,
      group,
      birchTex,
      edgeTex,
      fitRadius: 200,
      center: new THREE.Vector3(0, 0, 60),
      lastStructureKey: "",
      explodedEntries: [],
    };

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const nw = Math.max(100, el.clientWidth);
      const nh = Math.max(100, el.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      });
      birchTex.dispose();
      edgeTex.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  const isAnimatedBend =
    (builder === "vFoldBox" && Boolean(vFoldMeta)) ||
    (builder === "kerfBend" && Boolean(kerfMeta));

  // Rebuild real extruded 3D meshes ONLY when part geometry changes (or when bending hinge angle changes),
  // NOT on every frame of rigid Explode slider dragging!
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    ctx.explodedEntries = [];
    while (ctx.group.children.length > 0) {
      const child = ctx.group.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      });
    }

    ctx.edgeTex.repeat.set(1 / 48, 1 / Math.max(4, thicknessMm));
    const bbox = new THREE.Box3();

    if (builder === "vFoldBox" && vFoldMeta) {
      const vGroup = buildVFoldGroup(vFoldMeta, explodeAmount, ctx.birchTex, ctx.edgeTex);
      ctx.group.add(vGroup);
      bbox.expandByObject(vGroup);
    } else if (builder === "kerfBend" && kerfMeta && (kerfMeta.mode !== "through" || explodeAmount > 0.01)) {
      const kGroup = buildKerfBendGroup(kerfMeta, explodeAmount, ctx.birchTex, ctx.edgeTex);
      ctx.group.add(kGroup);
      bbox.expandByObject(kGroup);
    } else {
      const assembledParts = parts.filter((p) => p.assembly3d);
      if (assembledParts.length === 0) return;

      const centroid = new THREE.Vector3();
      for (const p of assembledParts) {
        centroid.x += p.assembly3d!.posMm[0];
        centroid.y += p.assembly3d!.posMm[1];
        centroid.z += p.assembly3d!.posMm[2];
      }
      centroid.divideScalar(assembledParts.length);

      const explodeDist = explodeAmount * 75;

      for (const part of assembledParts) {
        const pose = part.assembly3d!;
        const shape = buildPartShape(part);
        if (!shape) continue;

        const thick = Math.max(1.5, pose.thicknessMm);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: thick,
          bevelEnabled: false,
          curveSegments: 10,
        });
        geo.translate(0, 0, -thick * 0.5);

        const tint = new THREE.Color(pose.colorHex || "#d6a874");
        const faceMat = new THREE.MeshStandardMaterial({
          map: ctx.birchTex,
          color: tint.clone().lerp(new THREE.Color(0xffffff), 0.34),
          roughness: 0.62,
          metalness: 0.02,
        });
        const edgeMat = new THREE.MeshStandardMaterial({
          map: ctx.edgeTex,
          color: tint.clone().multiplyScalar(0.86),
          roughness: 0.72,
          metalness: 0.02,
        });

        const partGroup = new THREE.Group();
        const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
        partGroup.add(mesh);

        // Crisp subtle CAD edge outlines (highlights every finger tooth, slot & dogbone!)
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 24),
          new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.52 })
        );
        partGroup.add(edges);

        // Attach machined internal features (dados, back rabbets, 32mm shelf pins, kerf slits)
        attachPartFeatureMeshes(part, partGroup, thick);

        let dir: THREE.Vector3;
        if (pose.explodeDir) {
          dir = new THREE.Vector3(pose.explodeDir[0], pose.explodeDir[1], pose.explodeDir[2]);
        } else {
          dir = new THREE.Vector3(
            pose.posMm[0] - centroid.x,
            pose.posMm[1] - centroid.y,
            pose.posMm[2] - centroid.z
          );
          if (dir.lengthSq() > 1) dir.normalize();
        }

        partGroup.position.set(
          pose.posMm[0] + dir.x * explodeDist,
          pose.posMm[1] + dir.y * explodeDist,
          pose.posMm[2] + dir.z * explodeDist
        );
        // ZYX Euler applies Rx first (stand panel upright into +Z), then Rz (spin around vertical world Z)!
        partGroup.rotation.set(
          THREE.MathUtils.degToRad(pose.rotDeg[0]),
          THREE.MathUtils.degToRad(pose.rotDeg[1]),
          THREE.MathUtils.degToRad(pose.rotDeg[2]),
          "ZYX"
        );

        ctx.explodedEntries.push({
          group: partGroup,
          basePos: [pose.posMm[0], pose.posMm[1], pose.posMm[2]],
          dir: [dir.x, dir.y, dir.z],
        });
        ctx.group.add(partGroup);
        bbox.expandByObject(partGroup);
      }
    }

    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    bbox.getSize(sz);
    bbox.getCenter(ctr);
    const radius = Math.max(60, Math.hypot(sz.x, sz.y, sz.z) * 0.5);
    ctx.fitRadius = radius;
    ctx.center.copy(ctr);

    const structureKey = `${builder}:${parts.length}:${Math.round(parts[0]?.widthMm ?? 0)}:${Math.round(parts[0]?.heightMm ?? 0)}`;
    if (structureKey !== ctx.lastStructureKey) {
      ctx.lastStructureKey = structureKey;
      const dist = radius * 2.45;
      ctx.camera.position.set(ctr.x + dist * 0.72, ctr.y - dist * 0.72, ctr.z + dist * 0.56);
      ctx.controls.target.copy(ctr);
      ctx.controls.update();
    }
  }, [parts, builder, thicknessMm, vFoldMeta, kerfMeta, isAnimatedBend ? explodeAmount : 0]);

  // Fast O(N) zero-allocation transform update when dragging the Explode slider on rigid assemblies
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx || isAnimatedBend || ctx.explodedEntries.length === 0) return;
    const explodeDist = explodeAmount * 75;
    for (const entry of ctx.explodedEntries) {
      entry.group.position.set(
        entry.basePos[0] + entry.dir[0] * explodeDist,
        entry.basePos[1] + entry.dir[1] * explodeDist,
        entry.basePos[2] + entry.dir[2] * explodeDist
      );
    }
  }, [explodeAmount, isAnimatedBend]);

  // Camera preset buttons
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx || !cameraTrigger || cameraTrigger.seq === 0) return;
    const d = ctx.fitRadius * 2.45;
    const c = ctx.center;
    if (cameraTrigger.preset === "top") {
      ctx.camera.position.set(c.x, c.y - 0.5, c.z + d * 1.15);
    } else if (cameraTrigger.preset === "front") {
      ctx.camera.position.set(c.x, c.y - d * 1.15, c.z + d * 0.08);
    } else {
      ctx.camera.position.set(c.x + d * 0.72, c.y - d * 0.72, c.z + d * 0.56);
    }
    ctx.controls.target.copy(c);
    ctx.controls.update();
  }, [cameraTrigger]);

  return (
    <div
      ref={mountRef}
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        cursor: "grab",
      }}
    />
  );
};
