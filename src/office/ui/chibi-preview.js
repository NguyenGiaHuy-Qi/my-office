// Standalone character preview renderer using its own scene and reusable render targets (never touches the main scene).
import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SOFTWARE_GL, envDay, renderer } from '../scene/renderer.js';
import { applyChibiPose, chibiPose, disposeChibi, makeChibi } from '../people/chibi-rig.js';

export function createPreview({ width = 360, height = 420 } = {}) {
  if (!renderer) throw new Error('Renderer is not initialized');

  const scene = new THREE.Scene();
  scene.environment = envDay;
  scene.add(new THREE.HemisphereLight('#FFF4DC', '#8E9A7C', 1.25));
  const key = new THREE.DirectionalLight('#FFF0D6', 1.6);
  key.position.set(-2, 4, 5);
  scene.add(key);

  const cam = new THREE.PerspectiveCamera(26, width / height, 0.05, 50);
  const hdr = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: SOFTWARE_GL ? 0 : 4,
  });
  const ldr = new THREE.WebGLRenderTarget(width, height);
  const out = new OutputPass();
  const px = new Uint8Array(width * height * 4);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.className = 'studio-canvas';
  const ctx = canvas.getContext('2d');
  const mainImg = ctx.createImageData(width, height);

  let current = null;
  let lastMs = 0;
  let snapPoseNext = true;
  let lastAnim = null;
  let disposed = false;

  const frameRig = (root) => {
    const ry = root.rotation.y;
    const rz = root.rotation.z;
    const py = root.position.y;
    root.rotation.set(0, 0, 0);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    root.rotation.set(0, ry, rz);
    root.position.set(0, py, 0);
    const fitH = size.y * 1.18;
    const fitW = (size.x * 1.2) / cam.aspect;
    const fit = Math.max(fitH, fitW, 1.0);
    const dist = fit / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set(mid.x, mid.y + size.y * 0.06, mid.z + dist);
    cam.lookAt(mid.x, mid.y + size.y * 0.01, mid.z);
  };

  const captureInto = (targetCtx, targetImg) => {
    const prevTarget = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(hdr);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
      out.render(renderer, ldr, hdr);
      renderer.readRenderTargetPixels(ldr, 0, 0, width, height, px);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(clear, alpha);
    }
    for (let y = 0; y < height; y++) {
      targetImg.data.set(px.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
    }
    targetCtx.putImageData(targetImg, 0, 0);
  };

  const isSit = (anim) => anim === 'type' || anim === 'sit';
  const poseAnim = (anim) => (anim === 'sit' ? 'idle' : anim || 'idle');

  const setCfg = (cfg = {}) => {
    if (disposed) return;
    if (current) {
      scene.remove(current.root);
      disposeChibi(current.P);
      current = null;
    }
    current = makeChibi(cfg);
    scene.add(current.root);
    const pose = chibiPose(current.P, poseAnim(lastAnim), 0, { look: 0, sit: isSit(lastAnim) });
    applyChibiPose(current.P, pose, 1);
    frameRig(current.root);
    snapPoseNext = true;
    lastMs = 0;
  };

  const render = (rotY = 0, t = 0, anim = 'idle') => {
    if (disposed || !current) return;
    const now = performance.now();
    const dt = snapPoseNext || anim !== lastAnim
      ? 1
      : Math.min(0.1, Math.max(0.001, (now - (lastMs || now)) / 1000));
    lastMs = now;
    lastAnim = anim;
    snapPoseNext = false;

    const pose = chibiPose(current.P, poseAnim(anim), t, { look: 0, sit: isSit(anim) });
    const y = applyChibiPose(current.P, pose, dt);
    current.root.position.y = y;
    current.root.rotation.y = rotY;
    current.root.rotation.z = pose.tilt || 0;
    captureInto(ctx, mainImg);
  };

  const snapshot = (cfg = {}, rotY = 0.42) => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    if (disposed) return c;

    const prevCur = current;
    if (prevCur) prevCur.root.visible = false;
    const snap = makeChibi(cfg);
    scene.add(snap.root);
    try {
      const pose = chibiPose(snap.P, 'idle', 0, { look: 0, sit: false });
      const y = applyChibiPose(snap.P, pose, 1);
      frameRig(snap.root);
      snap.root.position.y = y;
      snap.root.rotation.y = rotY;
      const sCtx = c.getContext('2d');
      const sImg = sCtx.createImageData(width, height);
      captureInto(sCtx, sImg);
    } finally {
      scene.remove(snap.root);
      disposeChibi(snap.P);
      if (prevCur) {
        prevCur.root.visible = true;
        frameRig(prevCur.root);
      }
    }
    return c;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (current) {
      scene.remove(current.root);
      disposeChibi(current.P);
      current = null;
    }
    hdr.dispose();
    ldr.dispose();
    out.dispose();
  };

  return { canvas, setCfg, render, snapshot, dispose };
}
