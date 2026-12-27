import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SolidModelNode } from "../solidCsg";

interface Plywood3DPreviewProps {
  solids: SolidModelNode[];
  explodeAmount: number; // 0..1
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
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Plywood3DPreview: React.FC<Plywood3DPreviewProps> = ({
  solids,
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
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.9);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(280, -260, 420);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fillLight.position.set(-280, 220, 180);
    scene.add(fillLight);

    // Subtle workbench grid on Z = 0
    const grid = new THREE.GridHelper(900, 36, 0x334155, 0x1b2433);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.2;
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
      birchTex.dispose();
      edgeTex.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Rebuild meshes whenever solids or explodeAmount changes
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    while (ctx.group.children.length > 0) {
      const child = ctx.group.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      });
    }

    if (solids.length === 0) return;

    // Compute assembly centroid for clean radial explosion
    const centroid = new THREE.Vector3();
    for (const s of solids) {
      centroid.x += s.xMm;
      centroid.y += s.yMm;
      centroid.z += s.zMm;
    }
    centroid.divideScalar(solids.length);

    const bbox = new THREE.Box3();
    const explodeDist = explodeAmount * 75;

    for (const s of solids) {
      const tint = new THREE.Color(s.colorHex || "#d6a874");
      const faceMat = new THREE.MeshStandardMaterial({
        map: ctx.birchTex,
        color: tint.clone().lerp(new THREE.Color(0xffffff), 0.35),
        roughness: 0.62,
        metalness: 0.02,
      });
      const edgeMat = new THREE.MeshStandardMaterial({
        map: ctx.edgeTex,
        color: tint.clone().multiplyScalar(0.88),
        roughness: 0.72,
        metalness: 0.02,
      });

      let geo: THREE.BufferGeometry;
      let mat: THREE.Material | THREE.Material[];
      if (s.kind === "cylinder") {
        geo = new THREE.CylinderGeometry(s.widthMm * 0.5, s.widthMm * 0.5, s.heightMm, 40);
        geo.rotateX(Math.PI / 2);
        mat = [edgeMat, faceMat, faceMat];
      } else {
        geo = new THREE.BoxGeometry(s.widthMm, s.depthMm, s.heightMm);
        // Determine thin axis so multi-ply stripe texture appears on cut edges!
        const minDim = Math.min(s.widthMm, s.depthMm, s.heightMm);
        if (s.heightMm <= minDim + 0.5) {
          // Horizontal panel (Z is thin) -> +/-Z are faces, +/-X and +/-Y are ply edges
          mat = [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat];
        } else if (s.widthMm <= minDim + 0.5) {
          // Vertical YZ panel (X is thin) -> +/-X are faces
          mat = [faceMat, faceMat, edgeMat, edgeMat, edgeMat, edgeMat];
        } else {
          // Vertical XZ panel (Y is thin) -> +/-Y are faces
          mat = [edgeMat, edgeMat, faceMat, faceMat, edgeMat, edgeMat];
        }
      }

      const mesh = new THREE.Mesh(geo, mat);
      const dir = new THREE.Vector3(s.xMm - centroid.x, s.yMm - centroid.y, s.zMm - centroid.z);
      if (dir.lengthSq() > 1) dir.normalize();
      mesh.position.set(
        s.xMm + dir.x * explodeDist,
        s.yMm + dir.y * explodeDist,
        s.zMm + dir.z * explodeDist
      );

      // Crisp subtle CAD outlines
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 22),
        new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.55 })
      );
      mesh.add(edges);
      ctx.group.add(mesh);
      bbox.expandByObject(mesh);
    }

    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    bbox.getSize(sz);
    bbox.getCenter(ctr);
    const radius = Math.max(60, Math.hypot(sz.x, sz.y, sz.z) * 0.5);
    const prevR = ctx.fitRadius;
    ctx.fitRadius = radius;
    ctx.center.copy(ctr);

    // Auto-frame cleanly when switching builders (size changes significantly)
    if (Math.abs(radius - prevR) > prevR * 0.25 || prevR === 200) {
      const dist = radius * 2.45;
      ctx.camera.position.set(ctr.x + dist * 0.72, ctr.y - dist * 0.72, ctr.z + dist * 0.56);
      ctx.controls.target.copy(ctr);
      ctx.controls.update();
    }
  }, [solids, explodeAmount]);

  // Camera preset buttons
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx || !cameraTrigger) return;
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
