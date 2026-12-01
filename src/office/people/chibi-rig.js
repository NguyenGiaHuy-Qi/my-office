// Office characters, two looks on one rig:
//   toy   (A) designer-toy chibi, ~2 heads: big round head, low wide-set bean eyes, stubby legs, chunky sneakers, matte vinyl.
//   pixar (B) stylised chibi, ~2.6 heads: cheek/chin volume, layered eyes with a lash line, thick brows, sculpted hair, fabric sheen.
// Rig: root -> legs (hip -> knee -> shoe) and spine (pivots at the hips, leans) -> torso, arms (shoulder -> elbow -> hand), head.
// Arms reach targets with two-bone IK, so typing, sipping and thinking land on the desk, mouth and chin for either look.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { t as tr } from '../../i18n/index.js';

// The two looks' names, translated when read (LOOKS.toy, LOOKS.pixar).
export const LOOKS = Object.defineProperties({}, {
  toy: { enumerable: true, get: () => tr('people.looks.toy') },
  pixar: { enumerable: true, get: () => tr('people.looks.pixar') },
});
const DIMS = {
  toy: { hipY: 0.44, hipX: 0.112, thigh: 0.17, shin: 0.17, legR: 0.105, shoeR: 0.13,
    torso: [[0, -0.06], [0.23, -0.06], [0.25, 0.02], [0.256, 0.16], [0.242, 0.29], [0.205, 0.38], [0.13, 0.45], [0, 0.46]],
    shX: 0.215, shY: 0.37, upper: 0.17, fore: 0.15, armR: 0.068, handR: 0.068, neck: 0.03, R: 0.44, sx: 1.06, sy: 0.96, sz: 1.0 },
  pixar: { hipY: 0.58, hipX: 0.108, thigh: 0.24, shin: 0.24, legR: 0.1, shoeR: 0.12,
    torso: [[0, -0.06], [0.205, -0.06], [0.222, 0.04], [0.205, 0.17], [0.214, 0.3], [0.238, 0.42], [0.236, 0.49], [0.19, 0.55], [0.1, 0.585], [0, 0.59]],
    shX: 0.236, shY: 0.49, upper: 0.2, fore: 0.18, armR: 0.064, handR: 0.062, neck: 0.075, R: 0.33, sx: 1.0, sy: 1.02, sz: 0.98 },
};
for (const D of Object.values(DIMS)) {
  const top = D.torso[D.torso.length - 1][1];
  D.headY = top + D.neck + D.R * 0.86;           // head centre, spine-local
  D.sitY = 0.49 + D.legR - D.hipY;               // chair seat top is at 0.49
}
function bodyDims(D, gender) {
  if (gender !== 'male' && gender !== 'female') return D;
  const fem = gender === 'female';
  const toy = D === DIMS.toy;
  const wMul = fem
    ? (toy ? [1, 0.98, 0.9, 0.86, 0.88, 0.9, 0.9, 1] : [1, 1.0, 0.99, 0.86, 0.88, 0.92, 0.91, 0.9, 0.9, 1])
    : (toy ? [1, 0.98, 0.97, 1.0, 1.04, 1.06, 1.04, 1] : [1, 1.0, 0.98, 1.04, 1.06, 1.06, 1.07, 1.05, 1.02, 1]);
  const torso = D.torso.map(([x, y], i) => [x * (wMul[i] ?? 1), y]);
  const neck = D.neck * (fem ? 1.04 : 0.96);
  const top = torso[torso.length - 1][1];
  return {
    ...D,
    torso,
    hipX: D.hipX * (fem ? 0.95 : 1.02),
    shX: D.shX * (fem ? 0.91 : 1.06),
    armR: D.armR * (fem ? 0.88 : 1.06),
    handR: D.handR * (fem ? 0.92 : 1.04),
    neck,
    headY: top + neck + D.R * 0.86,
    sitY: 0.49 + D.legR - D.hipY,
  };
}
const SKINS = ['#F7CBAA', '#F2BE98', '#E6AC82', '#F9D6BE', '#D49870'];
const IRIS = ['#5B3A24', '#3F6E9C', '#4D7A49', '#7A5230', '#3A2E28'];

let shadowTex = null;
function getShadowTex() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  r.addColorStop(0, 'rgba(0,0,0,.42)'); r.addColorStop(0.6, 'rgba(0,0,0,.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(c); shadowTex.colorSpace = THREE.SRGBColorSpace;
  return shadowTex;
}
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color('#ffffff'), k);
const darken = (c, k) => new THREE.Color(c).multiplyScalar(k);
const plainMat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
// a wisp of steam over a hot mì ly (one, shared)
let steam = null;
function steamTex() {
  if (steam) return steam;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return (steam = new THREE.CanvasTexture(c));
}

// Hair shell: a sphere whose latitude range is squeezed so its rim follows a hairline ([front, side, back] angles from
// the crown). The rim dips into rounded locks, each lock bulges so grooves catch the light, the grooves twist away from
// the crown like a cowlick, and the rim tucks in so the tips rest on the skin.
function hairShell(R, line, o = {}) {
  const { locks = 9, tip = 0.15, bulge = 0.03, phase = 0, sweep = 0, tuck = 0.08, round = 1, bumps = 0, twist = 0.4 } = o;
  const NI = 160, NJ = 40, pos = [], idx = [];
  const smooth = (x) => x * x * (3 - 2 * x);
  for (let j = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++) {
    const u = j / NJ, ph = -Math.PI + (2 * Math.PI * i) / NI, a = Math.abs(ph) / Math.PI;
    let edge = a < 0.5 ? line[0] + (line[1] - line[0]) * smooth(a / 0.5) : line[1] + (line[2] - line[1]) * smooth((a - 0.5) / 0.5);
    edge += sweep * Math.sin(ph) * Math.max(0, 1 - a * 2);
    const f = (((ph + twist * u) / (2 * Math.PI)) * locks + phase) % 1, lock = 1 - Math.abs(2 * ((f + 1) % 1) - 1);
    const th = u * (edge + tip * (Math.pow(lock, round) - 0.5));
    let r = R * (1 + bulge * Math.sin(Math.PI * lock) * Math.min(1, u * 2.2)) * (1 - tuck * smooth(Math.max(0, (u - 0.72) / 0.28)));
    if (bumps) r *= 1 + bumps * Math.sin(ph * 9 + u * 11) * Math.sin(u * 17 + ph * 3) * Math.min(1, u * 4);
    pos.push(r * Math.sin(th) * Math.sin(ph), r * Math.cos(th), r * Math.sin(th) * Math.cos(ph));
  }
  for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) { const k = j * (NI + 1) + i, n = k + NI + 1; idx.push(k, n, k + 1, n, n + 1, k + 1); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g = mergeVertices(g); g.computeVertexNormals();
  return g;
}
// A tube swept along a curve with a varying radius (radius(1) = 0 gives a pointed tip).
function sweep(points, radius, segs = 24, radial = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)));
  const fr = curve.computeFrenetFrames(segs, false), pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPointAt(t), r = radius(t), N = fr.normals[i], B = fr.binormals[i];
    for (let j = 0; j <= radial; j++) { const a = (j / radial) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r; pos.push(c.x + ca * N.x + sa * B.x, c.y + ca * N.y + sa * B.y, c.z + ca * N.z + sa * B.z); }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const k = i * (radial + 1) + j, n = k + radial + 1; idx.push(k, n, k + 1, n, n + 1, k + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const smooth01 = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
// Solid manifold back-hair drape (closed rounded crescent cross-section blending flush into hairShell and draping behind nape/waist).
function hairVolumeGeo(HR, D, isWavy) {
  const R = D.R, toy = D.R > 0.4;
  const cheek = toy ? 0.1 : 0.06, chin = toy ? 0.05 : 0.2;
  const shapeX = (t) => { const lo = Math.max(0, -t); return 1 + cheek * Math.sin(Math.PI * Math.min(1, lo * 1.4)) - chin * lo ** 3; };
  const tBack = toy ? 0.256 : 0.196;
  const topY = R * 0.24;
  const baseDrop = isWavy ? D.headY * 0.58 : D.headY - 0.09;
  const NJ = 28, NP = 40;
  const pos = [], idx = [];
  for (let j = 0; j <= NJ; j++) {
    const v = j / NJ;
    const outEase = smooth01(v / 0.28);
    // Keep wide width across lower skull & nape so toy lower-back head/neck skin never peeks through
    const b = smooth01(toy ? (v - 0.16) / 0.62 : (v - 0.08) / 0.44);
    const yBase = topY - v * (baseDrop + topY);
    const sphFactor = Math.sqrt(Math.max(0.7, 1 - Math.max(0, yBase / (HR * D.sy)) ** 2));
    const rScale = (0.93 + 0.07 * smooth01(v / 0.24)) * sphFactor;
    const halfArc = (1 - b) * (1.56 + 0.16 * outEase) + b * (toy ? 1.24 : 1.18);
    const tailW = Math.max(D.shX * (toy ? 1.2 : 1.1), R * D.sx * (toy ? 0.58 : 0.68)) * (1 - 0.14 * Math.max(0, (v - 0.45) / 0.55));
    const napeFade = 1 - smooth01((-yBase - R * D.sy * 0.74) / (R * D.sy * 0.44));
    const tSk = Math.max(-0.96, Math.min(0.96, yBase / (R * D.sy)));
    const radSk = Math.sqrt(Math.max(0, 1 - tSk * tSk));
    const skMinW = (R * D.sx * shapeX(tSk) * radSk + R * (toy ? 0.08 : 0.06)) * napeFade * outEase;
    const skMinZ = (R * D.sz * radSk + R * (toy ? 0.075 : 0.05)) * napeFade * outEase;
    const halfW = Math.max((1 - b) * (HR * D.sx * rScale) + b * tailW, skMinW);
    // Smooth zero-thickness pinch at top inside shell, easing into full lower drape with no step at ear height
    const thick = 0.066 * outEase * (1 - 0.62 * Math.max(0, (v - 0.30) / 0.70)) * (v === NJ ? 0.15 : 1);
    const wvX = isWavy ? Math.sin(v * Math.PI * 2.4 + 0.6) * R * 0.042 * b : 0;
    const wvZ = isWavy ? Math.sin(v * Math.PI * 3.0) * R * 0.055 * b : 0;
    const cosMul = (1 - b) * 1.0 + b * 0.58;
    for (let k = 0; k <= NP; k++) {
      const th = -(k / NP) * Math.PI * 2;
      const u = Math.cos(th), sinT = Math.sin(th);
      const alpha = u * halfArc;
      const flute = sinT < 0 ? Math.cos(u * Math.PI * 5) * 0.008 * (-sinT) * b : 0;
      const drop = baseDrop * (1 - 0.13 * u * u * b);
      const y = topY - v * (drop + topY);
      const x = halfW * Math.sin(alpha) + wvX;
      const zShell = (1 - b) * (HR * D.sz * rScale * Math.cos(alpha * cosMul) + R * 0.02) + b * (tBack + 0.054) * Math.cos(alpha * cosMul);
      const zMid = -Math.max(zShell, skMinZ * Math.cos(alpha * 0.65)) + wvZ;
      const z = zMid + sinT * thick * 0.5 - flute;
      pos.push(x, y, z);
    }
  }
  const stride = NP + 1;
  for (let j = 0; j < NJ; j++) {
    for (let k = 0; k < NP; k++) {
      const a = j * stride + k, b = a + 1, c = a + stride, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Watertight thin curved fringe lock hugging skull surface `surf(x, y)`.
function bangLockGeo(R, D, surf, x0, x1, yTop, yBot, liftOut, thick) {
  const NU = 6, NV = 10, pos = [], idx = [];
  const sampleFace = (isBack) => {
    for (let iv = 0; iv <= NV; iv++) {
      const v = iv / NV;
      const y = yTop + (yBot - yTop) * v;
      const tEdge = Math.sin(Math.PI * (0.12 + 0.76 * (iv / NV)));
      const yClamp = Math.min(R * D.sy * 0.95, y);
      for (let iu = 0; iu <= NU; iu++) {
        const u = iu / NU;
        const x = x0 + (x1 - x0) * u;
        const pillow = Math.sin(Math.PI * u) * 0.006 * R * tEdge;
        const zSurf = surf(x, yClamp);
        const lift = (1 - v) * (liftOut + 0.012 * R) + v * liftOut + pillow;
        const z = zSurf + (isBack ? Math.max(0.012 * R, lift - thick) : lift);
        pos.push(x, y, z);
      }
    }
  };
  sampleFace(false);
  const backOff = (NU + 1) * (NV + 1);
  sampleFace(true);
  const st = NU + 1;
  for (let iv = 0; iv < NV; iv++) {
    for (let iu = 0; iu < NU; iu++) {
      const a = iv * st + iu, b = a + 1, c = a + st, d = c + 1;
      idx.push(a, c, b, b, c, d);
      const a2 = backOff + a, b2 = backOff + b, c2 = backOff + c, d2 = backOff + d;
      idx.push(a2, b2, c2, b2, d2, c2);
    }
  }
  for (let iu = 0; iu < NU; iu++) {
    idx.push(iu, iu + 1, backOff + iu, iu + 1, backOff + iu + 1, backOff + iu);
    const bot = NV * st + iu;
    idx.push(bot, backOff + bot, bot + 1, bot + 1, backOff + bot, backOff + bot + 1);
  }
  for (let iv = 0; iv < NV; iv++) {
    const l = iv * st, ln = (iv + 1) * st;
    idx.push(l, backOff + l, ln, ln, backOff + l, backOff + ln);
    const r = l + NU, rn = ln + NU;
    idx.push(r, rn, backOff + r, rn, backOff + rn, backOff + r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Seated skirt lap+front bridge surface (in hip-aligned coordinates: -y is forward toward knees, +z is up over thighs).
function skirtBridgeGeo(D, seatR, bridgeLen, cut) {
  const NU = 24, NV = 20;
  const wStart = seatR;
  const wEnd = D.hipX + D.legR * (cut === 'pencil' ? 1.04 : 1.16);
  const zTopWaist = Math.min(0.146, D.legR * 1.4);
  const zTopKnee = D.legR * (cut === 'pencil' ? 1.12 : 1.16);
  const pos = [], uv = [], idx = [];
  for (let iv = 0; iv <= NV; iv++) {
    const s = iv / NV;
    const isLip = s > 0.72;
    const v = isLip ? 1 : s / 0.72;
    const lipT = isLip ? (s - 0.72) / 0.28 : 0;
    const halfW = wStart + (wEnd - wStart) * v;
    const zTopClear = zTopWaist + (zTopKnee - zTopWaist) * smooth01(v / 0.65);
    for (let iu = 0; iu <= NU; iu++) {
      const u = (iu / NU) * 2 - 1;
      const au = Math.abs(u);
      const x = u * halfW;
      const pleat = cut === 'pleated' ? Math.cos(u * Math.PI * 7) * 0.008 * v * (1 - lipT * 0.6) : 0;
      const sideDrop = au > 0.68 ? smooth01((au - 0.68) / 0.32) * D.legR * 1.48 : 0;
      const zArch = zTopClear * (1 - 0.08 * u * u) - sideDrop + pleat;
      const centerDip = Math.max(0, 1 - (Math.abs(x) / (D.hipX * 1.15 + 1e-4)) ** 2);
      const zLipTarget = Math.min(zArch, -D.legR * (0.28 + 0.64 * centerDip));
      const z = zArch + (zLipTarget - zArch) * smooth01(lipT);
      const yBase = 0.036 * (1 - v) - bridgeLen * v;
      const y = yBase - Math.sin(Math.PI * 0.85 * lipT) * 0.022 * (1 - 0.35 * au * au);
      pos.push(x, y, z);
      uv.push(iu / NU, s);
    }
  }
  const st = NU + 1;
  for (let iv = 0; iv < NV; iv++) {
    for (let iu = 0; iu < NU; iu++) {
      const a = iv * st + iu, b = a + 1, c = a + st, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Hairline per style: [front, side, back] angles from the crown (pixar look; the toy look drops the fringe lower).
const HAIR = {
  bob: { line: [1.12, 1.98, 2.15], locks: 10 },
  plain: { line: [1.1, 1.6, 1.95], locks: 9, sweep: 0.16, phase: 0.3 },
  spiky: { line: [1.02, 1.5, 1.85], locks: 9, tip: 0.2, round: 2 },
  ponytail: { line: [1.12, 1.72, 1.82], locks: 10, sweep: -0.12 },
  bun: { line: [1.1, 1.6, 1.8], locks: 10 },
  curly: { line: [1.15, 1.85, 2.05], locks: 15, round: 0.5, bulge: 0.06, bumps: 0.045, tip: 0.1, twist: 0 },
  long: { line: [1.14, 2.02, 2.22], locks: 10, sweep: 0.12, phase: 0.2 },
  wavy: { line: [1.16, 2.08, 2.26], locks: 12, round: 0.9, bulge: 0.055, bumps: 0.03, tip: 0.14, twist: 0.25 },
  sidepart: { line: [1.06, 1.56, 1.9], locks: 9, sweep: 0.36, phase: 0.75, twist: 0.22 },
  buzz: { line: [0.96, 1.32, 1.72], locks: 6, bulge: 0.012, round: 0.25, tip: 0.04, twist: 0 },
};

export const OUTFITS = ['hoodie', 'shirt', 'suit', 'polo', 'aodai', 'bomber', 'apron', 'blouse', 'dress', 'office', 'tshirt', 'sweater', 'denim', 'cardigan'];
export const HAIR_STYLES = Object.keys(HAIR);
export const HAIR_BY_GENDER = {
  male: ['plain', 'spiky', 'sidepart', 'buzz', 'curly', 'bob'],
  female: ['bob', 'long', 'wavy', 'ponytail', 'bun', 'curly', 'plain'],
};
export const OUTFITS_BY_GENDER = {
  male: ['shirt', 'hoodie', 'polo', 'suit', 'bomber', 'tshirt', 'sweater', 'denim', 'cardigan', 'office', 'apron', 'aodai'],
  female: ['blouse', 'dress', 'office', 'cardigan', 'sweater', 'tshirt', 'shirt', 'polo', 'hoodie', 'bomber', 'denim', 'aodai', 'apron'],
};
export const BOTTOMS = ['pants', 'shorts', 'skirt', 'pleated', 'pencil'];
export const SOCKS = ['none', 'ankle', 'ruffle', 'knee'];
export const SHOES = ['sneaker', 'maryjane', 'loafer', 'heels'];
export const HANDBAGS = ['none', 'crescent', 'tote'];
export const PATTERNS = ['none', 'dots', 'stripes', 'check'];

const patternCache = new Map();
function isDarkColor(c) {
  const x = new THREE.Color(c || '#FFFFFF');
  return x.r * 0.299 + x.g * 0.587 + x.b * 0.114 < 0.025;
}
function autoPatColor(base) {
  const x = new THREE.Color(base || '#FFFFFF');
  return x.r * 0.299 + x.g * 0.587 + x.b * 0.114 > 0.25 ? '#1E1E22' : '#F4F1EA';
}
function patternTex(pattern, base, patColor, rx, ry) {
  if (!pattern || pattern === 'none' || !PATTERNS.includes(pattern)) return null;
  if (typeof document === 'undefined') return null;
  const pc = patColor && patColor.toLowerCase() !== String(base || '').toLowerCase() ? patColor : autoPatColor(base);
  const tx = rx ?? (pattern === 'dots' ? 8 : 10);
  const ty = ry ?? (pattern === 'dots' ? 6 : 6);
  const key = `${pattern}|${base}|${pc}|${tx}x${ty}`;
  if (patternCache.has(key)) return patternCache.get(key);
  const cv = document.createElement('canvas');
  const sz = pattern === 'dots' ? 128 : 64;
  cv.width = sz; cv.height = sz;
  const g = cv.getContext?.('2d');
  if (!g || typeof g.fillRect !== 'function') return null;
  if (pattern === 'dots' && (typeof g.beginPath !== 'function' || typeof g.arc !== 'function' || typeof g.fill !== 'function')) return null;
  g.fillStyle = base;
  g.fillRect(0, 0, sz, sz);
  g.fillStyle = pc;
  if (pattern === 'dots') {
    for (const [x, y] of [[32, 32], [96, 32], [0, 96], [64, 96], [128, 96]]) {
      g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill();
    }
  } else if (pattern === 'stripes') {
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 7, 64);
  } else if (pattern === 'check') {
    g.globalAlpha = 0.65;
    for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 6, 64); g.fillRect(0, i, 64, 6); }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(tx, ty);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  patternCache.set(key, tex);
  return tex;
}
export const ACCESSORIES = ['headphones', 'glasses', 'beanie', 'cap'];
export const SKIN_TONES = SKINS;
export const IRIS_COLORS = IRIS;

export function makeChibi(cfg = {}, scale = 1) {
  const look = DIMS[cfg.look] ? cfg.look : 'pixar', gender = cfg.gender === 'male' || cfg.gender === 'female' ? cfg.gender : null, D = bodyDims(DIMS[look], gender), toy = look === 'toy', R = D.R;
  const root = new THREE.Group(); root.scale.setScalar(scale);
  const seed = [...String(cfg.name || cfg.shirt || 'x')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const outfit = cfg.outfit || (seed % 2 ? 'hoodie' : 'shirt');
  const skinC = cfg.skin || SKINS[seed % SKINS.length], shirtC = cfg.shirt || '#5F8FD8', hairC = cfg.hair || '#3B2618';
  const pantsC = cfg.pants || (outfit === 'aodai' ? '#F4F1EA' : '#3A4150');
  const skin = new THREE.MeshPhysicalMaterial(toy
    ? { color: skinC, roughness: 0.55, clearcoat: 0.12, clearcoatRoughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color('#FFB496') }
    : { color: skinC, roughness: 0.5, sheen: 0.45, sheenRoughness: 0.6, sheenColor: new THREE.Color('#FF9E80') });
  const fabric = (c, k = 1) => {
    const dk = isDarkColor(c);
    return new THREE.MeshPhysicalMaterial({
      color: darken(c, k),
      roughness: toy ? 0.7 : 0.85,
      sheen: dk ? 0.05 : (toy ? 0.3 : 0.7),
      sheenRoughness: 0.8,
      sheenColor: lighten(c, dk ? 0.12 : 0.55),
    });
  };
  const top = fabric(shirtC), topDark = fabric(shirtC, 0.74), pants = fabric(pantsC);
  const hair = new THREE.MeshPhysicalMaterial({ color: hairC, side: THREE.DoubleSide, roughness: toy ? 0.5 : 0.42, clearcoat: toy ? 0.15 : 0.3, clearcoatRoughness: 0.45, sheen: 0.6, sheenRoughness: 0.3, sheenColor: lighten(hairC, 0.4) });
  const shoeM = plainMat(cfg.shoes || '#2D2A2E', { roughness: 0.45 }), soleM = plainMat('#F4F1EA', { roughness: 0.7 });
  const white = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const P = { D, look, blink: [] };
  const add = (parent, geo, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o); return o;
  };
  const cap = (r, l) => new THREE.CapsuleGeometry(r, Math.max(0.001, l), 6, 14);
  const sph = (r, w = 22, h = 16) => new THREE.SphereGeometry(r, w, h);

  const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; sh.renderOrder = -1; root.add(sh); P.shadow = sh;

  /* legs: hip -> knee -> sneaker */
  const pat = patternTex(cfg.pattern, shirtC, cfg.patternColor);
  const armPat = pat ? patternTex(cfg.pattern, shirtC, cfg.patternColor, cfg.pattern === 'dots' ? 3 : 4, cfg.pattern === 'dots' ? 2 : 3) : null;
  if (pat) { top.map = pat; top.color.set('#ffffff'); top.sheen = 0.14; top.needsUpdate = true; }
  const armTop = armPat ? (() => { const m = top.clone(); m.map = armPat; m.needsUpdate = true; return m; })() : top;
  const isDress = outfit === 'dress';
  const bottom = isDress ? 'skirt' : (BOTTOMS.includes(cfg.bottom) ? cfg.bottom : 'pants');
  const socks = SOCKS.includes(cfg.socks) ? cfg.socks : 'none';
  const shoeKind = SHOES.includes(cfg.shoe) ? cfg.shoe : 'sneaker';
  const isSkirtBottom = !isDress && (bottom === 'skirt' || bottom === 'pleated' || bottom === 'pencil');
  const hasSkirt = isSkirtBottom || isDress;
  const bareLeg = hasSkirt || bottom === 'shorts';
  const customLeg = bareLeg || socks !== 'none' || shoeKind !== 'sneaker';
  const dressBase = isDress ? fabric(shirtC) : pants;
  const sockM = socks !== 'none' ? plainMat(cfg.socksColor || '#F7F5EE', { roughness: 0.85 }) : null;

  const leg = (sx) => {
    if (!customLeg) {
      const hip = new THREE.Group(); hip.position.set(sx * D.hipX, D.hipY, 0); root.add(hip);
      add(hip, cap(D.legR, D.thigh - D.legR), pants, 0, -D.thigh / 2, 0);
      const knee = new THREE.Group(); knee.position.y = -D.thigh; hip.add(knee);
      add(knee, sph(D.legR * 0.96), pants);
      add(knee, new THREE.CylinderGeometry(D.legR * 0.95, D.legR * 0.98, D.shin, 18), pants, 0, -D.shin / 2, 0);
      add(knee, new THREE.CylinderGeometry(D.legR * 1.08, D.legR * 1.08, toy ? 0.05 : 0.035, 18), toy ? fabric(pantsC, 0.85) : pants, 0, -D.shin + 0.02, 0);
      const shoe = new THREE.Group(); shoe.position.set(0, -D.shin, 0.035); knee.add(shoe);
      const s = D.shoeR;
      add(shoe, sph(s, 26, 18), shoeM, 0, 0, 0.02, 0.82, 0.58, 1.32);
      add(shoe, new THREE.CylinderGeometry(s, s, 0.045, 30), soleM, 0, -s * 0.58 - 0.008, 0.02, 0.86, 1, 1.36);
      add(shoe, new RoundedBoxGeometry(s * 0.7, 0.02, s * 0.75, 2, 0.008), soleM, 0, s * 0.42, s * 0.38).rotation.x = -0.35;
      return { hip, knee };
    }
    const hip = new THREE.Group(); hip.position.set(sx * D.hipX, D.hipY, 0); root.add(hip);
    const knee = new THREE.Group(); knee.position.y = -D.thigh; hip.add(knee);
    if (!bareLeg) {
      add(hip, cap(D.legR, D.thigh - D.legR), pants, 0, -D.thigh / 2, 0);
      add(knee, sph(D.legR * 0.96), pants);
      add(knee, new THREE.CylinderGeometry(D.legR * 0.95, D.legR * 0.98, D.shin, 18), pants, 0, -D.shin / 2, 0);
      add(knee, new THREE.CylinderGeometry(D.legR * 1.08, D.legR * 1.08, toy ? 0.05 : 0.035, 18), toy ? fabric(pantsC, 0.85) : pants, 0, -D.shin + 0.02, 0);
      if (socks !== 'none') add(knee, new THREE.TorusGeometry(D.legR * 1.04, 0.014, 6, 18), sockM, 0, -D.shin + 0.04, 0).rotation.x = Math.PI / 2;
    } else {
      if (bottom === 'shorts') {
        add(hip, cap(D.legR * 1.03, D.thigh * 0.54), pants, 0, -D.thigh * 0.27, 0);
        add(hip, new THREE.TorusGeometry(D.legR * 1.03, 0.014, 6, 18), pants, 0, -D.thigh * 0.52, 0).rotation.x = Math.PI / 2;
        add(hip, cap(D.legR * 0.94, D.thigh * 0.46), skin, 0, -D.thigh * 0.74, 0);
      } else {
        add(hip, cap(D.legR * 1.01, D.thigh * 0.22), dressBase, 0, -D.thigh * 0.14, 0);
        add(hip, cap(D.legR * 0.94, D.thigh - D.legR * 0.95), skin, 0, -D.thigh * 0.54, 0);
      }
      add(knee, sph(D.legR * 0.92), skin);
      add(knee, new THREE.CylinderGeometry(D.legR * 0.9, D.legR * 0.88, D.shin, 18), skin, 0, -D.shin / 2, 0);
      if (socks === 'knee') {
        add(knee, new THREE.CylinderGeometry(D.legR * 0.94, D.legR * 0.91, D.shin * 0.86, 18), sockM, 0, -D.shin * 0.57, 0);
        add(knee, new THREE.TorusGeometry(D.legR * 0.96, 0.015, 6, 18), sockM, 0, -D.shin * 0.14, 0).rotation.x = Math.PI / 2;
      } else if (socks === 'ankle' || socks === 'ruffle') {
        add(knee, new THREE.CylinderGeometry(D.legR * 0.93, D.legR * 0.91, D.shin * 0.34, 18), sockM, 0, -D.shin * 0.83, 0);
        if (socks === 'ankle') {
          add(knee, new THREE.TorusGeometry(D.legR * 0.95, 0.015, 6, 18), sockM, 0, -D.shin * 0.67, 0).rotation.x = Math.PI / 2;
        } else {
          const rf = new THREE.TorusGeometry(D.legR * 1.04, 0.018, 8, 28);
          const rp = rf.attributes.position;
          for (let i = 0; i < rp.count; i++) {
            const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
            const a = Math.atan2(y, x);
            const wave = Math.sin(a * 8) * 0.012;
            rp.setX(i, x * (1 + wave)); rp.setY(i, y * (1 + wave)); rp.setZ(i, z + Math.cos(a * 8) * 0.008);
          }
          rf.computeVertexNormals();
          add(knee, rf, sockM, 0, -D.shin * 0.66, 0).rotation.x = Math.PI / 2;
        }
      }
    }
    const shoe = new THREE.Group(); shoe.position.set(0, -D.shin, 0.035); knee.add(shoe);
    const s = D.shoeR;
    if (shoeKind === 'maryjane') {
      const mjM = plainMat(cfg.shoes || '#1B1D22', { roughness: 0.16, metalness: 0.14 });
      const darkSoleM = plainMat('#141518', { roughness: 0.45 });
      add(shoe, sph(s * 0.94, 24, 16), mjM, 0, 0, 0.02, 0.8, 0.5, 1.28);
      add(shoe, new THREE.CylinderGeometry(s * 0.95, s * 0.97, 0.028, 26), darkSoleM, 0, -s * 0.48, 0.02, 0.82, 1, 1.3);
      add(shoe, new RoundedBoxGeometry(s * 0.72, s * 0.24, s * 0.56, 2, 0.01), darkSoleM, 0, -s * 0.58, -s * 0.62);
      add(shoe, sph(s * 0.52, 16, 12), sockM || skin, 0, s * 0.19, 0.02, 0.72, 0.3, 0.72);
      add(shoe, new THREE.TorusGeometry(s * 0.58, 0.015, 6, 18, Math.PI), mjM, 0, s * 0.2, 0.01).rotation.x = 0.22;
      add(shoe, sph(0.012, 8, 6), plainMat('#D4AF37', { metalness: 0.6, roughness: 0.25 }), sx * s * 0.52, s * 0.23, 0.02);
    } else if (shoeKind === 'loafer') {
      add(shoe, sph(s * 0.95, 24, 16), shoeM, 0, 0, 0.02, 0.78, 0.52, 1.35);
      add(shoe, new THREE.CylinderGeometry(s * 0.95, s * 0.97, 0.036, 26), soleM, 0, -s * 0.53, 0.02, 0.8, 1, 1.38);
      add(shoe, new RoundedBoxGeometry(s * 0.68, 0.022, s * 0.34, 2, 0.008), plainMat('#D4AF37', { metalness: 0.5, roughness: 0.3 }), 0, s * 0.35, s * 0.22).rotation.x = -0.15;
    } else if (shoeKind === 'heels') {
      add(shoe, sph(s * 0.9, 24, 16), shoeM, 0, 0.015, 0.02, 0.74, 0.44, 1.3).rotation.x = 0.08;
      add(shoe, new THREE.CylinderGeometry(s * 0.9, s * 0.92, 0.024, 24), soleM, 0, -s * 0.44, 0.05, 0.76, 1, 1.24);
      add(shoe, sph(s * 0.52, 16, 12), sockM || skin, 0, s * 0.2, 0.01, 0.66, 0.3, 0.68);
      add(shoe, new THREE.CylinderGeometry(0.022, 0.013, s * 0.64, 12), shoeM, 0, -s * 0.36, -s * 0.85);
    } else {
      add(shoe, sph(s, 26, 18), shoeM, 0, 0, 0.02, 0.82, 0.58, 1.32);
      add(shoe, new THREE.CylinderGeometry(s, s, 0.045, 30), soleM, 0, -s * 0.58 - 0.008, 0.02, 0.86, 1, 1.36);
      add(shoe, new RoundedBoxGeometry(s * 0.7, 0.02, s * 0.75, 2, 0.008), soleM, 0, s * 0.42, s * 0.38).rotation.x = -0.35;
    }
    return { hip, knee };
  };
  P.legL = leg(-1); P.legR = leg(1);
  const pelvisM = dressBase;
  add(root, sph(D.torso[1][0] * 0.98, 24, 16), pelvisM, 0, D.hipY, 0, 1, 0.62, 0.8);

  /* spine: everything above the hips leans together */
  const spine = new THREE.Group(); spine.position.y = D.hipY; root.add(spine); P.spine = spine;
  const prof = D.torso.map(([x, y]) => new THREE.Vector2(x, y));
  const torso = add(spine, new THREE.LatheGeometry(prof, 36), top, 0, 0, 0, 1, 1, 0.82); P.torso = torso;
  const H = D.torso[D.torso.length - 1][1], tr = D.torso[2][0];
  const rxAt = (y) => {
    const pts = D.torso;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (y <= y1 && y >= y0) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
    }
    return tr;
  };
  const neckR = R * (toy ? 0.24 : 0.18);
  const bomberTrim = outfit === 'bomber' ? plainMat(cfg.trim || '#2B2F36', { roughness: 0.78 }) : null;
  const bomberZip = outfit === 'bomber' ? plainMat('#C8CDD6', { metalness: 0.55, roughness: 0.3 }) : null;
  if (outfit === 'hoodie') {
    add(torso, new THREE.TorusGeometry(tr * 0.93, 0.026, 8, 36), topDark, 0, -0.03, 0).rotation.x = Math.PI / 2;
    add(torso, new RoundedBoxGeometry(tr * 1.0, H * 0.2, 0.05, 2, 0.02), topDark, 0, H * 0.24, rxAt(H * 0.24) + 0.01);
    add(torso, new THREE.TorusGeometry(H * 0.22, 0.062, 10, 28), topDark, 0, H * 0.94, -0.03).rotation.x = Math.PI / 2 - 0.28;
    for (const sx of [-1, 1]) add(torso, new THREE.CylinderGeometry(0.009, 0.009, H * 0.24, 6), soleM, sx * 0.045, H * 0.74, rxAt(H * 0.74) + 0.014).rotation.x = 0.25;
  } else if (outfit === 'suit') {   // a jacket over a white shirt and a tie (the director)
    const shirtW = plainMat('#F4F1EA', { roughness: 0.8 }), tieM = plainMat(cfg.tie || '#B5323A', { roughness: 0.45 });
    const cz = rxAt(H * 0.76) + 0.008;
    const v = new THREE.Shape(); v.moveTo(-tr * 0.36, 0); v.lineTo(tr * 0.36, 0); v.lineTo(0, -H * 0.46); v.closePath();
    add(torso, new THREE.ShapeGeometry(v), shirtW, 0, H * 0.97, cz).rotation.x = -0.1;
    add(torso, new THREE.TorusGeometry(H * 0.18, 0.026, 10, 28), shirtW, 0, H * 0.95, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.15;
    add(torso, new RoundedBoxGeometry(0.052, H * 0.36, 0.014, 2, 0.006), tieM, 0, H * 0.7, rxAt(H * 0.7) + 0.012).rotation.x = -0.08;
    add(torso, sph(0.026, 10, 8), tieM, 0, H * 0.9, rxAt(H * 0.9) + 0.018, 1.2, 0.9, 0.7);
    for (const sx of [-1, 1]) { const l = add(torso, new RoundedBoxGeometry(0.054, H * 0.46, 0.016, 2, 0.006), topDark, sx * tr * 0.22, H * 0.74, rxAt(H * 0.74) + 0.01); l.rotation.set(-0.08, 0, sx * 0.42); }
    for (let i = 0; i < 2; i++) add(torso, sph(0.014, 8, 6), topDark, 0, H * (0.4 - i * 0.13), rxAt(H * (0.4 - i * 0.13)) + 0.014);
    add(torso, new THREE.TorusGeometry(tr * 0.93, 0.016, 8, 36), topDark, 0, -0.03, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'polo') {
    const btnM = plainMat('#F4F1EA', { roughness: 0.7 });
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.15, H * 0.18), 0.026, 10, 28), topDark, 0, H * 0.95, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.15;
    for (const sx of [-1, 1]) {
      const c = add(torso, new RoundedBoxGeometry(0.095, 0.06, 0.018, 2, 0.007), topDark, sx * 0.055, H * 0.89, rxAt(H * 0.89) + 0.015);
      c.rotation.set(-0.5, sx * -0.35, sx * 0.58);
    }
    add(torso, new RoundedBoxGeometry(0.044, H * 0.28, 0.014, 2, 0.005), topDark, 0, H * 0.72, rxAt(H * 0.72) + 0.004).rotation.x = -0.1;
    for (let i = 0; i < 2; i++) add(torso, sph(0.011, 8, 6), btnM, 0, H * (0.79 - i * 0.11), rxAt(H * (0.79 - i * 0.11)) + 0.01);
    add(torso, new THREE.TorusGeometry(tr * 0.93, 0.018, 8, 36), topDark, 0, -0.03, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'aodai') {
    const aodaiTrim = fabric(lighten(shirtC, 0.35));
    const aodaiPanel = fabric(shirtC);
    aodaiPanel.side = THREE.DoubleSide;
    const colR = Math.max(neckR * 1.18, H * 0.17);
    add(torso, new THREE.CylinderGeometry(colR * 0.96, colR * 1.04, H * 0.11, 26), top, 0, H * 0.97, 0.008, 1, 1, 0.92);
    add(torso, new THREE.TorusGeometry(colR * 0.98, 0.012, 8, 28), aodaiTrim, 0, H * 1.015, 0.008, 1, 1, 0.92).rotation.x = Math.PI / 2;
    const cPts = [
      [0.01, H * 0.93, rxAt(H * 0.93) + 0.01],
      [-rxAt(H * 0.86) * 0.42, H * 0.86, rxAt(H * 0.86) * 0.92 + 0.01],
      [-rxAt(H * 0.76) * 0.76, H * 0.76, rxAt(H * 0.76) * 0.66 + 0.01],
      [-rxAt(H * 0.64) * 0.94, H * 0.64, rxAt(H * 0.64) * 0.34 + 0.01],
    ];
    add(torso, sweep(cPts, () => 0.01, 18, 8), aodaiTrim);
    for (const [bx, by, bz] of cPts.slice(1)) add(torso, sph(0.011, 8, 6), aodaiTrim, bx * 1.02, by, bz * 1.02);
    // Narrow front and back áo dài panels (~70° curved arc each), hanging close to legs with open side slits from waist to mid-shin
    const wHalf = D.hipX + D.legR * 1.05;
    const arcHalf = 0.61;
    const rWaist = wHalf / Math.sin(arcHalf);
    const rHem = rWaist * 1.08;
    const drop = D.thigh + D.shin * 0.52 + 0.02;
    const makePanel = (dir) => {
      const piv = new THREE.Group();
      piv.position.y = 0.02;
      spine.add(piv);
      const profP = [
        new THREE.Vector2(rWaist, 0),
        new THREE.Vector2(rWaist * 1.02, -drop * 0.25),
        new THREE.Vector2(rWaist * 1.05, -drop * 0.62),
        new THREE.Vector2(rHem, -drop),
      ];
      const sz = (D.legR + 0.015) / (rWaist * 0.92);
      const phiStart = dir > 0 ? -arcHalf : Math.PI - arcHalf;
      const m = add(piv, new THREE.LatheGeometry(profP, 18, phiStart, arcHalf * 2), aodaiPanel, 0, 0, dir * 0.025, 1, 1, sz);
      m.rotation.x = dir * -0.05;
      return piv;
    };
    P.aodaiFront = makePanel(1);
    P.aodaiBack = makePanel(-1);
  } else if (outfit === 'bomber') {
    const jProf = D.torso.slice(1).filter(([, y]) => y <= H * 0.93).map(([x, y]) => new THREE.Vector2(x * 1.085 + 0.006, y));
    jProf.unshift(new THREE.Vector2(D.torso[1][0] * 1.09 + 0.006, -0.03));
    add(torso, new THREE.LatheGeometry(jProf, 36), top);
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.24, H * 0.205), 0.045, 12, 28), bomberTrim, 0, H * 0.95, 0.008).rotation.x = Math.PI / 2 - 0.1;
    add(torso, new THREE.TorusGeometry(tr * 1.03, 0.046, 12, 36), bomberTrim, 0, -0.018, 0).rotation.x = Math.PI / 2;
    add(torso, new THREE.TorusGeometry(tr * 1.045, 0.022, 8, 36), bomberTrim, 0, 0.015, 0).rotation.x = Math.PI / 2;
    const zip = add(torso, new RoundedBoxGeometry(0.022, H * 0.87, 0.018, 1, 0.004), bomberZip, 0, H * 0.45, rxAt(H * 0.45) * 1.085 + 0.008);
    zip.rotation.x = toy ? 0.07 : -0.03;
    const sliderY = H * 0.85, sliderZ = rxAt(sliderY) * 1.085 + 0.012;
    add(torso, new RoundedBoxGeometry(0.03, 0.032, 0.022, 1, 0.005), bomberZip, 0, sliderY, sliderZ);
    add(torso, new RoundedBoxGeometry(0.018, 0.045, 0.01, 1, 0.003), bomberZip, 0, sliderY - 0.032, sliderZ + 0.012).rotation.x = 0.2;
  } else if (outfit === 'blouse') {
    const colC = /^#[0-9a-fA-F]{6}$/.test(cfg.collar) ? cfg.collar : '#1E1E22';
    const colM = plainMat(colC, { roughness: isDarkColor(colC) ? 0.45 : 0.6 });
    const laceM = plainMat('#FFFFFF', { roughness: 0.72 }), btnM = plainMat('#FFFFFF', { roughness: 0.35 });
    const ny = H * 0.94, nR = Math.max(neckR * 1.15, rxAt(ny) * 0.92);
    add(torso, new THREE.TorusGeometry(nR, 0.017, 8, 28), colM, 0, H * 0.955, 0.008).rotation.x = Math.PI / 2 - 0.14;
    // Flat rounded Peter Pan collar flaps with thin white lace scalloped beads
    const cy = H * 0.895, crx = rxAt(cy);
    for (const sx of [-1, 1]) {
      const flap = add(torso, sph(0.068, 18, 12), colM, sx * 0.066, cy, crx * 0.92, 1.32, 0.22, 1.02);
      flap.rotation.set(0.55, sx * -0.45, sx * -0.24);
      for (let b = 0; b < 6; b++) {
        const ba = -0.3 + b * 0.34;
        add(flap, sph(0.011, 8, 6), laceM, sx * Math.sin(ba) * 0.062, 0, Math.cos(ba) * 0.062);
      }
    }
    // Small bow at the front of the collar in the collar colour
    const bowY = H * 0.875, bowZ = rxAt(bowY) + 0.016;
    add(torso, sph(0.017, 10, 8), colM, 0, bowY, bowZ);
    for (const sx of [-1, 1]) {
      const wing = add(torso, new RoundedBoxGeometry(0.046, 0.024, 0.016, 2, 0.006), colM, sx * 0.032, bowY, bowZ - 0.002);
      wing.rotation.z = sx * -0.22;
      add(torso, new RoundedBoxGeometry(0.018, H * 0.13, 0.009, 1, 0.003), colM, sx * 0.02, H * 0.78, rxAt(H * 0.79) + 0.014).rotation.set(-0.08, 0, sx * 0.16);
    }
    // Small front buttons directly on the blouse fabric (no placket bar so pattern dots remain unbroken)
    for (let i = 0; i < 4; i++) {
      const by = H * (0.72 - i * 0.15);
      add(torso, sph(0.01, 8, 6), btnM, 0, by, rxAt(by) + 0.009);
    }
    // Short flared smooth peplum frill below the waist, safely clear of the skirt waistband
    const pepM = top.clone();
    pepM.side = THREE.DoubleSide;
    if (pat) {
      const pepPat = patternTex(cfg.pattern, shirtC, cfg.patternColor, cfg.pattern === 'dots' ? 8 : 10, 0.5);
      if (pepPat) { pepM.map = pepPat; pepM.needsUpdate = true; }
    }
    const pTopY = 0.034, pBotY = -0.01, pH = pTopY - pBotY;
    const pTop = Math.max(rxAt(pTopY), D.torso[1][0] * 1.04) + 0.008;
    const pBot = pTop + 0.017;
    const pMid = (pTop + pBot) * 0.5 + 0.002;
    const pGeo = new THREE.LatheGeometry([
      new THREE.Vector2(pTop, pTopY),
      new THREE.Vector2(pMid, (pTopY + pBotY) * 0.5),
      new THREE.Vector2(pBot, pBotY),
    ], 96);
    const pPos = pGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i), y = pPos.getY(i), z = pPos.getZ(i);
      const u = Math.min(1, Math.max(0, (pTopY - y) / pH));
      const t = u * u * (3 - 2 * u);
      const r = 1 + (0.0038 / pBot) * t * Math.sin(Math.atan2(x, z) * 8);
      pPos.setX(i, x * r); pPos.setZ(i, z * r);
    }
    pGeo.computeVertexNormals();
    P.peplums = [add(spine, pGeo, pepM, 0, 0, 0, 1, 1, 0.855)];
  } else if (outfit === 'dress') {
    const trimM = plainMat(cfg.trim || darken(shirtC, 0.68), { roughness: 0.55 }), btnM = plainMat('#F7F5EE', { roughness: 0.6 });
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.18, H * 0.19), 0.022, 10, 28), btnM, 0, H * 0.95, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.12;
    add(torso, new THREE.TorusGeometry(rxAt(0.03) * 1.02, 0.015, 8, 36), trimM, 0, 0.03, 0).rotation.x = Math.PI / 2;
    add(torso, new RoundedBoxGeometry(0.036, 0.024, 0.014, 1, 0.004), plainMat('#D4AF37', { metalness: 0.6, roughness: 0.3 }), 0, 0.03, rxAt(0.03) * 1.02 + 0.012);
  } else if (outfit === 'office') {
    const innerM = plainMat('#F6F4EF', { roughness: 0.8 }), btnM = plainMat('#2B2F36', { roughness: 0.45 });
    const jProf = D.torso.slice(1).filter(([, y]) => y <= H * 0.92).map(([x, y]) => new THREE.Vector2(x * 1.05 + 0.004, y));
    jProf.unshift(new THREE.Vector2(D.torso[1][0] * 1.05 + 0.004, -0.02));
    add(torso, new THREE.LatheGeometry(jProf, 34, 0.28, Math.PI * 2 - 0.56), top);
    const v = new THREE.Shape(); v.moveTo(-tr * 0.32, 0); v.lineTo(tr * 0.32, 0); v.lineTo(0, -H * 0.44); v.closePath();
    add(torso, new THREE.ShapeGeometry(v), innerM, 0, H * 0.96, rxAt(H * 0.8) + 0.01).rotation.x = -0.1;
    add(torso, new THREE.TorusGeometry(H * 0.18, 0.024, 10, 28), topDark, 0, H * 0.95, 0.008, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.14;
    for (const sx of [-1, 1]) {
      const lp = add(torso, new RoundedBoxGeometry(0.048, H * 0.42, 0.016, 2, 0.006), topDark, sx * tr * 0.21, H * 0.72, rxAt(H * 0.72) + 0.018);
      lp.rotation.set(-0.08, sx * 0.15, sx * 0.36);
      add(torso, new RoundedBoxGeometry(0.075, 0.016, 0.016, 1, 0.004), topDark, sx * tr * 0.45, H * 0.2, rxAt(H * 0.2) + 0.015).rotation.y = sx * 0.3;
      add(torso, sph(0.012, 8, 6), btnM, sx * tr * 0.16, H * 0.36, rxAt(H * 0.36) + 0.02);
    }
    add(torso, new THREE.TorusGeometry(tr * 1.0, 0.016, 8, 36), topDark, 0, -0.02, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'tshirt') {
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.18, H * 0.175), 0.024, 10, 28), topDark, 0, H * 0.955, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.15;
    add(torso, new RoundedBoxGeometry(0.068, 0.075, 0.012, 2, 0.004), topDark, tr * 0.38, H * 0.66, rxAt(H * 0.66) + 0.008).rotation.y = 0.28;
    add(torso, new THREE.TorusGeometry(tr * 0.93, 0.016, 8, 36), topDark, 0, -0.03, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'sweater') {
    add(torso, new THREE.CylinderGeometry(Math.max(neckR * 1.15, H * 0.17), Math.max(neckR * 1.24, H * 0.19), H * 0.11, 26), topDark, 0, H * 0.97, 0.008, 1, 1, 0.92);
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.18, H * 0.175), 0.028, 10, 28), topDark, 0, H * 1.0, 0.008, 1, 1, 0.92).rotation.x = Math.PI / 2 - 0.1;
    add(torso, new THREE.TorusGeometry(tr * 0.97, 0.032, 10, 36), topDark, 0, -0.02, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'denim') {
    const innerM = plainMat('#F6F4EF', { roughness: 0.85 }), brassM = plainMat('#D4A359', { metalness: 0.55, roughness: 0.35 });
    const jProf = D.torso.slice(1).filter(([, y]) => y <= H * 0.92).map(([x, y]) => new THREE.Vector2(x * 1.06 + 0.005, y));
    jProf.unshift(new THREE.Vector2(D.torso[1][0] * 1.06 + 0.005, -0.02));
    add(torso, new THREE.LatheGeometry(jProf, 34, 0.22, Math.PI * 2 - 0.44), top);
    const v = new THREE.Shape(); v.moveTo(-tr * 0.28, 0); v.lineTo(tr * 0.28, 0); v.lineTo(0, -H * 0.32); v.closePath();
    add(torso, new THREE.ShapeGeometry(v), innerM, 0, H * 0.96, rxAt(H * 0.84) + 0.01).rotation.x = -0.1;
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.18, H * 0.19), 0.028, 10, 28), topDark, 0, H * 0.95, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.15;
    for (const sx of [-1, 1]) {
      const col = add(torso, new RoundedBoxGeometry(0.088, 0.06, 0.018, 2, 0.006), topDark, sx * 0.06, H * 0.88, rxAt(H * 0.88) + 0.018);
      col.rotation.set(-0.45, sx * -0.3, sx * 0.52);
      const pk = add(torso, new RoundedBoxGeometry(0.072, 0.068, 0.016, 2, 0.005), topDark, sx * tr * 0.42, H * 0.58, rxAt(H * 0.58) + 0.02);
      pk.rotation.y = sx * 0.35;
      add(torso, sph(0.009, 8, 6), brassM, sx * tr * 0.42, H * 0.61, rxAt(H * 0.61) + 0.032);
    }
    for (let i = 0; i < 4; i++) {
      const by = H * (0.64 - i * 0.16);
      add(torso, sph(0.012, 8, 6), brassM, tr * 0.14, by, rxAt(by) + 0.02);
    }
    add(torso, new THREE.TorusGeometry(tr * 1.01, 0.022, 8, 36), topDark, 0, -0.02, 0).rotation.x = Math.PI / 2;
  } else if (outfit === 'cardigan') {
    const innerM = plainMat('#F8F5EE', { roughness: 0.82 }), btnM = plainMat('#5C3A28', { roughness: 0.4 });
    const jProf = D.torso.slice(1).filter(([, y]) => y <= H * 0.92).map(([x, y]) => new THREE.Vector2(x * 1.055 + 0.004, y));
    jProf.unshift(new THREE.Vector2(D.torso[1][0] * 1.055 + 0.004, -0.025));
    add(torso, new THREE.LatheGeometry(jProf, 34, 0.3, Math.PI * 2 - 0.6), top);
    const v = new THREE.Shape(); v.moveTo(-tr * 0.34, 0); v.lineTo(tr * 0.34, 0); v.lineTo(0, -H * 0.52); v.closePath();
    add(torso, new THREE.ShapeGeometry(v), innerM, 0, H * 0.96, rxAt(H * 0.78) + 0.01).rotation.x = -0.1;
    add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.15, H * 0.18), 0.022, 10, 28), innerM, 0, H * 0.955, 0.008, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.12;
    for (const sx of [-1, 1]) {
      const pl = add(torso, new RoundedBoxGeometry(0.036, H * 0.62, 0.014, 2, 0.005), topDark, sx * tr * 0.16, H * 0.44, rxAt(H * 0.44) + 0.016);
      pl.rotation.set(-0.05, sx * 0.12, sx * 0.18);
    }
    for (let i = 0; i < 3; i++) {
      const by = H * (0.42 - i * 0.14);
      add(torso, sph(0.011, 8, 6), btnM, 0, by, rxAt(by) + 0.02);
    }
    add(torso, new THREE.TorusGeometry(tr * 1.0, 0.024, 8, 36), topDark, 0, -0.022, 0).rotation.x = Math.PI / 2;
  } else {
    const collarM = plainMat('#F4F1EA', { roughness: 0.8 });
    add(torso, new THREE.TorusGeometry(H * 0.18, 0.028, 10, 28), collarM, 0, H * 0.95, 0.01, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.15;
    for (const sx of [-1, 1]) { const c = add(torso, new RoundedBoxGeometry(0.1, 0.07, 0.02, 2, 0.008), collarM, sx * 0.05, H * 0.88, H * 0.3); c.rotation.set(-0.45, sx * -0.35, sx * 0.55); }
    add(torso, new RoundedBoxGeometry(0.045, H * 0.4, 0.012, 2, 0.005), topDark, 0, H * 0.62, tr * 0.88).rotation.x = -0.1;
    for (let i = 0; i < 3; i++) add(torso, sph(0.011, 8, 6), collarM, 0, H * (0.78 - i * 0.12), tr * 0.9);
    add(torso, new THREE.TorusGeometry(tr * 0.93, 0.016, 8, 36), topDark, 0, -0.03, 0).rotation.x = Math.PI / 2;
    if (outfit === 'apron') {
      const apM = fabric(cfg.apron || '#C9A27E');
      apM.side = THREE.DoubleSide;
      const apDark = fabric(cfg.apron || '#C9A27E', 0.78);
      // Curved bib following the torso chest profile
      const bibProf = D.torso.slice(1).filter(([, y]) => y >= 0.02 && y <= H * 0.72).map(([x, y]) => new THREE.Vector2(x + 0.014, y));
      if (!bibProf.length || bibProf[0].y > 0.02) bibProf.unshift(new THREE.Vector2(rxAt(0.02) + 0.014, 0.02));
      bibProf.push(new THREE.Vector2(rxAt(H * 0.72) + 0.014, H * 0.72));
      add(torso, new THREE.LatheGeometry(bibProf, 18, -0.58, 1.16), apM);
      // Curved pocket hugging the lower bib
      const pktProf = [
        new THREE.Vector2(rxAt(H * 0.12) + 0.022, H * 0.12),
        new THREE.Vector2(rxAt(H * 0.22) + 0.022, H * 0.22),
        new THREE.Vector2(rxAt(H * 0.32) + 0.022, H * 0.32),
      ];
      add(torso, new THREE.LatheGeometry(pktProf, 14, -0.36, 0.72), apDark);
      add(torso, new THREE.TorusGeometry(Math.max(neckR * 1.25, H * 0.23), 0.013, 6, 24, Math.PI * 1.2), apDark, 0, H * 0.84, -0.01).rotation.set(Math.PI / 2 - 0.55, 0, Math.PI * 0.9);
      add(torso, new THREE.TorusGeometry(tr * 0.97, 0.016, 8, 36), apDark, 0, 0.03, 0).rotation.x = Math.PI / 2;
      const backZ = -(rxAt(0.03) + 0.02);
      add(torso, sph(0.022, 10, 8), apDark, 0, 0.03, backZ);
      for (const sx of [-1, 1]) add(torso, cap(0.012, H * 0.26), apDark, sx * 0.035, -H * 0.1, backZ - 0.012).rotation.set(0.15, 0, sx * 0.22);
      // Partial ~140° front hip-hugging apron skirt to mid-thigh within ~0.015 of pants surface, <= 10% flare
      const skTop = D.torso[1][0] + 0.015, skBot = skTop * 1.07;
      const skProf = [
        new THREE.Vector2(skTop, 0.03),
        new THREE.Vector2(skTop * 1.03, -D.thigh * 0.3),
        new THREE.Vector2(skBot, -D.thigh * 0.62),
      ];
      add(spine, new THREE.LatheGeometry(skProf, 22, -1.22, 2.44), apM, 0, 0, 0, 1, 1, 0.82);
    }
  }
  add(spine, new THREE.CylinderGeometry(R * (toy ? 0.22 : 0.16), R * (toy ? 0.24 : 0.18), D.neck + 0.08, 14), skin, 0, H + D.neck / 2 - 0.02, 0);

  if (hasSkirt) {
    const cut = isDress ? 'dress' : bottom;
    const skMat = isDress ? (() => {
      const m = top.clone();
      m.side = THREE.DoubleSide;
      if (pat) {
        const skPat = patternTex(cfg.pattern, shirtC, cfg.patternColor, cfg.pattern === 'dots' ? 5 : 6, 2);
        if (skPat) { m.map = skPat; m.needsUpdate = true; }
      }
      return m;
    })() : fabric(pantsC);
    if (!isDress) skMat.side = THREE.DoubleSide;
    const skTop = D.torso[1][0] * 1.02;
    const skBot = cut === 'pencil' ? D.torso[1][0] * 0.96 : (cut === 'pleated' || cut === 'dress') ? skTop * 1.56 : skTop * 1.64;
    const drop = cut === 'pencil' ? D.thigh * 0.96 + (toy ? 0.02 : 0.03) : cut === 'pleated' ? D.thigh * 0.8 : cut === 'dress' ? D.thigh + (toy ? 0.02 : 0.03) : D.thigh * 0.78 + (toy ? 0.015 : 0.02);
    if (!isDress) {
      add(torso, new THREE.TorusGeometry(D.torso[1][0] * 0.98, 0.018, 8, 34), fabric(darken(pantsC, 0.72), 0.7), 0, 0.015, 0).rotation.x = Math.PI / 2;
    }
    const arcHalf = Math.PI * 0.56;
    const makeSkirtPanel = (dir) => {
      const piv = new THREE.Group();
      piv.position.y = 0.02;
      spine.add(piv);
      const profS = cut === 'pencil'
        ? [new THREE.Vector2(skTop, 0), new THREE.Vector2(skTop * 1.05, -drop * 0.32), new THREE.Vector2(skBot, -drop)]
        : [new THREE.Vector2(skTop, 0), new THREE.Vector2((skTop + skBot) * 0.5, -drop * 0.48), new THREE.Vector2(skBot, -drop)];
      const phiStart = dir > 0 ? -arcHalf : Math.PI - arcHalf;
      const geo = new THREE.LatheGeometry(profS, cut === 'pleated' ? 40 : 24, phiStart, arcHalf * 2);
      if (cut === 'pleated') {
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const t = Math.min(1, Math.max(0, -y / drop));
          const pleat = 1 + 0.055 * t * Math.cos(Math.atan2(x, z) * 16);
          pos.setX(i, x * pleat); pos.setZ(i, z * pleat);
        }
        geo.computeVertexNormals();
      }
      add(piv, geo, skMat, 0, 0, 0, dir > 0 ? 1.006 : 1, 1, dir > 0 ? 0.846 : 0.84);
      return piv;
    };
    P.skirtFront = makeSkirtPanel(1);
    P.skirtBack = makeSkirtPanel(-1);
    P.skirtWalk = cut === 'pencil' ? 0.25 : 0.35;
    P.skirtSitFront = cut === 'pencil' ? (toy ? 1.32 : 1.36) : cut === 'dress' ? (toy ? 0.94 : 1.14) : (toy ? 0.72 : 0.96);
    P.skirtSitBack = 0.58;
    P.skirtSitZ = cut === 'pencil' ? 0.065 : 0.05;
    P.skirtBackSquash = (cut === 'pencil' || cut === 'dress') ? (toy ? 0.44 : 0.36) : (toy ? 0.55 : 0.44);

    // Dedicated seated skirt geometry (toggled in applyChibiPose when both hips bend forward past ~50°)
    P.skirtMat = skMat;
    P.skirtSit = [];
    const addSeated = (parent, geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
      const m = add(parent, geo, skMat, x, y, z, sx, sy, sz);
      m.visible = false;
      P.skirtSit.push(m);
      return m;
    };
    const seatR = Math.max(skTop * 1.08, D.hipX + D.legR * 1.12, D.torso[2][0] * 1.04);
    const seatProf = [
      new THREE.Vector2(0, -D.legR * 0.94),
      new THREE.Vector2(seatR * 0.84, -D.legR * 0.82),
      new THREE.Vector2(seatR, -D.legR * 0.35),
      new THREE.Vector2(seatR * 1.01, 0.005),
      new THREE.Vector2(skTop * 1.04, 0.048),
      new THREE.Vector2(0, 0.048),
    ];
    addSeated(root, new THREE.LatheGeometry(seatProf, 32), 0, D.hipY, 0, 1, 1, 0.86);

    const sleeveLen = D.thigh + D.legR * (cut === 'pencil' || cut === 'dress' ? 0.52 : 0.44);
    const rSlTop = D.legR * 1.14;
    const rSlHem = cut === 'pencil' ? D.legR * 1.04 : D.legR * 1.18;
    const slTopY = D.legR * 0.55;
    const slBotY = -sleeveLen;
    for (const L of [P.legL, P.legR]) {
      const slProf = [
        new THREE.Vector2(0, slTopY),
        new THREE.Vector2(rSlTop, slTopY * 0.58),
        new THREE.Vector2((rSlTop + rSlHem) * 0.5, (slTopY + slBotY) * 0.5),
        new THREE.Vector2(rSlHem, slBotY),
        new THREE.Vector2(D.legR * 0.94, slBotY + 0.015),
      ];
      const slGeo = new THREE.LatheGeometry(slProf, cut === 'pleated' ? 32 : 22);
      const sp = slGeo.attributes.position;
      const flatZ = cut === 'pencil' ? 0.86 : 0.80;
      for (let i = 0; i < sp.count; i++) {
        let lx = sp.getX(i), ly = sp.getY(i), lz = sp.getZ(i);
        if (cut === 'pleated' && lz > 0) {   // no pleats under the thigh: they would sink into the seat
          const t = Math.min(1, Math.max(0, (slTopY - ly) / (slTopY - slBotY)));
          const fl = 1 + 0.045 * t * Math.cos(Math.atan2(lx, lz) * 14);
          lx *= fl; lz *= fl;
        }
        sp.setX(i, lx);
        sp.setZ(i, lz < 0 ? lz * flatZ : lz * 1.06);
      }
      slGeo.computeVertexNormals();
      addSeated(L.hip, slGeo);
    }

    const bridge = new THREE.Group();
    bridge.position.set(0, D.hipY, 0);
    root.add(bridge);
    P.skirtBridge = bridge;
    addSeated(bridge, skirtBridgeGeo(D, seatR, sleeveLen, cut));
  }

  /* arms: shoulder -> elbow -> mitten hand with a thumb */
  const shortSleeve = outfit === 'polo' || outfit === 'tshirt' || outfit === 'dress' || outfit === 'blouse';
  const armScale = outfit === 'bomber' ? 1.15 : outfit === 'sweater' || outfit === 'cardigan' ? 1.05 : outfit === 'denim' ? 1.1 : 1;
  const arm = (sx) => {
    const s = new THREE.Group(); s.position.set(sx * D.shX, D.shY, 0); spine.add(s);
    if (outfit === 'blouse') {
      const puffR = D.armR * 1.52;
      add(s, sph(puffR, 22, 16), armTop, sx * D.armR * 0.08, -D.upper * 0.28, 0, 1.04, 1.24, 1.04);
      add(s, new THREE.CylinderGeometry(D.armR * 1.08, D.armR * 1.08, 0.022, 16), armTop, 0, -D.upper * 0.68, 0);
      add(s, new THREE.TorusGeometry(D.armR * 1.05, 0.011, 6, 18), plainMat('#FFFFFF', { roughness: 0.7 }), 0, -D.upper * 0.72, 0).rotation.x = Math.PI / 2;
      add(s, cap(D.armR * 0.92, D.upper * 0.34), skin, 0, -D.upper * 0.84, 0);
    } else {
      add(s, sph(D.armR * 1.08 * armScale), armTop);
      add(s, cap(D.armR * armScale, D.upper - D.armR), armTop, 0, -D.upper / 2, 0);
      if (shortSleeve) {
        add(s, new THREE.CylinderGeometry(D.armR * 1.1, D.armR * 1.1, 0.035, 16), topDark, 0, -D.upper + 0.025, 0);
      }
    }
    if (outfit === 'bomber' && sx === -1) {
      add(s, new RoundedBoxGeometry(0.024, D.upper * 0.36, D.armR * 0.95, 2, 0.006), bomberTrim, sx * D.armR * (armScale + 0.04), -D.upper * 0.46, 0);
      add(s, new RoundedBoxGeometry(0.01, D.upper * 0.28, 0.012, 1, 0.003), bomberZip, sx * D.armR * (armScale + 0.13), -D.upper * 0.46, 0.012);
    }
    const el = new THREE.Group(); el.position.y = -D.upper; s.add(el);
    const foreMat = shortSleeve ? skin : armTop;
    add(el, sph(D.armR * 0.96 * armScale), foreMat);
    add(el, cap(D.armR * 0.93 * armScale, D.fore - D.armR * 1.4), foreMat, 0, -D.fore / 2 + 0.01, 0);
    if (!shortSleeve) {
      const isBomber = outfit === 'bomber';
      const cuffMat = isBomber ? bomberTrim : outfit === 'aodai' ? top : topDark;
      const cuffR = isBomber ? D.armR * 1.24 : D.armR * 1.06 * armScale;
      const cuffH = isBomber ? 0.068 : 0.045;
      add(el, new THREE.CylinderGeometry(cuffR, cuffR, cuffH, 16), cuffMat, 0, -D.fore + cuffH * 0.52, 0);
    }
    const hand = new THREE.Group(); hand.position.y = -D.fore - D.handR * 0.55; el.add(hand);
    add(hand, sph(D.handR), skin, 0, 0, 0, 0.9, 1.05, 0.78);
    add(hand, cap(D.handR * 0.3, D.handR * 0.5), skin, -sx * D.handR * 0.72, D.handR * 0.2, D.handR * 0.35).rotation.z = sx * 0.5;
    return { sh: s, el, hand };
  };
  P.armL = arm(-1); P.armR = arm(1);

  const handbag = HANDBAGS.includes(cfg.handbag) ? cfg.handbag : 'none';
  if (handbag !== 'none') {
    const bagC = cfg.handbagColor || '#1C1D22';
    const hbM = plainMat(bagC, { roughness: 0.42, metalness: 0.08 });
    const hwM = plainMat('#D6B25E', { roughness: 0.25, metalness: 0.65 });
    const hx = D.torso[1][0] + 0.055;
    if (handbag === 'crescent') {
      const bag = add(spine, new THREE.TorusGeometry(0.105, 0.038, 12, 22, Math.PI * 0.85), hbM, hx, 0.04, -0.02, 1.0, 0.82, 0.45);
      bag.rotation.set(0.1, Math.PI / 2, Math.PI * 1.075);
      add(spine, sph(0.012, 8, 6), hwM, hx + 0.01, 0.095, 0.065);
      add(spine, sph(0.012, 8, 6), hwM, hx + 0.01, 0.095, -0.095);
      const shPt = [-D.torso[Math.min(6, D.torso.length - 2)][0] * 0.58, H * 0.96, 0];
      const fPts = [shPt, [-0.04, H * 0.72, rxAt(H * 0.72) * 0.84 + 0.016], [tr * 0.46, H * 0.36, rxAt(H * 0.36) * 0.84 + 0.016], [hx, 0.1, 0.065]];
      const bPts = [shPt, [-0.04, H * 0.72, -(rxAt(H * 0.72) * 0.84 + 0.016)], [tr * 0.46, H * 0.36, -(rxAt(H * 0.36) * 0.84 + 0.016)], [hx, 0.1, -0.095]];
      add(spine, sweep(fPts, () => 0.011, 20, 6), hbM);
      add(spine, sweep(bPts, () => 0.011, 20, 6), hbM);
    } else if (handbag === 'tote') {
      add(spine, new RoundedBoxGeometry(0.08, 0.15, 0.17, 2, 0.018), hbM, hx + 0.01, 0.02, -0.02);
      add(spine, new RoundedBoxGeometry(0.084, 0.016, 0.174, 1, 0.004), plainMat(darken(bagC, 0.7), { roughness: 0.5 }), hx + 0.01, 0.082, -0.02);
      add(spine, sph(0.013, 8, 6), hwM, hx + 0.052, 0.055, -0.02);
      for (const sz of [-0.045, 0.045]) {
        add(spine, sweep([[D.shX * 0.65, H * 0.94, sz * 0.5], [hx + 0.01, H * 0.48, sz], [hx + 0.01, 0.09, sz - 0.02]], () => 0.009, 14, 6), hbM);
      }
    }
  }

  /* head */
  const head = new THREE.Group(); head.position.y = D.headY; spine.add(head); P.head = head;
  // Sculpted skull: cheeks fill out below the eyes and the front of the lower face pushes forward; the pixar look
  // also tapers into a soft chin. surf() returns the face depth at (x, y) on that same shape.
  const cheek = toy ? 0.1 : 0.06, front = toy ? 0.07 : 0.06, chin = toy ? 0.05 : 0.2;
  const shapeX = (t) => { const lo = Math.max(0, -t); return 1 + cheek * Math.sin(Math.PI * Math.min(1, lo * 1.4)) - chin * lo ** 3; };
  const shapeZ = (t) => 1 + front * Math.sin(Math.PI * Math.max(0, -t));
  const skull = new THREE.SphereGeometry(R, 56, 40), sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const t = sp.getY(i) / R;
    sp.setX(i, sp.getX(i) * D.sx * shapeX(t)); sp.setY(i, sp.getY(i) * D.sy);
    sp.setZ(i, sp.getZ(i) * D.sz * (sp.getZ(i) > 0 ? shapeZ(t) : 1));
  }
  skull.computeVertexNormals();
  add(head, skull, skin);
  const surf = (x, y) => { const t = y / (R * D.sy); return R * D.sz * shapeZ(t) * Math.sqrt(Math.max(0, 1 - (x / (R * D.sx * shapeX(t))) ** 2 - t ** 2)); };
  const earM = new THREE.MeshPhysicalMaterial({ color: darken(skinC, 0.94), roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#FF9E80') });
  for (const sx of [-1, 1]) {
    const ex = sx * R * D.sx * 0.97;
    add(head, sph(R * (toy ? 0.17 : 0.2), 16, 12), skin, ex, -R * 0.1, -R * 0.02, 0.45, 1, 0.75);
    if (!toy) add(head, sph(R * 0.12, 12, 10), earM, ex + sx * R * 0.05, -R * 0.1, -R * 0.0, 0.3, 0.8, 0.55);
  }
  const lashM = plainMat('#2A1D18', { roughness: 0.5 });
  const browM = plainMat(darken(hairC, 0.8), { roughness: 0.6 });
  const iris = plainMat(cfg.iris || IRIS[seed % IRIS.length], { roughness: 0.25 });
  const browR_toy = R * (gender === 'male' ? 0.022 : gender === 'female' ? 0.014 : 0.017);
  const browR_px = R * (gender === 'male' ? 0.042 : gender === 'female' ? 0.026 : 0.032);
  const lashR_px = gender === 'female' ? 0.014 : gender === 'male' ? 0.0085 : 0.011;
  for (const sx of [-1, 1]) {
    if (toy) {
      const x = sx * R * 0.37, y = -R * 0.1;
      const eye = new THREE.Group(); eye.position.set(x, y, surf(x, y) - R * 0.02); eye.rotation.y = sx * 0.36; head.add(eye);
      const ball = new THREE.Group(); eye.add(ball);
      add(ball, sph(R * 0.12, 22, 16), plainMat('#2B1D18', { roughness: 0.25 }), 0, 0, 0, 0.84, 1.12, 0.42);
      add(ball, sph(R * 0.042, 10, 8), white, -R * 0.03, R * 0.05, R * 0.04, 1, 1, 0.4);
      add(ball, sph(R * 0.02, 8, 6), white, R * 0.035, -R * 0.045, R * 0.042, 1, 1, 0.4);
      let lash = null;
      if (gender === 'female') {
        lash = add(eye, new THREE.TorusGeometry(R * 0.125, R * 0.014, 5, 16, Math.PI), lashM, 0, R * 0.01, R * 0.042, 0.86, 1.08, 0.7);
        add(lash, cap(R * 0.011, R * 0.045), lashM, sx * R * 0.115, R * 0.025, 0).rotation.z = sx * -1.05;
      }
      P.blink.push({ ball, lash });
      const bx = sx * R * 0.37, by = R * 0.11;
      const brow = add(head, new THREE.TorusGeometry(R * 0.08, browR_toy, 6, 14, Math.PI * 0.6), browM, bx, by, surf(bx, by) - R * 0.01);
      brow.rotation.set(0, sx * 0.36, Math.PI * 0.2);
    } else {
      const x = sx * R * 0.35, y = -R * 0.06, e = R * 0.21, k = e / 0.068;
      const eye = new THREE.Group(); eye.position.set(x, y, surf(x, y) + R * 0.02 - e * 0.55); eye.rotation.y = sx * 0.32; head.add(eye);
      const ball = new THREE.Group(); eye.add(ball);
      add(ball, sph(e, 26, 18), plainMat('#FBFAF7', { roughness: 0.3 }), 0, 0, 0, 1, 1.06, 0.55);
      add(ball, sph(0.052 * k, 22, 16), plainMat('#1E1612', { roughness: 0.3 }), 0, -0.004 * k, 0.021 * k, 1, 1.06, 0.3);
      add(ball, sph(0.048 * k, 22, 16), iris, 0, -0.004 * k, 0.025 * k, 1, 1.06, 0.3);
      add(ball, sph(0.03 * k, 16, 12), plainMat(lighten(iris.color, 0.35), { roughness: 0.3 }), 0, -0.026 * k, 0.031 * k, 1.2, 0.6, 0.25);
      add(ball, sph(0.025 * k, 14, 10), plainMat('#14100E', { roughness: 0.2 }), 0, -0.006 * k, 0.035 * k, 1, 1.05, 0.3);
      add(ball, sph(0.014 * k, 8, 6), white, -0.016 * k, 0.022 * k, 0.042 * k, 1, 1, 0.4);
      add(ball, sph(0.007 * k, 8, 6), white, 0.014 * k, -0.02 * k, 0.041 * k, 1, 1, 0.4);
      const lash = add(eye, new THREE.TorusGeometry(0.07 * k, lashR_px * k, 6, 28, Math.PI), lashM, 0, 0, 0.012 * k, 1, 1.06, 0.7);
      if (gender !== 'male') {
        add(lash, cap((gender === 'female' ? 0.01 : 0.008) * k, (gender === 'female' ? 0.044 : 0.03) * k), lashM, sx * 0.075 * k, 0.012 * k, 0).rotation.z = sx * -1.0;
      }
      if (gender === 'female') {
        add(lash, cap(0.007 * k, 0.028 * k), lashM, sx * 0.066 * k, 0.034 * k, 0).rotation.z = sx * -0.75;
      }
      add(eye, new THREE.TorusGeometry(0.068 * k, 0.0035 * k, 5, 20, Math.PI * 0.7), plainMat(darken(skinC, 0.86), { roughness: 0.6 }), 0, 0.022 * k, 0.014 * k, 1, 1.06, 0.7).rotation.z = Math.PI * 0.15;
      P.blink.push({ ball, lash });
      const bx = sx * R * 0.35, by = R * 0.21;
      const brow = add(head, new THREE.TorusGeometry(R * 0.17, browR_px, 8, 16, Math.PI * 0.6), browM, bx, by - R * 0.1, surf(bx, by) - R * 0.03);
      brow.rotation.set(0, sx * 0.32, Math.PI * 0.2);
    }
  }
  const noseY = toy ? -R * 0.25 : -R * 0.24;
  add(head, sph(R * (toy ? 0.055 : 0.08), 14, 10), plainMat(darken(skinC, 0.95), { roughness: 0.5 }), 0, noseY, surf(0, noseY) - R * 0.01, 1.1, 0.85, 0.8);
  const mY = toy ? -R * 0.38 : -R * 0.42;
  const lipColor = gender === 'female' ? (toy ? '#C95A6B' : '#D66D7C') : gender === 'male' ? (toy ? '#98443C' : '#A64D45') : (toy ? '#A9483F' : '#B9544B');
  const lipM = plainMat(lipColor, { roughness: 0.45 });
  const smile = add(head, new THREE.TorusGeometry(R * (toy ? 0.07 : 0.09), R * (toy ? 0.017 : 0.024), 6, 18, Math.PI), lipM, 0, mY + R * 0.04, surf(0, mY) - R * 0.005);
  smile.rotation.z = Math.PI; P.mouthSmile = smile;
  const o = add(head, sph(R * 0.07, 12, 10), plainMat('#6E2B26'), 0, mY, surf(0, mY) - R * 0.01, 0.9, 1.1, 0.4); o.visible = false; P.mouthO = o;
  const blushOpacity = gender === 'female' ? (toy ? 0.48 : 0.36) : gender === 'male' ? (toy ? 0.22 : 0.16) : (toy ? 0.42 : 0.3);
  const blushM = new THREE.MeshBasicMaterial({ color: '#FF8E8E', transparent: true, opacity: blushOpacity, depthWrite: false });
  for (const sx of [-1, 1]) {
    const bx = sx * R * 0.52, by = -R * 0.27;
    const b = new THREE.Mesh(sph(R * 0.14, 14, 10), blushM); b.scale.set(1.5, 0.75, 0.3); b.position.set(bx, by, surf(bx, by) + R * 0.02); b.rotation.y = sx * 0.55; head.add(b);
  }

  /* hair: one sculpted shell plus tails, buns, spikes and a stray strand */
  const style = HAIR[cfg.style] ? cfg.style : 'plain', Hs = HAIR[style];
  const line = toy ? [Hs.line[0] + 0.2, Hs.line[1] + 0.06, Hs.line[2]] : Hs.line;
  const shellOpts = toy
    ? { ...Hs, line, locks: Math.round(Hs.locks * 0.75), bulge: Hs.bulge ?? 0.055, round: Hs.round ?? 0.7, tip: Hs.tip ?? 0.12, twist: Hs.twist ?? 0.55 }
    : { ...Hs, line, bulge: Hs.bulge ?? 0.035, round: Hs.round ?? 1.3, tip: Hs.tip ?? 0.17, twist: Hs.twist ?? 0.35 };
  const HR = R * (style === 'buzz' ? (toy ? 1.04 : 1.05) : (toy ? 1.1 : 1.12));
  const shell = add(head, hairShell(HR, line, shellOpts), hair, 0, R * 0.02, -R * 0.02, D.sx, D.sy, D.sz);
  shell.rotation.x = -0.08;
  if (cfg.acc === 'cap' || cfg.acc === 'beanie') { shell.scale.multiplyScalar(0.97); shell.scale.y *= 0.84; }
  if (style === 'spiky') for (let i = 0; i < 6; i++) {
    const a = (i - 2.5) * 0.42, sx = Math.sin(a);
    add(head, sweep([[sx * R * 0.5, R * 0.75, R * 0.1], [sx * R * 0.66, R * 1.02, -R * 0.1], [sx * R * 0.82, R * 1.15, -R * 0.42]], (t) => R * (toy ? 0.3 : 0.25) * (1 - t) ** 0.8, 14, 12), hair);
  }
  if (style === 'ponytail') {
    add(head, new THREE.TorusGeometry(R * 0.14, R * 0.055, 8, 18), topDark, 0, R * 0.16, -R * 1.02).rotation.x = 0.3;
    add(head, sweep([[0, R * 0.18, -R * 0.9], [0, R * 0.05, -R * 1.25], [R * 0.02, -R * 0.55, -R * 1.38], [R * 0.08, -R * 1.2, -R * 1.18], [R * 0.15, -R * 1.62, -R * 0.9]], (t) => R * 0.28 * Math.sin(Math.PI * (0.28 + 0.72 * t)) + 0.004, 30, 16), hair);
  }
  if (style === 'bun') {
    add(head, sph(R * 0.38, 26, 20), hair, 0, R * 1.05, -R * 0.35, 1, 0.9, 1);
    add(head, new THREE.TorusGeometry(R * 0.3, R * 0.09, 10, 26), hair, 0, R * 1.04, -R * 0.35, 1, 1, 0.9).rotation.x = Math.PI / 2 - 0.35;
    add(head, new THREE.TorusGeometry(R * 0.25, R * 0.05, 8, 22), topDark, 0, R * 0.84, -R * 0.26).rotation.x = Math.PI / 2 - 0.35;
  }
  if (style === 'long' || style === 'wavy') {
    const isWavy = style === 'wavy';
    const backG = new THREE.Group();
    head.add(backG);
    P.backHair = backG;
    add(backG, hairVolumeGeo(HR, D, isWavy), hair);
    for (const sx of [-1, 1]) {
      const fPts = isWavy
        ? [[sx * R * 0.92, R * 0.14, R * 0.08], [sx * R * 0.98, -R * 0.28, R * 0.22], [sx * R * 0.9, -R * 0.66, R * 0.3], [sx * R * 0.84, -R * 0.98, R * 0.22]]
        : [[sx * R * 0.92, R * 0.14, R * 0.08], [sx * R * 0.95, -R * 0.3, R * 0.2], [sx * R * 0.9, -R * 0.68, R * 0.26], [sx * R * 0.78, -R * 0.98, R * 0.26]];
      add(head, sweep(fPts, (t) => R * (0.2 * (1 - 0.68 * t) + 0.015), 18, 10), hair);
    }
    if (!toy && !isWavy) {
      // Full straight fringe across forehead down to brows (~0.18–0.21 R), clear of eyes & behind glasses rimZ
      const nLocks = 9;
      for (let i = 0; i < nLocks; i++) {
        const cx = ((i - (nLocks - 1) / 2) / ((nLocks - 1) / 2)) * R * 0.62;
        const halfSpan = R * 0.115;
        const edgeT = Math.abs(cx) / (R * 0.62);
        const yBot = R * (0.194 - 0.01 * edgeT * edgeT + (i % 2 === 0 ? 0.008 : 0));
        const liftOut = R * (i % 2 === 0 ? 0.038 : 0.045);
        add(head, bangLockGeo(R, D, surf, cx - halfSpan, cx + halfSpan, R * 0.56, yBot, liftOut, R * 0.018), hair);
      }
    }
  }
  if (style === 'sidepart') {
    add(head, sweep([[R * 0.42, R * 0.88, R * 0.4], [R * 0.05, R * 0.78, R * 0.86], [-R * 0.45, R * 0.58, R * 0.84], [-R * 0.76, R * 0.36, R * 0.62]], (t) => R * 0.16 * Math.sin(Math.PI * (0.15 + 0.85 * t)), 16, 10), hair);
  }
  if (seed % 3 === 0 && !['spiky', 'bun', 'buzz', 'long', 'wavy'].includes(style) && cfg.acc !== 'beanie' && cfg.acc !== 'cap') add(head, sweep([[R * 0.05, R * 1.0, R * 0.05], [R * 0.12, R * 1.28, R * 0.2], [0, R * 1.42, R * 0.4], [-R * 0.15, R * 1.35, R * 0.5]], (t) => R * 0.06 * (1 - t) + 0.002, 16, 8), hair);

  /* accessories */
  const acc = cfg.acc;
  if (acc === 'headphones') {
    const hpM = plainMat('#2B2F36', { roughness: 0.35, metalness: 0.3 }), padM = fabric(shirtC);
    add(head, new THREE.TorusGeometry(HR * 1.08, R * 0.07, 8, 40, Math.PI), hpM, 0, R * 0.05, 0);
    for (const sx of [-1, 1]) {
      add(head, new THREE.CylinderGeometry(R * 0.27, R * 0.27, R * 0.18, 26), hpM, sx * HR * 1.04, -R * 0.08, 0).rotation.z = Math.PI / 2;
      add(head, new THREE.CylinderGeometry(R * 0.2, R * 0.2, R * 0.05, 22), padM, sx * HR * 1.14, -R * 0.08, 0).rotation.z = Math.PI / 2;
    }
  }
  if (acc === 'glasses') {
    const frameM = plainMat('#2B221C', { roughness: 0.32, metalness: 0.45 });
    const gx = R * (toy ? 0.37 : 0.35), gy = toy ? -R * 0.1 : -R * 0.06, gr = R * (toy ? 0.175 : 0.215);
    const rimZ = surf(gx, gy) + R * 0.09;
    for (const sx of [-1, 1]) {
      add(head, new THREE.TorusGeometry(gr, R * 0.014, 8, 32), frameM, sx * gx, gy, rimZ).rotation.y = sx * 0.18;
      const p0 = new THREE.Vector3(sx * (gx + gr * 0.96), gy + R * 0.015, rimZ - gr * 0.17);
      const p1 = new THREE.Vector3(sx * R * D.sx * 0.87, gy + R * 0.025, R * 0.04);
      const d = p1.clone().sub(p0);
      const armMesh = add(head, new THREE.CylinderGeometry(R * 0.011, R * 0.011, d.length(), 8), frameM);
      armMesh.position.copy(p0).addScaledVector(d, 0.5);
      armMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    }
    add(head, new THREE.TorusGeometry(R * 0.065, R * 0.012, 6, 14, Math.PI), frameM, 0, gy + R * 0.015, surf(0, gy) + R * 0.095);
  }
  if (acc === 'beanie') {
    const bm = fabric(shirtC, 0.8);
    add(head, new THREE.SphereGeometry(HR * 1.12, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.5), bm, 0, R * 0.04, -R * 0.03, D.sx, D.sy * 1.04, D.sz).rotation.x = -0.28;
    add(head, new THREE.TorusGeometry(HR * 1.1, R * 0.12, 10, 40), bm, 0, R * 0.02 + HR * 0.28, -R * 0.03 - HR * 0.03, D.sx, 1, D.sz).rotation.x = Math.PI / 2 - 0.28;
    add(head, sph(R * 0.2, 14, 12), soleM, 0, HR * 1.18, -R * 0.32);
  }
  if (acc === 'cap') {
    const cm = fabric(shirtC, 0.85), capG = new THREE.Group(); capG.position.set(0, R * 0.06, -R * 0.03); capG.rotation.x = -0.18; head.add(capG);
    add(capG, new THREE.SphereGeometry(HR * 1.08, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.5), cm, 0, 0, 0, D.sx, D.sy * 0.86, D.sz);
    const brim = add(capG, new THREE.CylinderGeometry(HR * 0.66, HR * 0.66, R * 0.06, 30, 1, false, -Math.PI / 2, Math.PI), plainMat(darken(shirtC, 0.7), { roughness: 0.8 }), 0, R * 0.02, HR * 0.78, 1.0, 1, 1.0); brim.rotation.x = 0.1;
    add(capG, sph(R * 0.08, 10, 8), cm, 0, HR * 1.08 * D.sy * 0.86, 0);
  }

  // a white sun visor for the pickleball court (people/pickle.js): the band round the head, the brim over the eyes
  { const vz = new THREE.Group(); vz.position.set(0, R * 0.06, -R * 0.03); vz.rotation.x = -0.12; vz.visible = false; head.add(vz); P.visor = vz;
    const vm = plainMat('#F6F6F2', { roughness: 0.7 });
    add(vz, new THREE.CylinderGeometry(HR * 1.05, HR * 1.06, R * 0.2, 30, 1, true), vm, 0, R * 0.08, 0, D.sx, 1, D.sz);
    add(vz, new THREE.CylinderGeometry(HR * 0.7, HR * 0.7, R * 0.05, 30, 1, false, -Math.PI / 2, Math.PI), plainMat('#2B3A55', { roughness: 0.7 }), 0, R * 0.0, HR * 0.78).rotation.x = 0.28; }

  /* props */
  const book = new THREE.Group(); book.position.set(0, D.shY - 0.2, 0.27); book.rotation.x = -1.0; spine.add(book);
  const coverM = plainMat('#C8553D'), pageM = plainMat('#FBF8F0');
  for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.25), coverM); c.position.x = sx * 0.09; c.rotation.z = -sx * 0.18; book.add(c); const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.23), pageM); p.position.set(sx * 0.09, 0.015, 0); p.rotation.z = -sx * 0.18; book.add(p); }
  book.visible = false; P.book = book;
  // a game controller held in both hands (the lounge TV: people/gaming.js): grips, two sticks, a touchpad, its light bar
  const pad = new THREE.Group(); pad.position.set(0, D.shY - 0.3, 0.24); pad.rotation.x = -0.55; spine.add(pad);
  { const body = plainMat('#F2F3F5', { roughness: 0.45 }), trim = plainMat('#1C1F25');
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); pad.add(o); return o; };
    box(0.15, 0.03, 0.065, body, 0, 0, 0);
    for (const sx of [-1, 1]) { const g = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.04, 4, 8), body); g.rotation.x = Math.PI / 2 + 0.35; g.rotation.z = -sx * 0.35; g.position.set(sx * 0.062, -0.006, 0.035); pad.add(g); }
    for (const sx of [-1, 1]) box(0.018, 0.012, 0.018, trim, sx * 0.03, 0.02, 0.012);
    box(0.05, 0.004, 0.028, trim, 0, 0.016, -0.014);
    box(0.05, 0.004, 0.006, plainMat('#5FA8FF', { emissive: '#3A7BFF', emissiveIntensity: 0.8 }), 0, 0.012, -0.034); }
  pad.visible = false; P.pad = pad;
  // a karaoke microphone (people/karaoke.js): a black grip, a chrome collar and a silver mesh head, held upright
  const mic = new THREE.Group(); mic.position.set(0, -0.02, D.handR * 0.9); P.armR.hand.add(mic);
  { const m = (geo, mt, y) => { const o = new THREE.Mesh(geo, mt); o.position.y = y; mic.add(o); return o; };
    m(new THREE.CylinderGeometry(0.017, 0.012, 0.13, 12), plainMat('#1C1D21', { roughness: 0.5 }), 0.02);
    m(new THREE.CylinderGeometry(0.021, 0.018, 0.025, 12), plainMat('#D7DBE0', { metalness: 0.7, roughness: 0.25 }), 0.095);
    m(new THREE.SphereGeometry(0.031, 14, 10), plainMat('#AEB4BC', { metalness: 0.6, roughness: 0.45 }), 0.125); }
  mic.visible = false; P.mic = mic;
  const mug = new THREE.Group(); mug.position.set(0, -0.02, D.handR * 0.9); P.armR.hand.add(mug);
  mug.add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.11, 16), plainMat('#FFFFFF')));
  const mh = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.01, 6, 12), plainMat('#FFFFFF')); mh.position.x = 0.064; mug.add(mh);
  mug.visible = false; P.mug = mug;
  // brought back from the convenience store: an iced drink in a plastic cup, domed lid, a straw, the shop's band round it
  const cup = new THREE.Group(); cup.position.set(0, -0.02, D.handR * 0.9); P.armR.hand.add(cup);
  add(cup, new THREE.CylinderGeometry(0.056, 0.044, 0.1, 16), plainMat('#B98A5E', { roughness: 0.35 }), 0, -0.015, 0);
  add(cup, new THREE.CylinderGeometry(0.062, 0.056, 0.05, 16), plainMat('#E6EEF2', { roughness: 0.2 }), 0, 0.06, 0);
  add(cup, new THREE.SphereGeometry(0.062, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), plainMat('#F2F6F8', { roughness: 0.2 }), 0, 0.085, 0, 1, 0.6, 1);
  add(cup, new THREE.CylinderGeometry(0.007, 0.007, 0.13, 6), plainMat('#2E8B57'), 0.012, 0.15, 0).rotation.z = -0.15;
  const band = add(cup, new THREE.CylinderGeometry(0.0525, 0.049, 0.035, 16), plainMat('#E21F26', { roughness: 0.9 }), 0, 0, 0);
  cup.visible = false; P.cup = cup; P.cupBand = band;
  // the stores' own takeaways (outings.js picks one by the chain), held like the drink: Circle K's mì ly (the lid peeled
  // back, chopsticks in, steaming), GS25's tokbokki (red rice cakes, a fish-cake skewer), 7-Eleven's onigiri and bánh
  // bao, Ministop's soft-serve and fried chicken
  P.held = { cup };
  const hold = (k) => { const g = new THREE.Group(); g.position.set(0, -0.02, D.handR * 0.9); g.visible = false; P.armR.hand.add(g); P.held[k] = g; return g; };
  const stick = plainMat('#D9B98A', { roughness: 0.8 }), paper = plainMat('#FBF8F1', { roughness: 0.75 });
  {
    const g = hold('noodle');
    add(g, new THREE.CylinderGeometry(0.055, 0.042, 0.1, 14), paper, 0, -0.01, 0);
    add(g, new THREE.CylinderGeometry(0.0555, 0.05, 0.04, 14), plainMat('#E3412B', { roughness: 0.7 }), 0, 0.004, 0);
    add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.006, 14), plainMat('#E8C27A', { roughness: 0.8 }), 0, 0.037, 0);
    add(g, new THREE.CylinderGeometry(0.057, 0.057, 0.004, 14, 1, false, Math.PI / 2, Math.PI), plainMat('#F2D24B', { roughness: 0.5 }), 0, 0.041, 0).rotation.x = 1.15;
    for (const x of [-0.009, 0.009]) add(g, new THREE.CylinderGeometry(0.0035, 0.0035, 0.19, 5), stick, x, 0.09, 0.012).rotation.z = x * 5;
    const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex(), transparent: true, depthWrite: false, opacity: 0.45 }));
    st.position.y = 0.13; st.scale.setScalar(0.12); g.add(st); P.steam = st;
  }
  {
    const g = hold('tok');
    add(g, new THREE.CylinderGeometry(0.058, 0.044, 0.095, 14), paper, 0, -0.012, 0);
    add(g, new THREE.CylinderGeometry(0.0585, 0.054, 0.03, 14), plainMat('#0068B7', { roughness: 0.8 }), 0, 0.018, 0);
    add(g, new THREE.CylinderGeometry(0.052, 0.052, 0.012, 14), plainMat('#C8321F', { roughness: 0.4 }), 0, 0.03, 0);
    for (const [x, z, r] of [[-0.02, 0.012, 0.3], [0.014, -0.014, -0.6], [0.022, 0.018, 1.2]]) add(g, new THREE.CylinderGeometry(0.009, 0.009, 0.042, 6), plainMat('#E0503A', { roughness: 0.4 }), x, 0.04, z).rotation.set(Math.PI / 2, r, 0);
    add(g, new THREE.CylinderGeometry(0.0025, 0.0025, 0.2, 4), stick, -0.012, 0.1, 0).rotation.z = 0.12;
    add(g, new THREE.BoxGeometry(0.05, 0.06, 0.008), plainMat('#D9A65B', { roughness: 0.8 }), -0.019, 0.155, 0).rotation.z = 0.12;
  }
  {
    const g = hold('onigiri');
    add(g, new THREE.CylinderGeometry(0.058, 0.058, 0.034, 3).rotateX(Math.PI / 2).rotateZ(Math.PI), plainMat('#F7F6F0', { roughness: 0.5 }), 0, 0.035, 0);
    add(g, new THREE.BoxGeometry(0.05, 0.034, 0.037), plainMat('#1F2A22', { roughness: 0.7 }), 0, 0.016, 0);
    add(g, new THREE.BoxGeometry(0.008, 0.07, 0.038), plainMat('#E2241B', { roughness: 0.6 }), 0, 0.04, 0);
  }
  {
    const g = hold('bun'), dough = plainMat('#FBF5E8', { roughness: 0.9 });
    add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.004, 12), plainMat('#E3D5B5', { roughness: 0.9 }), 0, -0.01, 0);
    add(g, new THREE.SphereGeometry(0.054, 12, 8), dough, 0, 0.026, 0, 1, 0.72, 1);
    add(g, new THREE.ConeGeometry(0.017, 0.02, 8), dough, 0, 0.068, 0);
  }
  {
    const g = hold('cone'), cream = plainMat('#FFF8EC', { roughness: 0.55 });
    add(g, new THREE.ConeGeometry(0.034, 0.11, 10).rotateX(Math.PI), plainMat('#D49A55', { roughness: 0.8 }), 0, -0.02, 0);
    add(g, new THREE.SphereGeometry(0.038, 10, 8), cream, 0, 0.045, 0, 1, 0.8, 1);
    add(g, new THREE.ConeGeometry(0.03, 0.05, 10), cream, 0, 0.088, 0);
  }
  {
    const g = hold('chicken');
    add(g, new THREE.BoxGeometry(0.08, 0.09, 0.05), paper, 0, 0, 0);
    add(g, new THREE.BoxGeometry(0.081, 0.024, 0.051), plainMat('#003894', { roughness: 0.8 }), 0, 0.022, 0);
    add(g, new THREE.CapsuleGeometry(0.022, 0.03, 4, 8), plainMat('#B8702E', { roughness: 0.6 }), 0.008, 0.07, 0).rotation.z = 0.3;
    add(g, new THREE.CylinderGeometry(0.006, 0.006, 0.03, 5), plainMat('#F4EEE2'), -0.006, 0.112, 0).rotation.z = 0.3;
  }
  {   // a pickleball paddle (people/pickle.js), held up in front: the grip, the face edged in black
    const g = hold('paddle'), face = plainMat(['#F2C230', '#2E86DE', '#D8323C', '#7A4FD8'][seed % 4], { roughness: 0.45 }), edge = plainMat('#1E2125', { roughness: 0.5 });
    add(g, new THREE.CylinderGeometry(0.014, 0.016, 0.1, 8), edge, 0, 0.03, 0);
    add(g, new THREE.BoxGeometry(0.15, 0.19, 0.012), face, 0, 0.17, 0);
    for (const x of [-0.077, 0.077]) add(g, new THREE.BoxGeometry(0.008, 0.19, 0.016), edge, x, 0.17, 0);
    add(g, new THREE.BoxGeometry(0.16, 0.008, 0.016), edge, 0, 0.266, 0);
    g.traverse((o) => { o.castShadow = false; });
  }
  {   // an e-scooter's battery pack (people/evswap.js): a dark grey case, a handle on top, a green stripe
    const g = hold('pack');
    add(g, new THREE.BoxGeometry(0.15, 0.17, 0.09), plainMat('#2B2F36', { roughness: 0.5 }), 0, -0.08, 0);
    add(g, new THREE.BoxGeometry(0.152, 0.02, 0.092), plainMat('#00A651', { roughness: 0.5 }), 0, -0.04, 0);
    add(g, new THREE.TorusGeometry(0.035, 0.008, 5, 10, Math.PI), plainMat('#1C1E22'), 0, 0.005, 0);
    g.traverse((o) => { o.castShadow = false; });
  }
  {   // a phone held up to film (people/pickle.js): the screen lit
    const g = hold('phone');
    add(g, new THREE.BoxGeometry(0.065, 0.12, 0.009), plainMat('#1E2125', { roughness: 0.4 }), 0, 0.06, 0);
    add(g, new THREE.PlaneGeometry(0.056, 0.106), new THREE.MeshBasicMaterial({ color: '#9ED8FF' }), 0, 0.06, -0.005).rotation.y = Math.PI;
    g.traverse((o) => { o.castShadow = false; });
  }
  {   // a commit on its way to the lobby's post box (life/post.js): a white envelope, a red and blue airmail edge
    const g = hold('letter');
    add(g, new THREE.BoxGeometry(0.12, 0.08, 0.006), plainMat('#FBFAF5', { roughness: 0.8 }), 0, 0.03, 0);
    for (const [y, c] of [[0.068, '#D9342B'], [-0.008, '#2E5BBA']]) add(g, new THREE.BoxGeometry(0.12, 0.006, 0.007), plainMat(c), 0, y, 0);
    add(g, new THREE.BoxGeometry(0.022, 0.026, 0.007), plainMat('#E8742A'), 0.042, 0.052, 0.001);   // the stamp
    g.traverse((o) => { o.castShadow = false; });
  }
  {   // a slice of the month's birthday cake on a paper plate (people/hr.js)
    const g = hold('cake');
    add(g, new THREE.CylinderGeometry(0.075, 0.07, 0.006, 16), plainMat('#FBFAF5', { roughness: 0.8 }), 0, -0.012, 0);
    add(g, new THREE.CylinderGeometry(0.055, 0.055, 0.045, 12, 1, false, 0, Math.PI / 2.2), plainMat('#F3B6C4', { roughness: 0.7 }), -0.012, 0.014, -0.012);
    add(g, new THREE.CylinderGeometry(0.056, 0.056, 0.01, 12, 1, false, 0, Math.PI / 2.2), plainMat('#FFF6EC', { roughness: 0.6 }), -0.012, 0.041, -0.012);
    add(g, new THREE.SphereGeometry(0.01, 8, 6), plainMat('#D8322F', { roughness: 0.4 }), 0.004, 0.05, 0.004);
    g.traverse((o) => { o.castShadow = false; });
  }
  {   // lunch from home, warmed at the pantry's microwave (people/comnha.js): a clipped box, its lid the colour of the
      // owner's (P.homeLid, set as it is picked up), a wisp of steam from under the lid
    const g = hold('homebox');
    add(g, new THREE.BoxGeometry(0.15, 0.05, 0.105), plainMat('#EEF1F2', { roughness: 0.4 }), 0, 0.02, 0);
    add(g, new THREE.BoxGeometry(0.13, 0.03, 0.085), plainMat('#F4EFE2', { roughness: 0.8 }), 0, 0.025, 0);
    P.homeLid = add(g, new THREE.BoxGeometry(0.156, 0.014, 0.11), plainMat('#2F7FD0', { roughness: 0.45 }), 0, 0.052, 0);
    const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex(), transparent: true, depthWrite: false, opacity: 0.4 }));
    st.position.y = 0.11; st.scale.setScalar(0.09); g.add(st); P.steamOf = { noodle: P.steam, homebox: st };
  }
  {   // a phone, looked at while waiting (the 'phone' pose): black or custom case, its screen lit
    const g = hold('phone');
    add(g, new THREE.BoxGeometry(0.05, 0.1, 0.009), plainMat(cfg.phone || '#1C1F25', { roughness: 0.35 }), 0, 0.04, 0);
    add(g, new THREE.PlaneGeometry(0.043, 0.088), new THREE.MeshBasicMaterial({ color: '#BFD9F2' }), 0, 0.04, -0.005).rotation.y = Math.PI;
    g.traverse((o) => { o.castShadow = false; });
  }
  // the insulated lunch bag from home, hanging from the left hand (people/comnha.js): quilted fabric in a colour of its
  // own, a silver zip round the top, the strap
  const lunch = new THREE.Group(); lunch.position.set(0, -0.02, 0); P.armL.hand.add(lunch);
  { const c = ['#2D4A73', '#C2577A', '#3E8E7E', '#7A6FD0', '#B5651D', '#5A5F6A'][[...String(cfg.name || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 6], m = plainMat(c, { roughness: 0.9 });
    add(lunch, new THREE.BoxGeometry(0.21, 0.16, 0.13), m, 0, -0.15, 0);
    add(lunch, new THREE.BoxGeometry(0.214, 0.01, 0.134), plainMat('#C9CED6', { roughness: 0.35, metalness: 0.4 }), 0, -0.072, 0);
    add(lunch, new THREE.TorusGeometry(0.045, 0.009, 6, 12, Math.PI), m, 0, -0.068, 0); }
  lunch.visible = false; P.lunchbag = lunch;
  // the team's lunch from the GrabFood rider: a white carrier bag, the boxes' lids showing, hanging from the left hand
  const bag = new THREE.Group(); bag.position.set(0, -0.02, 0); P.armL.hand.add(bag);
  const bagM = plainMat('#F4F3EE', { roughness: 0.75 });
  add(bag, new THREE.BoxGeometry(0.27, 0.22, 0.15), bagM, 0, -0.19, 0);
  add(bag, new THREE.BoxGeometry(0.24, 0.025, 0.13), plainMat('#FFFFFF', { roughness: 0.5 }), 0, -0.07, 0);
  for (const x of [-0.07, 0.07]) add(bag, new THREE.TorusGeometry(0.045, 0.008, 6, 12, Math.PI), bagM, x, -0.075, 0);
  bag.visible = false; P.bag = bag;
  // going home past WinMart+ or Bách Hóa Xanh: a plastic bag, the shop's colour on it, greens and a carrot sticking out
  const groc = new THREE.Group(); groc.position.set(0, -0.02, 0); P.armL.hand.add(groc);
  const plastic = plainMat('#F6F6F2', { roughness: 0.45 });
  add(groc, new THREE.BoxGeometry(0.22, 0.19, 0.13), plastic, 0, -0.18, 0);
  for (const x of [-0.06, 0.06]) add(groc, new THREE.TorusGeometry(0.04, 0.008, 6, 12, Math.PI), plastic, x, -0.08, 0);
  add(groc, new THREE.SphereGeometry(0.06, 8, 6), plainMat('#5BAA3A', { roughness: 0.8 }), -0.04, -0.07, 0, 1, 1.25, 0.75);
  add(groc, new THREE.SphereGeometry(0.045, 8, 6), plainMat('#3E8A2C', { roughness: 0.8 }), 0.035, -0.08, 0.01, 1, 1.2, 0.8);
  add(groc, new THREE.ConeGeometry(0.014, 0.1, 6).rotateX(Math.PI), plainMat('#E8742A', { roughness: 0.6 }), 0.07, -0.06, -0.02).rotation.z = -0.4;
  const grocBand = add(groc, new THREE.BoxGeometry(0.222, 0.035, 0.132), plainMat('#E21B2A', { roughness: 0.8 }), 0, -0.2, 0);
  groc.visible = false; P.grocery = groc; P.groceryBand = grocBand;
  const drop = new THREE.Mesh(sph(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: '#7EC8F0', transparent: true, opacity: 0.85 }));
  drop.scale.set(0.8, 1.3, 0.8); drop.position.set(R * 1.0, D.hipY + D.headY + R * 0.5, 0.2); drop.visible = false; root.add(drop); P.drop = drop;
  mergeRig(root, new Set([sh, drop, P.mouthSmile, P.mouthO, band, grocBand, P.homeLid, ...(P.skirtSit || []), ...(P.peplums || [])]));
  standIns(root, P);
  P.own = owned(root);
  return { root, P };
}

/* A rig's geometries stay on the GPU until disposed: three.js keeps the buffers of every geometry it has drawn, and
   the arrays behind them, for as long as the page lives. A character is about 4 MB of vertices, and every subagent
   that came and went left its whole body behind (an office left open grew by 7 to 20 MB a minute). */
// the geometries a rig made for itself: not a sprite's (three.js shares one for every sprite)
function owned(root, into = new Set()) {
  root.traverse((o) => { if (o.geometry && !o.isSprite) into.add(o.geometry); });
  return into;
}
/** Gives back the geometries of a rig gone for good (a person who left, a rig a change of look replaced, a portrait
 *  drawn once). Its materials are left to the garbage collector: three.js keeps nothing of a material but its compiled
 *  shader, one per kind, which the next person (or the look switched back) uses again instead of compiling it anew.
 *  Whatever other modules hung on the rig (a cup, a parcel, the director's paper) is theirs and stays. Safe twice. */
export function disposeChibi(P) {
  if (!P?.own) return;
  for (const g of P.own) g.dispose();
  P.own = null;
  standInSets.delete(P.standIns);   // (a portrait's rig still has a parent, and with shadows off nothing prunes the list)
}

/* The sun's shadow of a character comes from a handful of low-poly stand-ins on the same joints (head, body, arms,
   legs), shown only while the shadow map is drawn (shadowStandIns). Drawing every detailed part into the shadow map
   cost about 50k triangles and 30 draw calls a character, as much as all the furniture, several times a second. */
const standInSets = new Set();   // [root, meshes]
let standInM;
function standIns(root, P) {
  root.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  standInM ||= new THREE.MeshBasicMaterial();
  const D = P.D, R = D.R, H = D.torso[D.torso.length - 1][1], meshes = [];
  const part = (parent, geo, x, y, z, sz = 1) => { const m = new THREE.Mesh(geo, standInM); m.position.set(x, y, z); m.scale.z = sz; m.castShadow = true; m.visible = false; m.matrixAutoUpdate = true; parent.add(m); meshes.push(m); };
  const cyl = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 7, 1);
  part(P.head, new THREE.SphereGeometry(R * 1.07, 10, 7), 0, R * 0.04, 0);
  part(P.spine, cyl(D.torso[5][0], D.torso[1][0], H + 0.06), 0, H / 2 - 0.03, 0, 0.82);
  for (const L of [P.legL, P.legR]) { part(L.hip, cyl(D.legR, D.legR, D.thigh), 0, -D.thigh / 2, 0); part(L.knee, cyl(D.legR, D.legR * 1.1, D.shin + 0.05), 0, -D.shin / 2 - 0.02, 0.02); }
  for (const A of [P.armL, P.armR]) { part(A.sh, cyl(D.armR, D.armR, D.upper), 0, -D.upper / 2, 0); part(A.el, cyl(D.armR, D.handR, D.fore + D.handR), 0, -D.fore / 2 - 0.02, 0); }
  standInSets.add((P.standIns = [root, meshes]));
}
/** Once, with the renderer: the stand-ins show for the shadow pass only (and a rig thrown away is forgotten). */
export function shadowStandIns(renderer) {
  const sm = renderer.shadowMap, draw = sm.render.bind(sm);
  sm.render = (lights, scene, camera) => {
    if (!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate)) { draw(lights, scene, camera); return; }
    for (const set of standInSets) { if (!set[0].parent) { standInSets.delete(set); continue; } for (const m of set[1]) m.visible = true; }
    draw(lights, scene, camera);
    for (const [, meshes] of standInSets) for (const m of meshes) m.visible = false;
  };
}

// Fewer draw calls, same character (80 meshes became ~30): inside each joint (head, hand, knee…), meshes that never move
// on their own and use the same kind of material become one mesh, each part keeping its colour as a vertex colour.
// Parts a pose changes (blinks, the two mouths, props, the shadow) and meshes that carry children stay as they are.
const _white = new THREE.Color(1, 1, 1);
function mergeRig(root, keep) {
  const holders = []; root.traverse((o) => { if (o.children.length) holders.push(o); });
  for (const g of holders) {
    const buckets = new Map();
    for (const m of g.children) {
      if (!m.isMesh || m.children.length || keep.has(m) || !m.visible || Array.isArray(m.material)) continue;
      m.updateMatrix(); if (m.matrix.determinant() < 0) continue;   // mirrored parts would turn inside out
      const x = m.material;
      const k = [x.type, x.side, x.transparent, x.opacity, x.depthWrite, x.map?.uuid ?? '', x.isMeshPhysicalMaterial ? `${x.sheen > 0}${x.clearcoat > 0}` : '', Math.round((x.roughness ?? 0) * 1.5), Math.round((x.metalness ?? 0) * 2)].join('|');
      if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(m);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => {
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const n of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(n)) geo.deleteAttribute(n);
        if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
        geo.applyMatrix4(m.matrix);
        const c = m.material.color || _white, n = geo.attributes.position.count, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return geo;
      });
      const geo = mergeGeometries(geos, false); if (!geo) continue;
      const mat = list[0].material.clone(); mat.vertexColors = true; if (mat.color) mat.color.set(1, 1, 1);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = list.some((m) => m.castShadow); mesh.receiveShadow = list.some((m) => m.receiveShadow); mesh.renderOrder = list[0].renderOrder;
      for (const m of list) g.remove(m);
      g.add(mesh);
    }
  }
  // details smaller than a few centimetres (eyes, brows, lips, buttons) cast no shadow anyone could see
  root.traverse((m) => { if (!m.isMesh || !m.castShadow) return; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); if (m.geometry.boundingSphere.radius * Math.max(m.scale.x, m.scale.y, m.scale.z) < 0.045) m.castShadow = false; });
}

// Outerwear for arriving and going home: a coat over the top (open down the front, sleeves, a turned-up collar,
// pockets) and a backpack. Built on first use, then only shown or hidden. o: { coat, bag } colours.
export function wearOuter(P, on, o = {}) {
  if (!on) { if (P.outer) for (const m of P.outer) m.visible = false; return; }
  if (P.outer) { for (const m of P.outer) m.visible = true; return; }
  const D = P.D, H = D.torso[D.torso.length - 1][1], tr = D.torso[2][0], coatC = o.coat || '#2F3B52', bagC = o.bag || '#2B2F36';
  const coatM = new THREE.MeshPhysicalMaterial({ color: coatC, roughness: 0.82, sheen: 0.5, sheenRoughness: 0.8, sheenColor: lighten(coatC, 0.5), side: THREE.DoubleSide });
  const darkM = new THREE.MeshPhysicalMaterial({ color: darken(coatC, 0.72), roughness: 0.85, sheen: 0.4, sheenRoughness: 0.8, sheenColor: lighten(coatC, 0.4) });
  const bagM = new THREE.MeshPhysicalMaterial({ color: bagC, roughness: 0.7, sheen: 0.3, sheenRoughness: 0.7, sheenColor: lighten(bagC, 0.4) });
  const bagDark = plainMat(darken(bagC, 0.65), { roughness: 0.6 }), buckle = plainMat('#C9CED6', { metalness: 0.6, roughness: 0.3 });
  const out = [];
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); out.push(mesh); return mesh; };
  const cap = (r, l) => new THREE.CapsuleGeometry(r, Math.max(0.001, l), 6, 14);
  // body: the torso's own profile a little wider and longer at the hem, open at the front (the torso mesh is squashed
  // front to back, and the coat inherits it)
  const prof = D.torso.slice(1).filter(([, y]) => y <= H * 0.94).map(([x, y]) => new THREE.Vector2(x * 1.09 + 0.006, y));
  prof.unshift(new THREE.Vector2(D.torso[1][0] * 1.14 + 0.006, -0.17));
  const gap = 0.36;
  add(P.torso, new THREE.LatheGeometry(prof, 36, gap, Math.PI * 2 - gap * 2), coatM);
  // lapels down the opening, a stand-up collar, two pocket flaps
  const r0 = D.torso[3][0] * 1.09 + 0.008;
  for (const sx of [-1, 1]) {
    const l = add(P.torso, new RoundedBoxGeometry(0.04, H * 0.62, 0.014, 2, 0.006), darkM, sx * Math.sin(gap) * r0, H * 0.5, Math.cos(gap) * r0);
    l.rotation.set(-0.06, sx * gap, sx * 0.12);
    const pk = add(P.torso, new RoundedBoxGeometry(0.09, 0.022, 0.03, 2, 0.008), darkM, sx * r0 * 0.62, H * 0.2, r0 * 0.8);
    pk.rotation.y = sx * 0.62;
  }
  add(P.torso, new THREE.TorusGeometry(H * 0.2, 0.034, 10, 28, Math.PI * 1.55), darkM, 0, H * 0.93, -0.01).rotation.set(Math.PI / 2 - 0.3, 0, Math.PI * 0.725);
  // sleeves over the arms
  for (const A of [P.armL, P.armR]) {
    add(A.sh, new THREE.SphereGeometry(D.armR * 1.2, 18, 12), coatM);
    add(A.sh, cap(D.armR * 1.16, D.upper - D.armR), coatM, 0, -D.upper / 2, 0);
    add(A.el, new THREE.SphereGeometry(D.armR * 1.1, 16, 12), coatM);
    add(A.el, cap(D.armR * 1.1, D.fore - D.armR * 1.6), coatM, 0, -D.fore / 2 + 0.02, 0);
    add(A.el, new THREE.CylinderGeometry(D.armR * 1.2, D.armR * 1.2, 0.05, 16), darkM, 0, -D.fore + 0.05, 0);
  }
  // backpack on the spine (not the torso, so it isn't squashed), with straps over the shoulders and a top handle
  const back = -(D.torso[4][0] * 0.82 * 1.09 + 0.01), bw = tr * 1.25, bh = H * 0.62, bd = 0.13;
  add(P.spine, new RoundedBoxGeometry(bw, bh, bd, 3, 0.045), bagM, 0, H * 0.5, back - bd / 2);
  add(P.spine, new RoundedBoxGeometry(bw * 0.72, bh * 0.38, 0.05, 2, 0.02), bagM, 0, H * 0.36, back - bd - 0.02);
  add(P.spine, new RoundedBoxGeometry(bw * 0.74, 0.012, 0.012, 1, 0.004), bagDark, 0, H * 0.46, back - bd - 0.046);
  add(P.spine, new THREE.TorusGeometry(0.035, 0.01, 6, 14, Math.PI), bagDark, 0, H * 0.5 + bh / 2, back - bd / 2);
  for (const sx of [-1, 1]) {
    const s = add(P.spine, new THREE.TorusGeometry(H * 0.3, 0.014, 6, 18, Math.PI), bagDark, sx * tr * 0.42, H * 0.6, back * 0.35);
    s.rotation.y = Math.PI / 2; s.scale.set(1, 1, 1.15);
    add(P.spine, new THREE.CylinderGeometry(0.012, 0.012, 0.01, 10), buckle, sx * tr * 0.42, H * 0.36, -back * 0.82).rotation.x = Math.PI / 2;
  }
  for (const m of out) m.traverse?.((x) => { if (x.isMesh) x.castShadow = false; });   // (the stand-ins cast the shadow)
  P.outer = out;
  if (P.own) for (const m of out) owned(m, P.own);
}

// A Santa hat for the Christmas weeks: a soft red cone that flops to one side, a white fur band and a pom-pom.
// A lanyard round the neck with a card on it: the company's (people/farewell.js: handed back to HR on the last day) or
// an intern's. Built on first use, then shown, hidden or recoloured. o: { color (the strap), tex (the card's face) }
export function wearLanyard(P, on, o = {}) {
  if (!on) { if (P.lanyard) P.lanyard.visible = false; return; }
  if (!P.lanyard) {
    const D = P.D, H = D.torso[D.torso.length - 1][1], zc = D.torso[3][0] * 0.82 + 0.024, g = new THREE.Group();
    const strap = plainMat('#2F6FB5', { roughness: 0.8 });
    const rod = (a, b) => { const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, d.length(), 5), strap); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(m); };
    const top = H * 0.97, cy = H * 0.48;
    for (const sx of [-1, 1]) rod(new THREE.Vector3(sx * 0.075, top, zc * 0.3), new THREE.Vector3(sx * 0.012, cy + 0.06, zc));
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.006), plainMat('#FFFFFF', { roughness: 0.5 })); card.position.set(0, cy, zc + 0.003); g.add(card);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.079, 0.103), new THREE.MeshBasicMaterial({ color: '#FFFFFF' })); face.position.set(0, cy, zc + 0.0065); g.add(face);
    g.traverse((x) => { x.castShadow = false; });
    P.spine.add(g); P.lanyard = g; P.lanyardStrap = strap; P.lanyardFace = face;
    if (P.own) owned(g, P.own);
  }
  P.lanyard.visible = true; P.lanyardStrap.color.set(o.color || '#2F6FB5');
  if (o.tex && P.lanyardFace.material.map !== o.tex) { P.lanyardFace.material.map = o.tex; P.lanyardFace.material.needsUpdate = true; }
}

export function wearHat(P) {
  if (P.hat) return;
  const R = P.D.R, red = plainMat('#C8283A', { roughness: 0.85 }), fur = plainMat('#F7F4EE', { roughness: 1 });
  const g = new THREE.Group(); g.position.set(0, R * 0.62, -R * 0.06); g.rotation.set(-0.22, 0, 0.12); P.head.add(g);
  const cone = (rb, rt, h, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 22, 1, true), red); m.position.y = y; m.castShadow = true; return m; };
  g.add(cone(R * 0.86, R * 0.42, R * 0.55, R * 0.27));
  const tip = new THREE.Group(); tip.position.y = R * 0.54; tip.rotation.z = -0.9; g.add(tip);
  tip.add(cone(R * 0.42, R * 0.06, R * 0.62, R * 0.3));
  const pom = new THREE.Mesh(new THREE.SphereGeometry(R * 0.15, 14, 10), fur); pom.position.y = R * 0.62; tip.add(pom);
  const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.86, R * 0.12, 10, 32), fur); band.rotation.x = Math.PI / 2; band.castShadow = true; g.add(band);
  P.hat = g;
  if (P.own) owned(g, P.own);
}

// Two-bone IK in the sagittal plane: rotations [shoulderX, shoulderZ, elbowX] that put the hand on a point
// (x sideways, y up, z forward, in root space). Negative X swings forward; the elbow only bends forward.
function armIK(D, side, tx, ty, tz, lean) {
  const sy = D.hipY + D.shY * Math.cos(lean), sz = D.shY * Math.sin(lean), sxp = side * D.shX;
  const dx = tx - sxp, dy = ty - sy, dz = tz - sz;
  const a = D.upper, b = D.fore + D.handR * 0.6;
  const rz = Math.asin(THREE.MathUtils.clamp(dx / (a + b), -0.9, 0.9)), c = Math.cos(rz);
  const L = THREE.MathUtils.clamp(Math.hypot(dz, dy), Math.abs(a - b) * c + 1e-3, (a + b) * c - 1e-3);
  const phT = Math.atan2(dz, -dy);
  const al = Math.acos(THREE.MathUtils.clamp((a * a * c * c + L * L - b * b * c * c) / (2 * a * c * L), -1, 1));
  const be = Math.acos(THREE.MathUtils.clamp((b * b * c * c + L * L - a * a * c * c) / (2 * b * c * L), -1, 1));
  return [-(phT - al + lean), rz, -(al + be)];
}

// Target pose for an activity. o: { sit, look, wave, blink, scale }. Desk and seat heights are world units, so a
// scaled-down character (subagents) still sits on the seat and reaches the desk.
export function chibiPose(P, anim, ph, o = {}) {
  const D = P.D, sit = !!o.sit, R = D.R, W = 1 / (o.scale || 1);
  const p = { hipL: 0, hipR: 0, kneeL: 0.03, kneeR: 0.03, armL: [0.04, -0.08, -0.15], armR: [0.04, 0.08, -0.15], lean: 0,
    head: [0, o.look || 0, 0], y: sit ? 0.49 * W + D.legR - D.hipY : 0, tilt: 0, lid: 0, mouth: 'smile', book: false, mug: false, drop: false, shadow: !sit };
  if (sit) { p.hipL = p.hipR = -1.52; p.kneeL = p.kneeR = 1.45; }
  const reach = (side, x, y, z) => armIK(D, side, x, y - p.y, z, p.lean);           // body-relative target
  const reachW = (side, x, y, z) => armIK(D, side, x * W, y * W - p.y, z * W, p.lean); // world target (desk)
  const shoulderY = () => p.y + D.hipY + D.shY * Math.cos(p.lean);
  const headY = () => p.y + D.hipY + D.headY * Math.cos(p.lean), headZ = () => D.headY * Math.sin(p.lean);
  switch (anim) {
    case 'walk': {
      const s = Math.sin(ph * 9);
      p.hipL = s * 0.55; p.hipR = -s * 0.55; p.kneeL = Math.max(0, -s) * 0.85 + 0.05; p.kneeR = Math.max(0, s) * 0.85 + 0.05;
      p.armL = [-s * 0.5, -0.08, -0.35]; p.armR = [s * 0.5, 0.08, -0.35]; p.y = Math.abs(Math.cos(ph * 9)) * 0.03; p.head = [0, 0, 0]; p.lean = 0.05;
      break;
    }
    case 'type': case 'console': {
      // a big head (look A) leaning in would put its hair or cap brim through the laptop lid: sit straighter
      const big = R > 0.4;
      p.lean = sit ? (big ? 0.06 : 0.2) : 0.1; p.head = [big ? 0.02 : 0.12, 0, 0];
      const y = sit ? 0.82 : 1.0, z = sit ? 0.48 : 0.42, j = Math.sin(ph * 22) * 0.012, j2 = Math.sin(ph * 22 + 1.7) * 0.012;
      p.armL = reachW(-1, -0.11, y + j, z); p.armR = reachW(1, 0.11, y + j2, z);
      break;
    }
    case 'gamepad': {   // a controller in both hands, thumbs busy, leaning into it, swaying with the game (people/gaming.js)
      const m = Math.sin(ph * 0.53);
      p.lean = (sit ? 0.1 : 0.06) + Math.max(0, m) * 0.12; p.tilt = Math.sin(ph * 0.9) * (sit ? 0.06 : 0.03); p.pad = true;
      p.head = [-0.05, 0, Math.sin(ph * 0.9) * 0.05]; if (m > 0.88) p.mouth = 'o';
      const y = p.y + D.hipY + D.shY - 0.3, z = 0.24 + (D.shY - 0.3) * Math.sin(p.lean), j = Math.sin(ph * 25) * 0.007, j2 = Math.sin(ph * 31 + 1) * 0.007;
      p.armL = reach(-1, -0.085, y + j, z); p.armR = reach(1, 0.085, y + j2, z);
      break;
    }
    case 'cue': {   // a shot at the pool table (people/billiards.js): bent low over the cue, the left hand a bridge on the
      // cloth, the right drawing the cue back and through it (P.stroke: 0 at the ball … 1 drawn right back)
      p.lean = 0.62; p.head = [-0.55, 0, 0]; p.hipL = p.hipR = -0.22; p.kneeL = 0.32; p.kneeR = 0.08;
      p.armL = reachW(-1, -0.03, 0.84, 0.6);
      p.armR = reachW(1, 0.09, 0.9, 0.16 - (P.stroke || 0) * 0.18);
      break;
    }
    case 'sing': {  // karaoke (people/karaoke.js): the mic up at the mouth, the other arm out with the song, swaying to it
      const sw = Math.sin(ph * 2.2), up = Math.max(0, Math.sin(ph * 0.7));
      p.mic = true; p.tilt = sw * 0.07; p.head = [-0.12, 0, sw * 0.08]; p.lean = -0.03;
      p.mouth = Math.sin(ph * 7.5) > -0.3 ? 'o' : 'smile';
      p.armR = reach(1, 0.03, headY() - R * 0.62 - 0.11, headZ() + R * 0.85 + 0.05);
      p.armL = [-0.55 - up * 0.9, -0.45 - up * 0.45, -0.3];
      if (!sit) p.y = Math.abs(sw) * 0.015;
      break;
    }
    case 'read': {
      p.lean = 0.04; p.book = true; p.head = [0.3, 0, 0];
      const y = p.y + D.hipY + D.shY - 0.2, z = 0.27 + (D.shY - 0.2) * Math.sin(p.lean);
      p.armL = reach(-1, -0.15, y, z); p.armR = reach(1, 0.15, y, z);
      break;
    }
    case 'board': p.armR = [-1.9 + Math.sin(ph * 6) * 0.12, Math.sin(ph * 3.5) * 0.3, -0.35]; p.armL = [-0.1, -0.1, -0.2]; p.head = [-0.08, 0, 0]; break;
    case 'globe': p.armR = reach(1, 0.22, shoulderY() - 0.08, 0.42 + Math.sin(ph * 2) * 0.03); break;
    case 'hand': p.armR = [0, 2.75 + Math.sin(ph * 7) * 0.12, -0.25]; p.head = [-0.06, 0, 0.1]; p.mouth = 'o'; if (!sit) p.y = Math.abs(Math.sin(ph * 4)) * 0.04; break;
    case 'coffee': {
      p.mug = true; const sip = Math.sin(ph * 1.6) > 0.55;
      p.head = [sip ? -0.15 : 0, sip ? 0 : o.look || 0, 0];
      p.armR = sip ? reach(1, 0.06, headY() - R * 0.55, headZ() + R * 0.95 + 0.06) : reach(1, 0.16, shoulderY() - 0.3, 0.2);
      if (sit) p.armL = reach(-1, -0.14, p.y + D.hipY + 0.06, 0.2);
      break;
    }
    case 'toast': {   // "Một, hai, ba, dô!" at the street-side bar (people/nhau.js): the glass up over the table, then a long drink
      p.mug = true; const up = (ph % 3) < 1.7;
      p.head = [up ? -0.1 : -0.18, 0, 0]; p.mouth = up ? 'o' : 'smile';
      p.armR = up ? reach(1, 0.04, headY() + 0.04, headZ() + R * 0.9 + 0.24) : reach(1, 0.06, headY() - R * 0.55, headZ() + R * 0.95 + 0.06);
      if (sit) p.armL = reach(-1, -0.14, p.y + D.hipY + 0.06, 0.2);
      break;
    }
    case 'laugh': {   // head back, shoulders shaking, a hand on the knee (people/nhau.js)
      const k = Math.abs(Math.sin(ph * 9));
      p.head = [-0.22 - k * 0.06, 0, 0]; p.mouth = 'o'; p.lean = -0.06 + k * 0.03;
      p.armL = reach(-1, -0.16, p.y + D.hipY + 0.1 + k * 0.05, 0.22);
      if (!sit) p.y += k * 0.015;
      break;
    }
    case 'sleep':   // seated: leaning back in a reclined chair, hands folded on the belly (under the blanket)
      p.lid = 1;
      if (sit && o.doze) {   // the midday nap (life/nap.js): forearms folded on the desk, head down on them, cheek to one side
        p.lean = 0.62; p.head = [0.5, 0, 0.42 + Math.sin(ph * 0.9) * 0.02];
        p.armL = reachW(-1, 0.1, 0.84, 0.4); p.armR = reachW(1, -0.1, 0.85, 0.42);
      } else if (sit) {   // hands rest on top of the blanket (floor-relative world target, as the desk poses use)
        p.lean = -0.36; p.head = [-0.05 + Math.sin(ph * 0.9) * 0.02, 0, 0.26];
        p.armL = reachW(-1, -0.09, 0.9, 0.24); p.armR = reachW(1, 0.07, 0.91, 0.26);
      } else { p.lean = 0.08; p.head = [-0.12, 0, 0.3]; p.armL = [-0.25, 0.25, -1.0]; p.armR = [-0.25, -0.25, -1.0]; }
      break;
    case 'wake': {  // stretch and yawn, then sit up
      const k = Math.min(1, Math.sin(ph * 2.2) * 0.5 + 0.6);
      p.lean = -0.15 * k; p.lid = 0.55; p.mouth = 'o'; p.head = [-0.18 * k, 0, 0];
      p.armL = [0, -2.5 * k - 0.2, -0.25]; p.armR = [0, 2.5 * k + 0.2, -0.25];
      break;
    }
    case 'shake': {   // a handshake (people/interns.js): the right hand out at the waist, pumped up and down
      p.armR = reach(1, 0.07, shoulderY() - 0.36 + Math.sin(ph * 13) * 0.025, 0.36);
      p.armL = [0.04, -0.08, -0.15]; p.head = [0.05, 0, 0]; p.lean = 0.03;
      break;
    }
    case 'phone': {   // waiting in a line (the microwave, people/comnha.js): head down over the phone in the right hand
      p.held = 'phone'; p.head = [0.42, o.look ? o.look * 0.3 : 0, 0]; p.lean = 0.04;
      p.armR = reach(1, 0.04, shoulderY() - 0.3, 0.25 + Math.sin(ph * 3) * 0.006);
      p.armL = reach(-1, -0.02, shoulderY() - 0.34, 0.22);
      break;
    }
    case 'tidy': {
      const s = Math.sin(ph * 5) * 0.06;
      p.lean = 0.12; p.head = [0.18, 0, 0];
      if (sit) { p.armL = reachW(-1, -0.16, 0.83, 0.38 + s); p.armR = reachW(1, 0.16, 0.83, 0.38 - s); }
      else { p.armL = reach(-1, -0.16, shoulderY() - 0.25, 0.38 + s); p.armR = reach(1, 0.16, shoulderY() - 0.25, 0.38 - s); }
      break;
    }
    case 'eat': {   // at a table: the left hand steadies the lunch box, the right brings a bite up now and then
      const bite = Math.sin(ph * 1.5) > 0.55;
      p.lean = 0.12; p.head = [bite ? 0.02 : 0.22, 0, 0]; p.mouth = bite ? 'o' : 'smile';
      p.armL = reachW(-1, -0.1, 0.8, 0.4);
      p.armR = bite ? reach(1, 0.04, headY() - R * 0.62, headZ() + R * 0.92 + 0.05) : reachW(1, 0.09, 0.83, 0.42 + Math.sin(ph * 6) * 0.02);
      break;
    }
    case 'sweat': p.armL = [-0.15, -0.3, -0.5]; p.armR = [-0.15, 0.3, -0.5]; p.tilt = Math.sin(ph * 30) * 0.04; p.head = [-0.1, 0, 0]; p.drop = true; p.mouth = 'o'; break;
    case 'slam': {   // second failure in a row: both fists come down on the desk (idea from agents-at-work's "temper")
      const k = Math.abs(Math.sin(ph * 7));
      p.lean = sit ? 0.28 : 0.12; p.head = [0.18, 0, Math.sin(ph * 14) * 0.06]; p.mouth = 'o'; p.drop = true;
      if (sit) { const y = 0.82 + 0.26 * k; p.armL = reachW(-1, -0.14, y, 0.36); p.armR = reachW(1, 0.14, y, 0.36); }
      else { p.armL = [-0.2 - 1.2 * k, -0.2, -0.4]; p.armR = [-0.2 - 1.2 * k, 0.2, -0.4]; }
      break;
    }
    case 'celebrate': p.armL = [0, -2.6, -0.3]; p.armR = [0, 2.6, -0.3]; p.y += Math.abs(Math.sin(ph * 8)) * 0.35; p.mouth = 'o'; p.lean = -0.08; break;
    case 'clap': {   // applause: the hands meet in front of the chest, quickly
      const s = Math.abs(Math.sin(ph * 13)) * 0.08, y = shoulderY() - 0.2;
      p.armL = reach(-1, -0.03 - s, y, 0.3); p.armR = reach(1, 0.03 + s, y, 0.3); p.mouth = 'o'; p.head = [-0.06, 0, 0];
      if (!sit) p.y += Math.abs(Math.sin(ph * 6.5)) * 0.02;
      break;
    }
    case 'stomp': {   // compaction: hop on the waste bin
      const k = Math.abs(Math.sin(ph * 7));
      p.hipL = p.hipR = -0.25 * (1 - k); p.kneeL = p.kneeR = 0.5 * (1 - k); p.y = k * 0.24; p.shadow = true;
      p.armL = [0, -1.15, -0.4]; p.armR = [0, 1.15, -0.4]; p.lean = 0.12; p.head = [0.35, 0, 0]; p.mouth = 'o';
      break;
    }
    case 'think': p.armR = reach(1, 0.03, headY() - R * 0.85, headZ() + R * 0.8 + 0.04); p.head = [0, 0, Math.sin(ph * 1.3) * 0.12]; break;
    case 'pray': {   // at the altar (life/altar.js): incense held in both hands before the chest, three slow bows
      const bow = Math.max(0, Math.sin(ph * 1.7)) * 0.34;
      p.lean = bow; p.head = [0.12 + bow * 0.4, 0, 0]; p.lid = bow > 0.2 ? 1 : 0;
      p.armL = reach(-1, -0.03, shoulderY() - 0.24, 0.26); p.armR = reach(1, 0.03, shoulderY() - 0.22, 0.26);
      break;
    }
    case 'paddle': {   // pickleball (people/pickle.js): the ready position, knees bent, the paddle up in front; P.swing (the
      // court's, world/backdrops/street-pickle.js: about 0.3 drawn back, 1.05 meeting the ball, 1.6 the follow-through)
      // swings it, P.shuffle the feet
      const sw = P.swing ?? 0.9, a = sw * 1.3 - 0.6, mv = P.shuffle ? Math.sin(ph * 14) : 0;
      p.lean = 0.14; p.hipL = -0.32 + mv * 0.3; p.hipR = -0.32 - mv * 0.3; p.kneeL = p.kneeR = 0.5; p.y = -0.035 + Math.abs(mv) * 0.025;
      p.visor = true; p.held = 'paddle'; p.head = [-0.08, 0, 0];
      p.armR = reach(1, 0.2 - Math.max(0, a - 0.6) * 0.12, shoulderY() - Math.cos(a) * 0.3, headZ() * 0.3 + Math.sin(a) * 0.3 + 0.04);
      p.armL = [-0.55, -0.3, -0.7];
      break;
    }
    case 'photo': {   // a silly pose in the photo booth (people/photobooth.js), P.photo: 'v' a V by the face, 'heart' arms in
      // a heart over the head, 'cheek' both hands on the cheeks (an "o"), 'jump' arms up and a hop
      const k = P.photo || 'v';
      if (k === 'v') { p.armR = reach(1, 0.12, headY() - R * 0.1, headZ() + R * 0.75); p.armL = [-0.2, -0.5, -0.6]; p.head = [0, 0, 0.18]; p.tilt = 0.06; }
      else if (k === 'heart') { p.armL = [-2.75, -0.55, -1.3]; p.armR = [-2.75, 0.55, -1.3]; p.head = [-0.05, 0, 0]; }
      else if (k === 'cheek') { p.armL = reach(-1, -R * 0.75, headY() - R * 0.2, headZ() + R * 0.55); p.armR = reach(1, R * 0.75, headY() - R * 0.2, headZ() + R * 0.55); p.mouth = 'o'; p.head = [0, 0, -0.12]; }
      else { p.armL = [0, -2.6, -0.3]; p.armR = [0, 2.6, -0.3]; p.y += Math.abs(Math.sin(ph * 7)) * 0.18; p.mouth = 'o'; }
      break;
    }
    case 'film': {   // filming the game on a phone (people/pickle.js): held up in both hands in front of the face
      p.visor = true; p.held = 'phone'; p.head = [0.05, 0, 0]; p.lean = -0.02;
      const y = headY() - R * 0.35, z = headZ() + R * 0.9 + 0.1;
      p.armR = reach(1, 0.03, y, z); p.armL = reach(-1, -0.05, y, z);
      break;
    }
    case 'mop': {   // the evening cleaner (staff.js): both hands down the mop handle, swinging it side to side
      const sw = Math.sin(ph * 3.2) * 0.1;
      p.lean = 0.14; p.head = [0.24, 0, 0];
      p.armL = reach(-1, 0.03 + sw, shoulderY() - 0.2, 0.3); p.armR = reach(1, 0.06 + sw, shoulderY() - 0.44, 0.34);
      break;
    }
    default:
      if (sit) { p.armL = reach(-1, -0.14, p.y + D.hipY + 0.07, 0.24); p.armR = reach(1, 0.14, p.y + D.hipY + 0.07, 0.24); }
      else { p.armL = [Math.sin(ph * 1.1) * 0.04, -0.08, -0.15]; p.armR = [-Math.sin(ph * 1.1) * 0.04, 0.08, -0.15]; }
  }
  // o.carry: a takeaway drink held in front of the chest (sipped instead of the mug), or a carrier bag hanging from the
  // left hand, that arm swinging less for the weight
  // (the stores' food is held, and eaten, the same way: P.held)
  if (o.carry === 'mug') { p.mug = true; if (anim !== 'coffee') p.armR = reach(1, 0.1, shoulderY() - 0.32, 0.24); }
  if (P.held[o.carry]) { p.held = o.carry; if (anim === 'coffee') p.mug = false; else p.armR = reach(1, 0.1, shoulderY() - 0.32, 0.24); }
  if (o.carry === 'bag' || o.carry === 'grocery' || o.carry === 'lunchbag') { p[o.carry] = true; p.armL = [anim === 'walk' ? -Math.sin(ph * 9) * 0.14 : 0.06, -0.14, -0.12]; }
  // a parcel (staff.js puts the box on the chest): held in both hands in front
  if (o.carry === 'box') { p.armL = reach(-1, -0.19, shoulderY() - 0.4, 0.3); p.armR = reach(1, 0.19, shoulderY() - 0.4, 0.3); }
  if (o.wave) { p.armL = [-0.1, -2.5, -0.35 - Math.max(0, Math.sin(ph * 12)) * 0.6]; p.mouth = 'smile'; }
  if (o.blink) p.lid = 1;
  p.breathe = 1 + Math.sin(ph * 2.2) * 0.018;
  return p;
}

// Ease the rig toward a pose; returns the root height to use (sitting raises it onto the seat).
export function applyChibiPose(P, p, dt) {
  const k = Math.min(1, dt * 12);
  const to = (obj, key, v) => { obj[key] += (v - obj[key]) * k; };
  to(P.legL.hip.rotation, 'x', p.hipL); to(P.legR.hip.rotation, 'x', p.hipR);
  to(P.legL.knee.rotation, 'x', p.kneeL); to(P.legR.knee.rotation, 'x', p.kneeR);
  for (const [A, v] of [[P.armL, p.armL], [P.armR, p.armR]]) { to(A.sh.rotation, 'x', v[0]); to(A.sh.rotation, 'z', v[1]); to(A.el.rotation, 'x', v[2]); }
  if (P.aodaiFront) to(P.aodaiFront.rotation, 'x', -0.9 * Math.max(0, -p.hipL, -p.hipR));
  if (P.aodaiBack) to(P.aodaiBack.rotation, 'x', 0.9 * Math.max(0, p.hipL, p.hipR));
  if (P.skirtFront || P.skirtBack) {
    const sw = P.skirtWalk ?? 0.35;
    const sitK = Math.max(0, Math.min(1, (Math.min(-p.hipL, -p.hipR) - 0.8) / 0.6));
    const seatedSkirt = -P.legL.hip.rotation.x > 0.87 && -P.legR.hip.rotation.x > 0.87;
    if (P.peplums) {
      for (const pm of P.peplums) pm.visible = !seatedSkirt;
    }
    if (P.skirtSit) {
      for (const m of P.skirtSit) m.visible = seatedSkirt;
    }
    if (P.skirtBridge) {
      P.skirtBridge.rotation.x = (P.legL.hip.rotation.x + P.legR.hip.rotation.x) * 0.5;
    }
    if (P.skirtFront) {
      P.skirtFront.visible = !seatedSkirt;
      const walkRx = -sw * Math.max(0, -p.hipL, -p.hipR);
      const sitRx = -(P.skirtSitFront ?? 0.96) - p.lean;
      to(P.skirtFront.rotation, 'x', walkRx * (1 - sitK) + sitRx * sitK);
      to(P.skirtFront.position, 'y', 0.02 * (1 - sitK) + 0.015 * sitK);
      to(P.skirtFront.position, 'z', (P.skirtSitZ ?? 0.05) * sitK);
      to(P.skirtFront.scale, 'y', 1 - 0.1 * sitK);
    }
    if (P.skirtBack) {
      P.skirtBack.visible = !seatedSkirt;
      const walkRx = sw * Math.max(0, p.hipL, p.hipR);
      const sitRx = (P.skirtSitBack ?? 0.58) - p.lean;
      to(P.skirtBack.rotation, 'x', walkRx * (1 - sitK) + sitRx * sitK);
      to(P.skirtBack.scale, 'y', 1 - (1 - (P.skirtBackSquash ?? 0.44)) * sitK);
    }
  }
  to(P.spine.rotation, 'x', p.lean);
  to(P.head.rotation, 'x', p.head[0]); to(P.head.rotation, 'z', p.head[2]);
  P.head.rotation.y += (p.head[1] - P.head.rotation.y) * Math.min(1, dt * 3);
  if (P.backHair) {
    const tilt = P.head.rotation.x + P.spine.rotation.x;
    P.backHair.rotation.x = Math.max(-0.55, Math.min(0.18, -tilt * 0.85));
  }
  P.lid = (P.lid || 0) + ((p.lid ? 1 : 0) - (P.lid || 0)) * Math.min(1, dt * 30);
  for (const { ball, lash } of P.blink) {
    ball.scale.y = 1 - 0.9 * P.lid;
    if (lash) { lash.position.y = -0.02 * (P.D.R * 0.21 / 0.068) * P.lid; lash.scale.y = 1.06 * (1 - 0.58 * P.lid); }
  }
  P.torso.scale.y = p.breathe;
  P.mouthSmile.visible = p.mouth === 'smile'; P.mouthO.visible = p.mouth === 'o';
  P.mug.rotation.set(-(P.armR.sh.rotation.x + P.armR.el.rotation.x + P.spine.rotation.x), 0, -P.armR.sh.rotation.z);
  for (const k in P.held) { const g = P.held[k]; g.visible = p.held === k; if (g.visible) g.rotation.copy(P.mug.rotation); }
  P.bag.rotation.set(-(P.armL.sh.rotation.x + P.armL.el.rotation.x + P.spine.rotation.x), 0, -P.armL.sh.rotation.z);   // (hangs straight down)
  P.grocery.rotation.copy(P.bag.rotation); P.lunchbag.rotation.copy(P.bag.rotation);
  P.mic.visible = !!p.mic; if (p.mic) P.mic.rotation.copy(P.mug.rotation);   // (upright in the hand, like the mug)
  if (P.visor) P.visor.visible = !!p.visor;
  P.book.visible = p.book; P.pad.visible = !!p.pad; P.mug.visible = p.mug; P.drop.visible = p.drop; P.shadow.visible = p.shadow;
  P.bag.visible = !!p.bag; P.grocery.visible = !!p.grocery; P.lunchbag.visible = !!p.lunchbag;
  const st = P.steamOf[p.held];   // (the noodles, a box from the microwave)
  if (st) { const u = (performance.now() / 1600) % 1; st.position.y = 0.11 + u * 0.12; st.material.opacity = 0.5 * (1 - u) * Math.min(1, u * 6); st.scale.setScalar(0.08 + u * 0.1); }
  if (p.drop) P.drop.position.y = P.D.hipY + P.D.headY + P.D.R * 0.6 - ((performance.now() / 1000) * 1.3 % 1) * 0.3;
  return p.y;
}
