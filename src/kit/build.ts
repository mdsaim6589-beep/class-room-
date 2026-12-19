// Cartoon Shorts Kit · Character Builder
// Unified 3D-attached character rig from Pose3 + Style3 + Env:
// - Head = rigidly anchored 3D skin + BackSide plum ink shell + conforming 3D curved face shell + 3D hair/bangs/hats;
// - Torso = narrow or heavy-set bean swept along the 3D spine with cylinder-wrapped clothes + optional 3D swinging tie / chest bow;
// - Limbs = curved ink tubes through 2-bone IK joints; dark ball hands; painted shoes/boots;
// - Cloth & Hair = 2-tier coupled pendulum chain (mid + tip) with per-vertex leg-capsule collision pushout.
import * as THREE from "three";
import { DIM, solvePose, type Joints, type Pose3, type V3 } from "./skeleton";
import {
  applySiteLight,
  paintMat,
  faceMat,
  inkMat,
  faceTex,
  clothesTex,
  blobTex,
  INK,
  type Layer,
  type SiteLight,
  type Mark,
} from "./paint";
import { makeHat, makeHair, type Hat, type Hair } from "./hats";
import { makeHeldProp } from "./props";
import { resolveClothVertexCollisions, sampleChainSway, type LegCapsule } from "./clothPhysics";
import {
  buildGlovedHand,
  computeGlovedHandPlacement,
  inferHandPose,
  resolveGloveStyle,
  type GloveStyle,
} from "./hands";

export interface Style3 {
  skin: string;
  skinShade: [number, number, number];
  width?: number;
  belly?: number;
  headScale?: [number, number];
  cheekFull?: number;
  limbScale?: number;
  clothes: Layer[];
  hat?: Hat | null;
  hair?: Hair;
  mark?: Mark;
  seed?: number;
  /** Unified seamless 3D open coat / cropped jacket from upturned collar continuously down to hem (Okabe & Kurisu — zero 2-part seam!). */
  coatTail?: {
    color: string;
    lining?: string;
    lapelColor?: string;
    collarHeight?: number;
    /** Length below waist (s=0.34). Use ~0.88 for knee-length lab coat (Okabe), ~0.04 for cropped jacket (Kurisu). */
    length?: number;
    openAngle?: number;
    flare?: number;
    /** Optional chest pocket + pen or buttons painted right onto the continuous 3D coat. */
    pocketPen?: { color: string; pocketColor: string };
    buttons?: { color: string; n: number };
    startS?: number;
  };
  /** Deprecated separate collar (now seamlessly welded into coatTail top). Kept optional for type compatibility. */
  coatCollar?: { color: string; height?: number };
  /** Unified seamless 3D A-line dress/robe from collar continuously down to swinging hem (Mayuri tunic, Luka miko hakama, Faris maid uniform). */
  tunicSkirt?: {
    color: string;
    skirtColor?: string;
    trimColor?: string;
    collarColor?: string;
    buttonColor?: string;
    pattern?: "tunic" | "hakama" | "maid";
    length?: number;
    flare?: number;
    startS?: number;
  };
  /** Physics-swinging 3D loosely knotted necktie (Kurisu's red tie) */
  swingTie?: { color: string; length?: number; width?: number };
  /** Physics-swinging 3D chest ribbon bow with fluttering tails (Mayuri's navy bow) */
  chestRibbon?: { color: string; length?: number };
  /** Optional 3D painted upper-arm rolled jacket sleeves with cuffs (Kurisu's anime tan blazer sleeves) */
  upperSleeve?: { color: string; cuffColor?: string; coverage?: number };
  /** Tailored outfit-matched 5-finger gloves (automatically inferred from outfit if omitted). */
  glove?: GloveStyle;
  legColor?: string;
  /** Render a thin BackSide plum ink outline around light/white sock legs (e.g. Faris & Luka #EAE5DC). */
  legOutline?: boolean;
  /** Optional rim light override (e.g. ~0.32 on SERN Rounder so dark charcoal armor reads in night rooms). */
  rimLight?: number;
  shoeColor?: string;
  bootCuff?: number;
  size?: number;
}

export interface Env {
  cam: V3;
  light: V3;
  ground?: number;
  /** Optional bench/chair top surface in kit D units so seated dresses & coats drape cleanly ON the seat instead of slicing through it. */
  seatSurface?: number;
  shadow?: string;
  shadowStrength?: number;
  shadowLength?: number;
  site?: SiteLight;
}

function beanProfile(q: number): { s: number; r: number } {
  const M = DIM;
  if (q < 0.3) {
    const a = (-Math.PI / 2) * (1 - q / 0.3);
    return { s: M.sb * (1 + Math.sin(a)), r: M.rmax * Math.pow(Math.cos(a), 0.72) };
  }
  if (q < 0.75) {
    const t = (q - 0.3) / 0.45;
    const e = (1 - Math.cos(Math.PI * t)) / 2;
    return { s: M.sb + (M.st - M.sb) * t, r: M.rmax + (M.rtop - M.rmax) * e };
  }
  const a = ((q - 0.75) / 0.25) * (Math.PI / 2);
  return { s: M.st + (M.spineLen - M.st) * Math.sin(a), r: M.rtop * Math.cos(a) };
}

/** Exact torso radius at height s in [0..spineLen] so seamless 3D garments hug the torso with zero step. */
function beanRadiusAtS(s: number): number {
  const M = DIM;
  if (s <= M.sb) {
    const u = Math.min(1, Math.max(0, s / M.sb));
    const sinA = u - 1;
    const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
    return M.rmax * Math.pow(cosA, 0.72);
  }
  if (s <= M.st) {
    const t = (s - M.sb) / (M.st - M.sb);
    const e = (1 - Math.cos(Math.PI * t)) / 2;
    return M.rmax + (M.rtop - M.rmax) * e;
  }
  const u = Math.min(1, Math.max(0, (s - M.st) / (M.spineLen - M.st)));
  return M.rtop * Math.sqrt(Math.max(0, 1 - u * u));
}

/** Inverse mapping from spine height s in [0..spineLen] to bean profile parameter q in [0..1]. */
export function beanQAtS(s: number): number {
  const M = DIM;
  if (s <= M.sb) {
    const u = Math.min(1, Math.max(0, s / M.sb));
    const a = Math.asin(Math.max(-1, Math.min(1, u - 1)));
    return 0.3 * (1 + a / (Math.PI / 2));
  }
  if (s <= M.st) {
    return 0.3 + 0.45 * ((s - M.sb) / (M.st - M.sb));
  }
  const u = Math.min(1, Math.max(0, (s - M.st) / (M.spineLen - M.st)));
  return 0.75 + 0.25 * (Math.asin(u) / (Math.PI / 2));
}

/**
 * Exact outer torso radius envelope matching `beanGeo` (including belly expansion, front belly bulge,
 * and camera-facing width modulation) so coats, dresses, ties, and ribbons never experience belly poke-through.
 */
export function torsoOuterRadiusAt(s: number, cosA: number, bodyW: number, belly: number): number {
  const q = beanQAtS(s);
  const bellyBand =
    belly > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.04) / 0.78))), 1.15) : 0;
  const curveMax = 0.062 * Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.08) / 0.62)));
  const base = beanRadiusAtS(s) * (bodyW + belly * 0.55 * bellyBand) * (1 + curveMax);
  const frontBulge = belly > 0 ? belly * 0.24 * bellyBand * Math.max(0, cosA) : 0;
  return base + frontBulge;
}

const QS: number[] = [];
for (let i = 0; i <= 5; i++) QS.push((0.3 * i) / 5);
for (let i = 1; i <= 9; i++) QS.push(0.3 + (0.45 * i) / 9);
for (let i = 1; i <= 4; i++) QS.push(0.75 + (0.25 * i) / 4);
const SEG_A = 24;

function randS(s: number, i: number): number {
  const v = Math.sin(s * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

const seedWeakCache = new WeakMap<Style3, number>();
const clothesKeyWeakCache = new WeakMap<Style3, string>();
const faceMatWeakCache = new WeakMap<THREE.Texture, THREE.MeshStandardMaterial>();

function seedOf(sty: Style3): number {
  if (sty.seed !== undefined) return sty.seed;
  const cached = seedWeakCache.get(sty);
  if (cached !== undefined) return cached;
  const t = JSON.stringify([sty.clothes, sty.hat ?? 0, sty.hair ?? 0]);
  let h = 7;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973;
  seedWeakCache.set(sty, h);
  return h;
}

function clothesKeyOf(sty: Style3): string {
  const cached = clothesKeyWeakCache.get(sty);
  if (cached !== undefined) return cached;
  const key = JSON.stringify(sty.clothes);
  clothesKeyWeakCache.set(sty, key);
  return key;
}

function beanGeo(
  jt: Joints,
  extra: number,
  width = 1,
  toCam?: THREE.Vector3,
  seed = 0,
  belly = 0
): THREE.BufferGeometry {
  const lat = new THREE.Vector3();
  const rad = new THREE.Vector3();
  const shapeAmp = toCam ? 0.04 + 0.02 * randS(seed, 4) : 0;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();

  QS.forEach((q) => {
    const bellyBand = belly > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.04) / 0.78))), 1.15) : 0;
    const pf = (t: number) => {
      const o = beanProfile(t);
      const b = belly > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.04) / 0.78))), 1.15) : 0;
      return { s: o.s, r: o.r * (width + belly * 0.55 * b) };
    };
    const a0 = pf(Math.max(0, q - 1e-3));
    const a1 = pf(Math.min(1, q + 1e-3));
    const a = pf(q);
    let ds = a1.s - a0.s;
    let dr = a1.r - a0.r;
    const l = Math.hypot(ds, dr) || 1;
    ds /= l;
    dr /= l;
    const nr = ds;
    const nt = -dr;
    const { p: c, tan } = jt.spine(a.s / DIM.spineLen);
    e1.copy(jt.front).addScaledVector(tan, -jt.front.dot(tan)).normalize();
    e2.crossVectors(tan, e1);
    if (toCam) lat.crossVectors(tan, toCam).normalize();
    const curve = shapeAmp * Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.08) / 0.62)));
    const bottom = q < 0.3 ? Math.pow(1 - q / 0.3, 1.5) : 0;
    for (let j = 0; j <= SEG_A; j++) {
      const ang = (j / SEG_A - 0.5) * Math.PI * 2;
      const co = Math.cos(ang);
      const si = Math.sin(ang);
      n.set(0, 0, 0).addScaledVector(e1, co * nr).addScaledVector(e2, si * nr).addScaledVector(tan, nt);
      const side = toCam ? rad.set(0, 0, 0).addScaledVector(e1, co).addScaledVector(e2, si).dot(lat) : 0;
      const frontBulge = belly > 0 ? belly * 0.24 * bellyBand * Math.max(0, co) : 0;
      const r = a.r * (1 + side * curve) + frontBulge;
      const thick = toCam ? (1 + 0.48 * side) * (1 - bottom) + 1.62 * bottom : 1;
      p.copy(c)
        .addScaledVector(e1, co * r)
        .addScaledVector(e2, si * r)
        .addScaledVector(n, extra * thick * (1 + (toCam ? 0.08 : 0.2) * Math.sin(q * 13 + 1)));
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(j / SEG_A, a.s / DIM.spineLen);
    }
  });
  const W = SEG_A + 1;
  for (let i = 0; i < QS.length - 1; i++) {
    for (let j = 0; j < SEG_A; j++) {
      const a = i * W + j;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const cache = new Map<string, unknown>();
function once<T>(key: string, f: () => T): T {
  if (!cache.has(key)) cache.set(key, f());
  return cache.get(key) as T;
}

function frame(jt: Joints, s: number) {
  const { p, tan } = jt.spine(s / DIM.spineLen);
  const e1 = jt.front.clone().addScaledVector(tan, -jt.front.dot(tan)).normalize();
  return { p, tan, e1, e2: new THREE.Vector3().crossVectors(tan, e1) };
}

const headShape = (a: number, s: number) =>
  0.99 + 0.01 * Math.cos(2 * a - 6.283 * randS(s, 1)) + 0.007 * Math.cos(3 * a - 6.283 * randS(s, 2));

function headSurfacePoint(
  ux: number,
  uy: number,
  uz: number,
  seed: number,
  cheekFull: number,
  extra: number
): [number, number, number] {
  const m = headShape(Math.atan2(uy, ux), seed);
  const lower = uy < 0 ? Math.sin(Math.min(1, -uy) * Math.PI) : 0;
  const ch = 1 + cheekFull * lower;
  const chinExtra = extra > 0 ? extra * (1 + 0.34 * Math.max(0, -uy)) : extra;
  const rx = DIM.headR * m * ch + chinExtra;
  const ry = DIM.headR * DIM.headH * m + chinExtra;
  const rz = DIM.headR * m + chinExtra;
  return [ux * rx, uy * ry, uz * rz];
}

function skinGeo(s: number, cheekFull = 0, extra = 0): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 44, 28);
  const q = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < q.count; i++) {
    const [px, py, pz] = headSurfacePoint(q.getX(i), q.getY(i), q.getZ(i), s, cheekFull, extra);
    q.setXYZ(i, px, py, pz);
  }
  g.computeVertexNormals();
  return g;
}

function faceShellGeo(s: number, cheekFull = 0, faceY = 0): THREE.BufferGeometry {
  const Nu = 32;
  const Nv = 28;
  const phiMax = 1.04;
  const thMin = 0.56;
  const thMax = 2.58;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const EPS = 0.0085;
  for (let j = 0; j <= Nv; j++) {
    const vt = j / Nv;
    const th = thMin + (thMax - thMin) * vt;
    const sinTh = Math.sin(th);
    const cosTh = Math.cos(th);
    const arcY = DIM.headR * DIM.headH * (Math.PI / 2 - th);
    for (let i = 0; i <= Nu; i++) {
      const ut = i / Nu;
      const phi = -phiMax + 2 * phiMax * ut;
      const ux = sinTh * Math.sin(phi);
      const uy = cosTh;
      const uz = sinTh * Math.cos(phi);
      const [px, py, pz] = headSurfacePoint(ux, uy, uz, s, cheekFull, EPS);
      pos.push(px, py, pz);
      const arcX = DIM.headR * phi;
      uv.push(0.5 + arcX / 1.05, 0.5 + (arcY + faceY) / 1.05);
    }
  }
  const W = Nu + 1;
  for (let j = 0; j < Nv; j++) {
    for (let i = 0; i < Nu; i++) {
      const a = j * W + i;
      const b = a + W;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function curveJ(h: THREE.Vector3, c: THREE.Vector3, m: THREE.Vector3): THREE.Vector3[] {
  const p1 = h.clone().lerp(c, 0.7);
  const p2 = c.clone().lerp(m, 0.5);
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const u = 1 - t;
    out.push(
      h
        .clone()
        .multiplyScalar(u * u * u)
        .addScaledVector(p1, 3 * u * u * t)
        .addScaledVector(p2, 3 * u * t * t)
        .addScaledVector(m, t * t * t)
    );
  }
  return out;
}

/** Soften floor-drape pushout over the bottom 0.08D above floorY using a C1 smoothstep curve. */
export function applySoftFloorDrape(
  p: THREE.Vector3,
  dirX: number,
  dirZ: number,
  floorY: number,
  band = 0.08,
  spread = 0.44
): THREE.Vector3 {
  const topY = floorY + band;
  if (p.y >= topY) return p;
  const t = Math.min(1, Math.max(0, (topY - p.y) / Math.max(1e-5, band)));
  const s = t * t * (3 - 2 * t);
  const under = Math.max(0, floorY - p.y);
  const push = band * 0.36 * s + under * spread;
  p.x += dirX * push;
  p.z += dirZ * push;
  p.y = under > 0 ? floorY : p.y + band * 0.06 * s * (1 - t);
  return p;
}

/** Average normals between i = 0 and i = cols on every row to remove the back vertical seam on closed garments. */
export function averageSeamNormals(ge: THREE.BufferGeometry, rows: number, cols: number): void {
  const nAttr = ge.attributes.normal as THREE.BufferAttribute | undefined;
  if (!nAttr) return;
  const stride = cols + 1;
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    const idx0 = j * stride;
    const idx1 = idx0 + cols;
    n0.fromBufferAttribute(nAttr, idx0);
    n1.fromBufferAttribute(nAttr, idx1);
    n0.add(n1);
    if (n0.lengthSq() > 1e-8) n0.normalize();
    nAttr.setXYZ(idx0, n0.x, n0.y, n0.z);
    nAttr.setXYZ(idx1, n0.x, n0.y, n0.z);
  }
  nAttr.needsUpdate = true;
}

const _forearm = new THREE.Vector3();
const _wristX = new THREE.Vector3();
const _wristY = new THREE.Vector3();
const _wristMat = new THREE.Matrix4();
const _localEuler = new THREE.Euler(0, 0, 0, "YXZ");
const _localQuat = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);

/** Compute held-prop orientation aligned with forearm vector (hand - elbow) plus wrist-local yaw/pitch/tilt offsets. */
export function computeForearmPropQuaternion(
  elbow: THREE.Vector3,
  hand: THREE.Vector3,
  fallbackFront: THREE.Vector3,
  yaw = 0,
  pitch = 0,
  tilt = 0
): THREE.Quaternion {
  _forearm.subVectors(hand, elbow);
  if (_forearm.lengthSq() < 1e-6) {
    _forearm.copy(fallbackFront);
  }
  _forearm.normalize();

  const upRef = Math.abs(_forearm.y) > 0.92 ? fallbackFront : _worldUp;
  _wristX.crossVectors(upRef, _forearm);
  if (_wristX.lengthSq() < 1e-6) {
    _wristX.set(1, 0, 0);
  } else {
    _wristX.normalize();
  }
  _wristY.crossVectors(_forearm, _wristX).normalize();
  _wristMat.makeBasis(_wristX, _wristY, _forearm);

  const q = new THREE.Quaternion().setFromRotationMatrix(_wristMat);
  _localEuler.set(pitch, yaw, tilt, "YXZ");
  _localQuat.setFromEuler(_localEuler);
  return q.multiply(_localQuat);
}

function setSolidCastShadow(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material | undefined;
    const isOutlineOrUnlit = Boolean(
      mat && (mat.side === THREE.BackSide || mat instanceof THREE.MeshBasicMaterial)
    );
    mesh.castShadow = !isOutlineOrUnlit;
    mesh.receiveShadow = !isOutlineOrUnlit;
  });
}

function stroke(
  g: THREE.Group,
  trash: THREE.BufferGeometry[],
  pts: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  castShadow = true
) {
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const geo = new THREE.TubeGeometry(curve, pts.length > 2 ? 16 : 5, radius, 6, false);
  trash.push(geo);
  const tube = new THREE.Mesh(geo, mat);
  tube.castShadow = castShadow;
  tube.receiveShadow = castShadow;
  g.add(tube);
  const ball = once("ball", () => new THREE.SphereGeometry(1, 10, 8));
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const m = new THREE.Mesh(ball, mat);
    m.position.copy(p);
    m.scale.setScalar(radius);
    m.castShadow = castShadow;
    m.receiveShadow = castShadow;
    g.add(m);
  }
}

export function buildCharacter(pose: Pose3, sty: Style3, env: Env): THREE.Group {
  const M = DIM;
  const g = new THREE.Group();
  const trash: (THREE.BufferGeometry | THREE.Texture | THREE.Material)[] = [];
  const cam = new THREE.Vector3(...env.cam);
  const toCam0 = cam.clone().sub(new THREE.Vector3(pose.hips[0], pose.hips[1] + 1.5, pose.hips[2])).normalize();
  const bodyW = sty.width ?? 1;
  const belly = sty.belly ?? 0;
  const jt = solvePose(pose, toCam0, bodyW + belly * 0.25, sty.headScale);
  const seed = seedOf(sty);
  const limbInkMat = once("limbInk", () =>
    paintMat({ color: INK, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.08 })
  );
  const inkInner = once("inkB", () => inkMat(INK, THREE.BackSide));
  const gloveStyle = resolveGloveStyle(sty);
  const isLightHex = (hex?: string) => {
    if (!hex || !hex.startsWith("#") || hex.length < 7) return false;
    const c = parseInt(hex.slice(1, 7), 16);
    const lum = (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
    return lum > 0.62;
  };
  const outlinedLegs = Boolean(sty.legOutline || isLightHex(sty.legColor));
  const legMat: THREE.Material = sty.legColor
    ? once(`leg|${sty.legColor}`, () =>
        paintMat({
          color: sty.legColor!,
          roughness: 0.94,
          metalness: 0.0,
          envMapIntensity: 0.08,
          light: env.light,
        })
      )
    : limbInkMat;
  const limbR = M.stroke * (sty.limbScale ?? 1);
  const sway = pose.clothSway;
  const bg = trash as THREE.BufferGeometry[];

  // --- Torso: bean swept along spine with cylinder-wrapped inner clothes ---
  const cKey = clothesKeyOf(sty);
  const clothesMap = once(`clothesTex|${cKey}`, () => clothesTex(sty.clothes, M.spineLen));
  const clothesMat = once(`clothesMat|${cKey}`, () =>
    paintMat({
      map: clothesMap,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
      light: env.light,
    })
  );
  const gT = beanGeo(jt, 0, bodyW, toCam0, seed, belly);
  // When tunicSkirt wraps the entire torso, its own dressInkMesh outlines the torso cleanly—skip torsoInk to prevent black bleed-through!
  // When coatTail wraps the torso, slim torsoInk so it stays strictly inside coatPad while still outlining the open shirt front.
  const torsoInkExtra = sty.coatTail ? M.inkTorso * 0.54 : M.inkTorso;
  const gTh = sty.tunicSkirt ? null : beanGeo(jt, torsoInkExtra, bodyW, toCam0, seed, belly);
  trash.push(gT);
  if (gTh) trash.push(gTh);
  const torsoMesh = new THREE.Mesh(gT, clothesMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  g.add(torsoMesh);
  if (gTh) {
    const torsoInk = new THREE.Mesh(gTh, inkInner);
    torsoInk.castShadow = false;
    torsoInk.receiveShadow = false;
    g.add(torsoInk);
  }

  // --- Optional 3D physics-swinging necktie (conforms smoothly along bent spine & belly so it NEVER clips!) ---
  if (sty.swingTie) {
    const tie = sty.swingTie;
    const tieStartS = 1.0;
    const mt = frame(jt, tieStartS);
    const len = tie.length ?? 0.56;
    const baseW = tie.width ?? 0.088;
    const tieGarmentPad = sty.tunicSkirt ? 0.072 : 0.032;
    const chestR = torsoOuterRadiusAt(tieStartS, 1, bodyW, belly) + tieGarmentPad;
    const anchor = mt.p.clone().addScaledVector(mt.e1, chestR);

    const tieMat = once(`tieMat|${tie.color}`, () =>
      paintMat({
        color: tie.color,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
        side: THREE.DoubleSide,
      })
    );

    const ball = once("ball", () => new THREE.SphereGeometry(1, 10, 8));
    const knotM = new THREE.Mesh(ball, tieMat);
    knotM.scale.set(0.044 * 1.1, 0.044 * 0.88, 0.044 * 0.72);
    knotM.position.copy(anchor);
    knotM.castShadow = true;
    knotM.receiveShadow = true;
    const knotI = new THREE.Mesh(ball, inkInner);
    knotI.scale.set(0.06 * 1.1, 0.06 * 0.88, 0.06 * 0.72);
    knotI.position.copy(anchor);
    knotI.castShadow = false;
    knotI.receiveShadow = false;
    g.add(knotM, knotI);

    const makeTieBlade = (extra: number) => {
      const Nv = 10;
      const pos: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= Nv; j++) {
        const t = j / Nv;
        const sw = sampleChainSway(sway, t);
        const halfW =
          (t < 0.8 ? baseW * (0.36 + 0.64 * (t / 0.8)) : baseW * (1 - (t - 0.8) / 0.2)) + extra;
        // Follow the actual bent spine & belly radius at each vertical slice so leaning/chubby builds never clip the tie!
        const sAtT = Math.max(0.18, tieStartS - len * t);
        const fr = frame(jt, sAtT);
        const bodyFrontR = torsoOuterRadiusAt(sAtT, 1, bodyW, belly) + tieGarmentPad;
        const frontOff = 0.012 + 0.018 * Math.sin(t * Math.PI) + Math.max(0, sw.billow * 0.22 + sw.z * 0.16);
        const center = fr.p
          .clone()
          .addScaledVector(fr.e1, bodyFrontR + frontOff)
          .addScaledVector(fr.e2, sw.x * 0.30);
        // Keep seated tie neatly above wooden bench seat
        if (env.seatSurface !== undefined && center.y < env.seatSurface + 0.04) {
          center.y = env.seatSurface + 0.04;
        }
        const left = center.clone().addScaledVector(fr.e2, -halfW);
        const right = center.clone().addScaledVector(fr.e2, halfW);
        if (extra > 0) {
          left.addScaledVector(fr.e1, -0.008);
          right.addScaledVector(fr.e1, -0.008);
        }
        pos.push(left.x, left.y, left.z, right.x, right.y, right.z);
      }
      for (let j = 0; j < Nv; j++) {
        const a = j * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const ge = new THREE.BufferGeometry();
      ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      ge.setIndex(idx);
      ge.computeVertexNormals();
      trash.push(ge);
      return ge;
    };
    const inkDbl = once("inkD", () => inkMat(INK, THREE.DoubleSide));
    const tieBladeM = new THREE.Mesh(makeTieBlade(0), tieMat);
    tieBladeM.castShadow = true;
    tieBladeM.receiveShadow = true;
    const tieBladeI = new THREE.Mesh(makeTieBlade(0.014), inkDbl);
    tieBladeI.castShadow = false;
    tieBladeI.receiveShadow = false;
    g.add(tieBladeM, tieBladeI);
  }

  // --- Optional 3D physics-swinging chest ribbon bow (sits cleanly outside tunic dress / blazer collar) ---
  if (sty.chestRibbon) {
    const rb = sty.chestRibbon;
    const rbStartS = 0.88;
    const mr = frame(jt, rbStartS);
    const rbGarmentPad = sty.tunicSkirt ? 0.072 : 0.044;
    const chestR = torsoOuterRadiusAt(rbStartS, 1, bodyW, belly) + rbGarmentPad;
    const anchor = mr.p.clone().addScaledVector(mr.e1, chestR);
    const rbMat = once(`rbMat|${rb.color}`, () =>
      paintMat({
        color: rb.color,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
        side: THREE.DoubleSide,
      })
    );

    const bowGrp = new THREE.Group();
    bowGrp.position.copy(anchor);
    const basis = new THREE.Matrix4().makeBasis(mr.e2, mr.tan, mr.e1);
    bowGrp.quaternion.setFromRotationMatrix(basis);
    const sphere = once("ballF", () => new THREE.SphereGeometry(1, 20, 14));
    const knot = new THREE.Mesh(sphere, rbMat);
    knot.scale.set(0.03, 0.028, 0.024);
    knot.castShadow = true;
    knot.receiveShadow = true;
    const knotI = new THREE.Mesh(sphere, inkInner);
    knotI.scale.set(0.046, 0.044, 0.040);
    knotI.castShadow = false;
    knotI.receiveShadow = false;
    bowGrp.add(knot, knotI);
    for (const sg of [-1, 1]) {
      const lp = new THREE.Mesh(sphere, rbMat);
      lp.scale.set(0.068, 0.04, 0.022);
      lp.position.set(sg * 0.065, 0.006, 0);
      lp.rotation.z = -sg * 0.18;
      lp.castShadow = true;
      lp.receiveShadow = true;
      const lpI = new THREE.Mesh(sphere, inkInner);
      lpI.scale.set(0.086, 0.056, 0.038);
      lpI.position.copy(lp.position);
      lpI.rotation.copy(lp.rotation);
      lpI.castShadow = false;
      lpI.receiveShadow = false;
      bowGrp.add(lp, lpI);
    }
    g.add(bowGrp);

    const rLen = rb.length ?? 0.22;
    const makeTail = (side: -1 | 1, extra: number) => {
      const Nv = 8;
      const pos: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= Nv; j++) {
        const t = j / Nv;
        const sw = sampleChainSway(sway, t);
        const halfW = 0.018 + 0.012 * t + extra;
        const sAtT = Math.max(0.32, rbStartS - 0.02 - rLen * t);
        const fr = frame(jt, sAtT);
        const bodyFrontR = torsoOuterRadiusAt(sAtT, 0.95, bodyW, belly) + rbGarmentPad;
        const frontLift = 0.012 + Math.max(0, sw.billow * 0.16 + sw.z * 0.14) * t;
        const center = fr.p
          .clone()
          .addScaledVector(fr.e1, bodyFrontR + frontLift)
          .addScaledVector(fr.e2, side * (0.02 + 0.055 * t) + sw.x * 0.22);
        const l = center.clone().addScaledVector(fr.e2, -halfW);
        const r = center.clone().addScaledVector(fr.e2, halfW);
        if (extra > 0) {
          l.addScaledVector(fr.e1, -0.008);
          r.addScaledVector(fr.e1, -0.008);
        }
        pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
      }
      for (let j = 0; j < Nv; j++) {
        const a = j * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const ge = new THREE.BufferGeometry();
      ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      ge.setIndex(idx);
      ge.computeVertexNormals();
      trash.push(ge);
      return ge;
    };
    const inkDbl = once("inkD", () => inkMat(INK, THREE.DoubleSide));
    const tailL = new THREE.Mesh(makeTail(-1, 0), rbMat);
    tailL.castShadow = true;
    tailL.receiveShadow = true;
    const tailLI = new THREE.Mesh(makeTail(-1, 0.013), inkDbl);
    tailLI.castShadow = false;
    tailLI.receiveShadow = false;
    const tailR = new THREE.Mesh(makeTail(1, 0), rbMat);
    tailR.castShadow = true;
    tailR.receiveShadow = true;
    const tailRI = new THREE.Mesh(makeTail(1, 0.013), inkDbl);
    tailRI.castShadow = false;
    tailRI.receiveShadow = false;
    g.add(tailL, tailLI, tailR, tailRI);
  }

  // --- Arms and legs: curved ink tubes through IK joints (with head clearance so sleeves/arms never graze the face) ---
  const [armHsx, armHsy] = sty.headScale ?? [1, 1];
  const sleeveClear = sty.upperSleeve ? limbR * 2.15 + 0.045 : limbR + 0.045;
  const headClearRx = M.headR * armHsx + sleeveClear;
  const headClearRy = M.headR * M.headH * armHsy + sleeveClear;
  const clearArmCurveFromHead = (pts: THREE.Vector3[], sideSign: 1 | -1) => {
    const sideDir = jt.right.clone().multiplyScalar(sideSign);
    for (let i = 2; i < pts.length; i++) {
      const p = pts[i];
      const dx = p.x - jt.head.x;
      const dy = p.y - jt.head.y;
      const dz = p.z - jt.head.z;
      const nx = dx / headClearRx;
      const ny = dy / headClearRy;
      const nz = dz / headClearRx;
      const m = Math.hypot(nx, ny, nz);
      if (m < 1) {
        if (m < 0.2) {
          p.copy(jt.head).addScaledVector(sideDir, headClearRx * 1.04);
        } else {
          const s = 1.03 / m;
          p.set(jt.head.x + dx * s, jt.head.y + dy * s, jt.head.z + dz * s);
        }
      }
    }
    return pts;
  };
  const armPtsR = clearArmCurveFromHead(curveJ(jt.shoulderR, jt.elbowR, jt.handR), 1);
  const armPtsL = clearArmCurveFromHead(curveJ(jt.shoulderL, jt.elbowL, jt.handL), -1);
  stroke(g, bg, armPtsR, limbR, limbInkMat, true);
  stroke(g, bg, armPtsL, limbR, limbInkMat, true);

  // Tailored 3D painted sleeves (Okabe's long white lab-coat sleeves, Kurisu's rolled tan blazer sleeves, Mayuri's short dress sleeves, Daru's short overshirt sleeves)
  if (sty.upperSleeve) {
    const sl = sty.upperSleeve;
    const cov = Math.min(0.92, Math.max(0.32, sl.coverage ?? 0.56));
    const isLong = cov >= 0.78;
    const sleeveMat = once(`slMat|${sl.color}`, () =>
      paintMat({
        color: sl.color,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
      })
    );
    const cuffCol = sl.cuffColor ?? sl.color;
    const cuffMat = once(`slMat|${cuffCol}`, () =>
      paintMat({
        color: cuffCol,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
      })
    );
    const sleeveR = limbR * (isLong ? 1.80 : 1.96);
    const capBall = once("ballSleeveCap", () => new THREE.SphereGeometry(1, 10, 8));
    for (const pts of [armPtsR, armPtsL]) {
      const fullCurve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
      const slPts: THREE.Vector3[] = [];
      const nPts = isLong ? 9 : 6;
      for (let i = 0; i <= nPts; i++) slPts.push(fullCurve.getPoint((i / nPts) * cov));
      const slCurve = new THREE.CatmullRomCurve3(slPts, false, "centripetal");
      const segs = isLong ? 10 : 7;
      const radial = 8;

      // Smoothly tapered sleeve from shoulder cap to wrist/elbow cuff
      const makeTaperedSleeve = (extra: number) => {
        const ge = new THREE.TubeGeometry(slCurve, segs, 1, radial, false);
        const posAttr = ge.attributes.position as THREE.BufferAttribute;
        const ctr = new THREE.Vector3();
        const vtx = new THREE.Vector3();
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          slCurve.getPointAt(t, ctr);
          const taper = isLong ? 1.04 - 0.18 * t : 1.02 + 0.04 * Math.sin(t * Math.PI);
          const r = sleeveR * taper + extra;
          for (let j = 0; j <= radial; j++) {
            const idx = i * (radial + 1) + j;
            vtx.fromBufferAttribute(posAttr, idx).sub(ctr).multiplyScalar(r).add(ctr);
            posAttr.setXYZ(idx, vtx.x, vtx.y, vtx.z);
          }
        }
        ge.computeVertexNormals();
        trash.push(ge);
        return ge;
      };
      const slMesh = new THREE.Mesh(makeTaperedSleeve(0), sleeveMat);
      slMesh.castShadow = true;
      slMesh.receiveShadow = true;
      const slInk = new THREE.Mesh(makeTaperedSleeve(0.02), inkInner);
      slInk.castShadow = false;
      slInk.receiveShadow = false;
      g.add(slMesh, slInk);

      // Rounded shoulder cap blends sleeve cleanly into the coat/dress shoulder
      const shCap = new THREE.Mesh(capBall, sleeveMat);
      shCap.position.copy(slPts[0]);
      shCap.scale.setScalar(sleeveR * 1.02);
      shCap.castShadow = true;
      shCap.receiveShadow = true;
      const shCapInk = new THREE.Mesh(capBall, inkInner);
      shCapInk.position.copy(slPts[0]);
      shCapInk.scale.setScalar(sleeveR * 1.02 + 0.02);
      shCapInk.castShadow = false;
      shCapInk.receiveShadow = false;
      g.add(shCap, shCapInk);

      // Tailored cuff ring at sleeve end
      const pEnd = slPts[slPts.length - 1];
      const pPrev = slPts[slPts.length - 2];
      const cuffCurve = new THREE.CatmullRomCurve3([pPrev.clone().lerp(pEnd, isLong ? 0.3 : 0.45), pEnd], false, "centripetal");
      const cuffR = sleeveR * (isLong ? 0.94 : 1.14);
      const cuffGeo = new THREE.TubeGeometry(cuffCurve, 4, cuffR, 10, false);
      const cuffInkGeo = new THREE.TubeGeometry(cuffCurve, 4, cuffR + 0.02, 10, false);
      trash.push(cuffGeo, cuffInkGeo);
      const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
      cuffMesh.castShadow = true;
      cuffMesh.receiveShadow = true;
      const cuffInkMesh = new THREE.Mesh(cuffInkGeo, inkInner);
      cuffInkMesh.castShadow = false;
      cuffInkMesh.receiveShadow = false;
      g.add(cuffMesh, cuffInkMesh);
    }
  }

  stroke(g, bg, [jt.hipR, jt.kneeR, jt.ankleR], limbR, legMat, true);
  stroke(g, bg, [jt.hipL, jt.kneeL, jt.ankleL], limbR, legMat, true);
  if (outlinedLegs) {
    // Thin plum ink BackSide outline around off-white sock legs (Faris & Luka) so legs never vanish into light backdrops
    stroke(g, bg, [jt.hipR, jt.kneeR, jt.ankleR], limbR + 0.015, inkInner, false);
    stroke(g, bg, [jt.hipL, jt.kneeL, jt.ankleL], limbR + 0.015, inkInner, false);
  }

  // Shoes / Boots with plum ink outline
  if (sty.shoeColor) {
    const shoeMat = once(`shoeMat|${sty.shoeColor}`, () =>
      paintMat({
        color: sty.shoeColor!,
        roughness: 0.58,
        metalness: 0.2,
        envMapIntensity: 0.25,
        light: env.light,
      })
    );
    for (const [ank, toe, knee] of [
      [jt.ankleR, jt.toeR, jt.kneeR],
      [jt.ankleL, jt.toeL, jt.kneeL],
    ] as const) {
      const footPts = [ank, toe];
      const footCurve = new THREE.CatmullRomCurve3(footPts, false, "centripetal");
      const shoeR = limbR * 1.24;
      const shoeGeo = new THREE.TubeGeometry(footCurve, 5, shoeR, 8, false);
      const shoeInkGeo = new THREE.TubeGeometry(footCurve, 5, shoeR + 0.022, 8, false);
      trash.push(shoeGeo, shoeInkGeo);
      const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
      shoeMesh.castShadow = true;
      shoeMesh.receiveShadow = true;
      const shoeInkMesh = new THREE.Mesh(shoeInkGeo, inkInner);
      shoeInkMesh.castShadow = false;
      shoeInkMesh.receiveShadow = false;
      g.add(shoeMesh, shoeInkMesh);
      const ball = once("ball", () => new THREE.SphereGeometry(1, 10, 8));
      for (const p of footPts) {
        const m = new THREE.Mesh(ball, shoeMat);
        m.position.copy(p);
        m.scale.setScalar(shoeR);
        m.castShadow = true;
        m.receiveShadow = true;
        const mo = new THREE.Mesh(ball, inkInner);
        mo.position.copy(p);
        mo.scale.setScalar(shoeR + 0.022);
        mo.castShadow = false;
        mo.receiveShadow = false;
        g.add(m, mo);
      }
      if (sty.bootCuff && sty.bootCuff > 0) {
        const cuffTop = ank.clone().lerp(knee, Math.min(0.45, sty.bootCuff));
        const cuffCurve = new THREE.CatmullRomCurve3([ank, cuffTop], false, "centripetal");
        const cuffGeo = new THREE.TubeGeometry(cuffCurve, 6, shoeR * 0.96, 10, false);
        const cuffInkGeo = new THREE.TubeGeometry(cuffCurve, 6, shoeR * 0.96 + 0.022, 10, false);
        trash.push(cuffGeo, cuffInkGeo);
        const bcMesh = new THREE.Mesh(cuffGeo, shoeMat);
        bcMesh.castShadow = true;
        bcMesh.receiveShadow = true;
        const bcInkMesh = new THREE.Mesh(cuffInkGeo, inkInner);
        bcInkMesh.castShadow = false;
        bcInkMesh.receiveShadow = false;
        g.add(bcMesh, bcInkMesh);
      }
    }
  } else {
    stroke(g, bg, [jt.ankleR, jt.toeR], limbR * 1.15, limbInkMat, true);
    stroke(g, bg, [jt.ankleL, jt.toeL], limbR * 1.15, limbInkMat, true);
  }

  // --- Optional held prop aligned along forearm direction (jt.hand - jt.elbow) with wrist-local yaw/pitch/tilt ---
  let propQuat: THREE.Quaternion | undefined;
  if (pose.heldProp) {
    const prop = makeHeldProp(pose.heldProp.kind, env.light, Boolean(pose.heldProp.closed));
    const isRight = pose.heldProp.hand === "R";
    const handPos = isRight ? jt.handR : jt.handL;
    const elbowPos = isRight ? jt.elbowR : jt.elbowL;
    prop.position.copy(handPos);
    propQuat = computeForearmPropQuaternion(
      elbowPos,
      handPos,
      jt.front,
      pose.heldProp.yaw ?? 0,
      pose.heldProp.pitch ?? 0,
      pose.heldProp.tilt ?? 0
    );
    prop.quaternion.copy(propQuat);
    setSolidCastShadow(prop);
    g.add(prop);
  }

  // --- Sculpted 5-finger outfit-matched gloved hands ---
  const handScale = (M.hand * (0.65 + 0.35 * (sty.limbScale ?? 1))) / 0.08;
  const propSide = pose.heldProp?.hand;
  const twoHandGrip = Boolean(pose.heldProp && jt.handR.distanceTo(jt.handL) < 0.65);

  for (const side of ["R", "L"] as const) {
    const sideSign: 1 | -1 = side === "R" ? 1 : -1;
    const shoulderPos = side === "R" ? jt.shoulderR : jt.shoulderL;
    const elbowPos = side === "R" ? jt.elbowR : jt.elbowL;
    const handPos = side === "R" ? jt.handR : jt.handL;
    const otherHandPos = side === "R" ? jt.handL : jt.handR;
    const holdingProp = propSide === side;
    const nearPropHand = Boolean(twoHandGrip && propSide && propSide !== side);
    const handPose = inferHandPose({
      side,
      holdingProp,
      nearPropHand,
      handPoseHint: side === "R" ? pose.handPoseR : pose.handPoseL,
    });
    const placement = computeGlovedHandPlacement({
      sideSign,
      shoulder: shoulderPos,
      elbow: elbowPos,
      hand: handPos,
      front: jt.front,
      right: jt.right,
      handScale,
      handPose,
      heldPropKind: holdingProp ? pose.heldProp?.kind : undefined,
      heldPropQuat: holdingProp ? propQuat : undefined,
      otherHandPos,
    });
    const gloveGrp = buildGlovedHand({
      sideSign,
      handPose,
      glove: gloveStyle,
      handScale,
      light: env.light,
      trash,
      sharedInkMat: inkInner,
    });
    gloveGrp.position.copy(placement.position);
    gloveGrp.quaternion.copy(placement.quaternion);
    g.add(gloveGrp);
  }

  // Build leg collision capsules so coats & dresses NEVER clip legs (even during deep Sit/Kneel/Crouch bends)
  const makeLegCapsules = (extraPad: number): LegCapsule[] => [
    { a: jt.hipR, b: jt.kneeR, radius: limbR + 0.108 + extraPad },
    { a: jt.kneeR, b: jt.ankleR, radius: limbR + 0.108 + extraPad },
    { a: jt.hipL, b: jt.kneeL, radius: limbR + 0.108 + extraPad },
    { a: jt.kneeL, b: jt.ankleL, radius: limbR + 0.108 + extraPad },
  ];

  // --- UNIFIED SEAMLESS 3D OPEN COAT / CROPPED JACKET (ONE continuous mesh from upturned collar -> shoulders -> torso -> swinging hem!) ---
  const flap = pose.coat ?? 0;
  if (sty.coatTail) {
    const fa = sty.coatTail;
    const collarH = fa.collarHeight ?? sty.coatCollar?.height ?? 0.19;
    const tailLen = fa.length ?? 0.82;
    const baseOpen = fa.openAngle ?? 0.56;
    const flare = fa.flare ?? 0.34;
    const shoulderS = 1.11;
    const waistS = 0.34;
    const coatPad = 0.056;
    const NA = 22;
    const N_COLLAR = 3;
    const N_TORSO = 8;
    const N_TAIL = tailLen > 0.08 ? 8 : 3;
    const NR = N_COLLAR + N_TORSO + N_TAIL;

    const mSh = frame(jt, shoulderS);
    const mW = frame(jt, waistS);
    const knee = jt.kneeR.clone().add(jt.kneeL).multiplyScalar(0.5);
    const fwdKneeR = jt.kneeR.clone().sub(mW.p).dot(mW.e1);
    const fwdKneeL = jt.kneeL.clone().sub(mW.p).dot(mW.e1);
    const coatKneeFwd = Math.max(0, Math.max(fwdKneeR, fwdKneeL) - 0.12);
    const hemBase = mW.p.clone();
    hemBase.y -= tailLen;
    if (tailLen > 0.15) {
      hemBase.x += (knee.x - mW.p.x) * 0.48;
      hemBase.z += (knee.z - mW.p.z) * 0.48;
    }
    hemBase.addScaledVector(mW.e2, 0.14 * flap).addScaledVector(mW.e1, -0.04 - 0.03 * Math.abs(flap) + coatKneeFwd * 0.25);

    let coatRimGeo: THREE.BufferGeometry | null = null;

    const makeSeamlessCoat = (extra: number) => {
      const capsules = makeLegCapsules(extra);
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const phase = sway?.phase ?? 0;
      const isCropped = tailLen <= 0.15;
      const cropWaistFlare = isCropped ? flare * 0.32 : 0;
      const leftEdgeOuter: THREE.Vector3[] = [];
      const leftEdgeIn: THREE.Vector3[] = [];
      const rightEdgeOuter: THREE.Vector3[] = [];
      const rightEdgeIn: THREE.Vector3[] = [];
      const collarOuter: THREE.Vector3[] = [];
      const collarIn: THREE.Vector3[] = [];
      const rimThickness = 0.014;

      for (let j = 0; j <= NR; j++) {
        let c: THREE.Vector3;
        let e1: THREE.Vector3;
        let e2: THREE.Vector3;
        let openAng: number;
        let swayT = 0;
        let collideLegs = false;
        let section: "collar" | "torso" | "tail" = "torso";
        let sectionS = waistS;
        let tcVal = 0;
        let lowerEaseVal = 0;
        let tbVal = 0;

        if (j <= N_COLLAR) {
          // Top upturned collar smoothly welded into the shoulder/neck ring (ZERO seam!)
          section = "collar";
          tcVal = 1 - j / N_COLLAR; // 1 at collar tip, 0 at shoulder seam
          c = mSh.p.clone().addScaledVector(mSh.tan, collarH * tcVal + (j === 0 ? extra * 0.55 : 0));
          e1 = mSh.e1;
          e2 = mSh.e2;
          sectionS = shoulderS;
          openAng = baseOpen + 0.08 * tcVal;
        } else if (j <= N_COLLAR + N_TORSO) {
          // Continuous upper torso section hugging the bent 3D spine smoothly
          section = "torso";
          const tt = (j - N_COLLAR) / N_TORSO; // 0 at shoulder -> 1 at waist
          sectionS = shoulderS + (waistS - shoulderS) * tt;
          const fr = frame(jt, sectionS);
          c = fr.p.clone();
          e1 = fr.e1;
          e2 = fr.e2;
          lowerEaseVal = tt * tt * (3 - 2 * tt);
          openAng = Math.max(0.18, baseOpen - 0.105 * lowerEaseVal);
          swayT = isCropped ? Math.max(0, (tt - 0.35) / 0.65) * 0.55 : Math.max(0, (tt - 0.72) / 0.28) * 0.18;
        } else {
          // Seamless lower tail continuing from waistS down to hem (exact C0/C1 match at tb = 0!)
          section = "tail";
          tbVal = (j - N_COLLAR - N_TORSO) / N_TAIL; // 0 at waist -> 1 at hem
          c = mW.p.clone().lerp(hemBase, tbVal);
          e1 = mW.e1;
          e2 = mW.e2;
          sectionS = waistS;
          const waistOpen = Math.max(0.18, baseOpen - 0.105);
          openAng = isCropped ? waistOpen + 0.018 * tbVal : waistOpen + 0.095 * Math.pow(tbVal, 1.35);
          swayT = isCropped ? 0.55 + 0.45 * tbVal : 0.18 + 0.82 * tbVal;
          collideLegs = !isCropped && tbVal > 0.08;
        }

        const sw = sampleChainSway(sway, swayT);
        const swayAmp = tailLen > 0.15 ? 0.42 : 0.22;
        c.addScaledVector(e2, sw.x * swayAmp);
        c.addScaledVector(e1, sw.z * (swayAmp * 0.82) - sw.billow * (swayAmp * 0.4));

        // Slightly widen ink shell past open front edges so the vertical lapel edges have crisp plum ink borders!
        const angMargin = extra > 0 ? 0.052 : 0;
        const aStart = Math.max(0.12, openAng - angMargin);
        const aSpan = 2 * Math.PI - 2 * aStart;

        for (let i = 0; i <= NA; i++) {
          const u = i / NA;
          const a = aStart + aSpan * u;
          const cosA = Math.cos(a);
          const waistRAtA = torsoOuterRadiusAt(waistS, cosA, bodyW, belly) + coatPad;
          let baseR: number;
          if (section === "collar") {
            const shoulderRAtA = torsoOuterRadiusAt(shoulderS, cosA, bodyW, belly) + coatPad;
            // Tighter back collar flare so long hair & bobs never Z-fight against collar rim
            const rearFactor = cosA < 0 ? 0.05 : 0.09;
            baseR = shoulderRAtA * (1 + rearFactor * tcVal * tcVal);
          } else if (section === "torso") {
            baseR =
              torsoOuterRadiusAt(sectionS, cosA, bodyW, belly) +
              coatPad +
              waistRAtA * cropWaistFlare * lowerEaseVal;
          } else {
            const flareEase = Math.pow(tbVal, 1.15);
            const totalFlare = isCropped
              ? cropWaistFlare + (flare - cropWaistFlare) * flareEase
              : flare * flareEase;
            baseR = waistRAtA * (1 + totalFlare) + (isCropped ? 0 : 0.025 * Math.sin(Math.PI * tbVal));
          }
          const wave =
            swayT > 0.05
              ? (0.022 + Math.abs(sw.billow) * 0.028) * swayT * Math.sin(a * 5 - swayT * 3.2 + phase * 3.4 + seed)
              : 0;
          const r = baseR + waistRAtA * sw.billow * 0.28 * swayT + wave + extra;
          const radX = e1.x * Math.cos(a) + e2.x * Math.sin(a);
          const radY = e1.y * Math.cos(a) + e2.y * Math.sin(a);
          const radZ = e1.z * Math.cos(a) + e2.z * Math.sin(a);
          const p = c.clone().add(new THREE.Vector3(radX * r, radY * r, radZ * r));
          if (j === NR) p.y -= extra * 0.65 + 0.01 * Math.sin(a * 3 + 1);
          if (collideLegs) {
            resolveClothVertexCollisions(p, c, capsules);
          }
          // Seated bench-surface drape: prevent blazer hems & ink shells from slicing through the wooden seat plank!
          if (env.seatSurface !== undefined) {
            const seatMinY = env.seatSurface + (extra > 0 ? -0.008 : 0.006);
            applySoftFloorDrape(p, radX, radZ, seatMinY, 0.11, 0.28);
          }
          // Soft floor-drape pooling over bottom 0.08D above floorboards
          const floorY = (env.ground ?? 0) + 0.035;
          applySoftFloorDrape(p, radX, radZ, floorY, 0.08, 0.42);
          pos.push(p.x, p.y, p.z);
          uv.push(u, 1 - j / NR);

          if (extra === 0) {
            const inward = new THREE.Vector3(
              p.x - radX * rimThickness,
              p.y - radY * rimThickness,
              p.z - radZ * rimThickness
            );
            if (i === 0) {
              leftEdgeOuter.push(p.clone());
              leftEdgeIn.push(inward);
            } else if (i === NA) {
              rightEdgeOuter.push(p.clone());
              rightEdgeIn.push(inward);
            }
            if (j === 0) {
              collarOuter.push(p.clone());
              collarIn.push(
                new THREE.Vector3(
                  p.x - radX * rimThickness,
                  p.y - radY * rimThickness - 0.004,
                  p.z - radZ * rimThickness
                )
              );
            }
          }
        }
      }

      for (let j = 0; j < NR; j++) {
        for (let i = 0; i < NA; i++) {
          const a = j * (NA + 1) + i;
          const b = a + NA + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      const ge = new THREE.BufferGeometry();
      ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      ge.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      ge.setIndex(idx);
      ge.computeVertexNormals();
      trash.push(ge);

      // Folded ~0.015D lapel & collar rim thickness strips so open coat edges read as tailored fabric up close
      if (extra === 0) {
        const rPos: number[] = [];
        const rUv: number[] = [];
        const rIdx: number[] = [];
        const appendStrip = (outerPts: THREE.Vector3[], innerPts: THREE.Vector3[], flip: boolean) => {
          const baseV = rPos.length / 3;
          const n = outerPts.length;
          for (let k = 0; k < n; k++) {
            const po = outerPts[k];
            const pi = innerPts[k];
            const v = n > 1 ? 1 - k / (n - 1) : 0;
            rPos.push(po.x, po.y, po.z, pi.x, pi.y, pi.z);
            rUv.push(0, v, 1, v);
          }
          for (let k = 0; k < n - 1; k++) {
            const a = baseV + k * 2;
            if (flip) {
              rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            } else {
              rIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
          }
        };
        appendStrip(leftEdgeOuter, leftEdgeIn, true);
        appendStrip(rightEdgeOuter, rightEdgeIn, false);
        appendStrip(collarOuter, collarIn, false);

        const rg = new THREE.BufferGeometry();
        rg.setAttribute("position", new THREE.Float32BufferAttribute(rPos, 3));
        rg.setAttribute("uv", new THREE.Float32BufferAttribute(rUv, 2));
        rg.setIndex(rIdx);
        rg.computeVertexNormals();
        trash.push(rg);
        coatRimGeo = rg;
      }

      return ge;
    };

    // Procedural continuous coat texture (lapels, chest pocket + red pen, buttons — ZERO double-painting on inner bean!)
    const coatTexKey = `coatTex|${fa.color}|${fa.lapelColor ?? ""}|${JSON.stringify(fa.pocketPen ?? null)}|${JSON.stringify(fa.buttons ?? null)}|${tailLen.toFixed(2)}`;
    const coatMap = once(coatTexKey, () => {
      const W = 512;
      const H = 512;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const x = c.getContext("2d")!;
      x.fillStyle = fa.color;
      x.fillRect(0, 0, W, H);
      x.strokeStyle = INK;
      x.lineJoin = "round";
      x.lineCap = "round";
      x.lineWidth = 6;

      // Crisp dark ink edge borders along both open front edges (u = 0 and u = 1)
      x.fillStyle = INK;
      x.fillRect(0, 0, 8, H);
      x.fillRect(W - 8, 0, 8, H);

      // Notched lapels near upper-front edges (v = 0.56..0.88 on canvas y = 0.12..0.44)
      const collarLineY = Math.round(H * (N_COLLAR / NR));
      const waistLineY = Math.round(H * ((N_COLLAR + N_TORSO) / NR));
      if (fa.lapelColor) {
        x.fillStyle = fa.lapelColor;
        x.lineWidth = 5;
        // Left front edge (u near 0)
        x.beginPath();
        x.moveTo(6, collarLineY);
        x.lineTo(54, collarLineY + 28);
        x.lineTo(32, collarLineY + 54);
        x.lineTo(48, collarLineY + 70);
        x.lineTo(6, waistLineY - 22);
        x.closePath();
        x.fill();
        x.stroke();
        // Right front edge (u near 1)
        x.beginPath();
        x.moveTo(W - 6, collarLineY);
        x.lineTo(W - 54, collarLineY + 28);
        x.lineTo(W - 32, collarLineY + 54);
        x.lineTo(W - 48, collarLineY + 70);
        x.lineTo(W - 6, waistLineY - 22);
        x.closePath();
        x.fill();
        x.stroke();
      }

      // Anime-accurate left chest pocket + red pen clip (u near 0 -> character's left chest / viewer's right!)
      if (fa.pocketPen) {
        const px = 44;
        const py = collarLineY + (waistLineY - collarLineY) * 0.34;
        const pw = 40;
        const ph = 52;
        x.fillStyle = fa.pocketPen.pocketColor;
        x.lineWidth = 4.5;
        x.fillRect(px, py, pw, ph);
        x.strokeRect(px, py, pw, ph);
        // Red pen clipped into top of chest pocket
        x.fillStyle = fa.pocketPen.color;
        x.beginPath();
        x.roundRect(px + 12, py - 12, 10, 26, 4);
        x.fill();
        x.stroke();
      }

      // Lower side lab-coat patch pockets + subtle painted cel-shaded hem drape folds on long coats
      if (tailLen > 0.15) {
        const lpy = waistLineY + 26;
        const lpw = 58;
        const lph = 68;
        x.fillStyle = fa.pocketPen?.pocketColor ?? fa.color;
        x.lineWidth = 4;
        for (const lpx of [38, W - 38 - lpw]) {
          x.fillRect(lpx, lpy, lpw, lph);
          x.strokeRect(lpx, lpy, lpw, lph);
          // Pocket top welt accent
          x.beginPath();
          x.moveTo(lpx, lpy + 12);
          x.lineTo(lpx + lpw, lpy + 12);
          x.stroke();
        }
        // Soft painted cel-shaded vertical drape fold hints near coat hem
        x.strokeStyle = "rgba(50, 29, 38, 0.14)";
        x.lineWidth = 4;
        for (const fx of [118, 210, 302, 394]) {
          x.beginPath();
          x.moveTo(fx, H - 94);
          x.quadraticCurveTo(fx + 5, H - 46, fx - 2, H - 6);
          x.stroke();
        }
        x.strokeStyle = INK;
      }

      // Optional coat/blazer buttons along right front edge (character's right / viewer's left)
      if (fa.buttons && fa.buttons.n > 0) {
        x.fillStyle = fa.buttons.color;
        x.lineWidth = 4;
        for (let bi = 0; bi < fa.buttons.n; bi++) {
          const frac = fa.buttons.n > 1 ? bi / (fa.buttons.n - 1) : 0.5;
          const by = collarLineY + (waistLineY - collarLineY) * (0.42 + 0.44 * frac);
          x.beginPath();
          x.arc(W - 30, by, 6.5, 0, Math.PI * 2);
          x.fill();
          x.stroke();
        }
      }

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });

    const tailMat = once(`coatMat|${coatTexKey}`, () =>
      paintMat({
        map: coatMap,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
      })
    );
    const linCol = fa.lining ?? fa.color;
    const liningMat = once(`coatLin|${linCol}`, () =>
      paintMat({
        color: linCol,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
        side: THREE.BackSide,
      })
    );
    const rimMat = once(`coatRim|${fa.color}`, () =>
      paintMat({
        color: fa.color,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
        side: THREE.DoubleSide,
      })
    );
    const gf = makeSeamlessCoat(0);
    const coatOuterMesh = new THREE.Mesh(gf, tailMat);
    coatOuterMesh.castShadow = true;
    coatOuterMesh.receiveShadow = true;
    const coatLiningMesh = new THREE.Mesh(gf, liningMat);
    coatLiningMesh.castShadow = false;
    coatLiningMesh.receiveShadow = true;
    const coatInkMesh = new THREE.Mesh(makeSeamlessCoat(0.028), inkInner);
    coatInkMesh.castShadow = false;
    coatInkMesh.receiveShadow = false;
    g.add(coatOuterMesh, coatLiningMesh, coatInkMesh);
    if (coatRimGeo) {
      const rimMesh = new THREE.Mesh(coatRimGeo, rimMat);
      rimMesh.castShadow = true;
      rimMesh.receiveShadow = true;
      g.add(rimMesh);
    }
  }

  // --- UNIFIED SEAMLESS 3D A-LINE TUNIC DRESS (Mayuri — ONE continuous piece from shoulders -> waist -> swinging skirt hem!) ---
  if (sty.tunicSkirt) {
    const sk = sty.tunicSkirt;
    const L = sk.length ?? 0.57;
    const flare = sk.flare ?? 0.64;
    const shoulderS = 1.12;
    const waistS = 0.34;
    const dressPad = 0.048;
    const NA = 22;
    const N_UPPER = 8;
    const N_LOWER = 9;
    const NR = N_UPPER + N_LOWER;

    const mW = frame(jt, waistS);
    const knee = jt.kneeR.clone().add(jt.kneeL).multiplyScalar(0.5);
    // Track forwardmost knee so tunic dresses tent gracefully over seated & kneeling knees!
    const dressKneeFwdR = jt.kneeR.clone().sub(mW.p).dot(mW.e1);
    const dressKneeFwdL = jt.kneeL.clone().sub(mW.p).dot(mW.e1);
    const maxKneeFwd = Math.max(0, Math.max(dressKneeFwdR, dressKneeFwdL) - 0.1);
    const isSeatedOnBench = env.seatSurface !== undefined;
    const seatedFlareScale = isSeatedOnBench ? 0.34 : 1.0;
    const seatedKneeScale = isSeatedOnBench ? 0.38 : 1.0;
    const hemBase = mW.p.clone();
    hemBase.y -= isSeatedOnBench ? Math.min(L, 0.42) : L;
    hemBase.x += (knee.x - mW.p.x) * (isSeatedOnBench ? 0.24 : 0.48);
    hemBase.z += (knee.z - mW.p.z) * (isSeatedOnBench ? 0.24 : 0.48);
    hemBase.addScaledVector(mW.e1, maxKneeFwd * 0.42 * seatedKneeScale);
    hemBase.addScaledVector(mW.e2, 0.1 * flap);

    const makeSeamlessDress = (extra: number) => {
      const capsules = makeLegCapsules(extra);
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const phase = sway?.phase ?? 0;

      for (let j = 0; j <= NR; j++) {
        let c: THREE.Vector3;
        let e1: THREE.Vector3;
        let e2: THREE.Vector3;
        let swayT = 0;
        let collideLegs = false;
        const isUpper = j <= N_UPPER;
        let sUpper = waistS;
        let padUpper = dressPad;
        let tbLower = 0;

        if (isUpper) {
          // Seamless upper tunic bodice smoothly hugging the torso down to waist
          const tt = j / N_UPPER; // 0 at neck/shoulders -> 1 at waist
          sUpper = shoulderS + (waistS - shoulderS) * tt;
          const fr = frame(jt, sUpper);
          c = fr.p.clone();
          e1 = fr.e1;
          e2 = fr.e2;
          const neckEase = Math.min(1, tt / 0.28);
          padUpper = 0.022 + (dressPad - 0.022) * (neckEase * neckEase * (3 - 2 * neckEase));
          swayT = Math.max(0, (tt - 0.72) / 0.28) * 0.14;
        } else {
          // Continuous flared A-line skirt smoothly continuing from waist down to hem (ZERO step!)
          tbLower = (j - N_UPPER) / N_LOWER; // 0 at waist -> 1 at hem
          c = mW.p.clone().lerp(hemBase, tbLower);
          if (maxKneeFwd > 0.02) {
            // Natural lap tenting over forward knees during Sit, Kneel, or Crouch
            c.addScaledVector(mW.e1, maxKneeFwd * 0.46 * seatedKneeScale * Math.sin(tbLower * Math.PI * 0.85));
          }
          e1 = mW.e1;
          e2 = mW.e2;
          swayT = 0.14 + 0.86 * tbLower;
          collideLegs = tbLower > 0.05;
        }

        const sw = sampleChainSway(sway, swayT);
        c.addScaledVector(e2, sw.x * 0.34);
        c.addScaledVector(e1, sw.z * 0.28);

        for (let i = 0; i <= NA; i++) {
          const u = i / NA;
          // u = 0.5 is front (a = 0) so front buttons/collar sit centered cleanly!
          const a = (u - 0.5) * Math.PI * 2;
          const cosA = Math.cos(a);
          const waistRAtA = torsoOuterRadiusAt(waistS, cosA, bodyW, belly) + dressPad;
          const baseR = isUpper
            ? torsoOuterRadiusAt(sUpper, cosA, bodyW, belly) + padUpper
            : waistRAtA * (1 + flare * seatedFlareScale * Math.pow(tbLower, 1.05)) +
              maxKneeFwd * 0.26 * seatedKneeScale * tbLower;
          const pleat =
            swayT > 0.1
              ? (0.016 + Math.abs(sw.billow) * 0.018) * swayT * Math.sin(a * 6 - swayT * 2.5 + phase * 3.1)
              : 0;
          const r = baseR + waistRAtA * sw.billow * 0.22 * swayT + pleat + extra;
          const radX = e1.x * Math.cos(a) + e2.x * Math.sin(a);
          const radY = e1.y * Math.cos(a) + e2.y * Math.sin(a);
          const radZ = e1.z * Math.cos(a) + e2.z * Math.sin(a);
          const p = c.clone().add(new THREE.Vector3(radX * r, radY * r, radZ * r));
          if (j === NR) p.y -= extra * 0.6;
          if (j === 0) p.y += extra * 0.35;
          if (collideLegs) {
            resolveClothVertexCollisions(p, c, capsules);
          }
          // Seated bench-surface drape: pool skirt neatly ON TOP of wooden bench seat without flaring past seat edge!
          if (env.seatSurface !== undefined) {
            const seatMinY = env.seatSurface + (extra > 0 ? -0.008 : 0.008);
            applySoftFloorDrape(p, radX, radZ, seatMinY, 0.09, 0.09);
          }
          // Soft floor-drape pooling over bottom 0.08D above floorboards
          const floorY = (env.ground ?? 0) + 0.035;
          applySoftFloorDrape(p, radX, radZ, floorY, 0.08, 0.45);
          pos.push(p.x, p.y, p.z);
          uv.push(u, 1 - j / NR);
        }
      }
      for (let j = 0; j < NR; j++) {
        for (let i = 0; i < NA; i++) {
          const a = j * (NA + 1) + i;
          const b = a + NA + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      const ge = new THREE.BufferGeometry();
      ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      ge.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      ge.setIndex(idx);
      ge.computeVertexNormals();
      // Eliminate vertical shading crease down the back seam by averaging i = 0 and i = NA normals
      averageSeamNormals(ge, NR, NA);
      trash.push(ge);
      return ge;
    };

    const pat = sk.pattern ?? "tunic";
    const dressTexKey = `dressTex|${pat}|${sk.color}|${sk.skirtColor ?? ""}|${sk.trimColor ?? ""}|${sk.collarColor ?? ""}|${sk.buttonColor ?? ""}`;
    const skirtTex = once(dressTexKey, () => {
      const W = 512;
      const H = 512;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const x = c.getContext("2d")!;
      x.fillStyle = sk.color;
      x.fillRect(0, 0, W, H);
      x.strokeStyle = INK;
      x.lineJoin = "round";
      x.lineCap = "round";
      x.lineWidth = 5;

      const waistY = Math.round(H * (N_UPPER / NR));
      const cx = W / 2;

      if (pat === "hakama") {
        // Traditional Japanese shrine attire: crisp white kosode top + bright vermilion-red pleated hakama
        const hakamaCol = sk.skirtColor ?? "#D62B2B";
        // Lower vermilion hakama skirt
        x.fillStyle = hakamaCol;
        x.fillRect(0, waistY - 8, W, H - (waistY - 8));

        // Crisp vertical hakama pleats around circumference
        for (let fi = 0; fi < 10; fi++) {
          const fx = (W / 10) * fi + W / 20;
          x.strokeStyle = "rgba(72, 12, 18, 0.32)";
          x.lineWidth = 5;
          x.beginPath();
          x.moveTo(fx, waistY + 24);
          x.lineTo(fx, H - 14);
          x.stroke();
          x.strokeStyle = "rgba(255, 196, 182, 0.2)";
          x.lineWidth = 2.5;
          x.beginPath();
          x.moveTo(fx + 5, waistY + 24);
          x.lineTo(fx + 5, H - 14);
          x.stroke();
        }

        // Hakama waist obi sash & knotted front cord
        x.fillStyle = sk.trimColor ?? "#B81D24";
        x.fillRect(0, waistY - 16, W, 34);
        x.fillStyle = INK;
        x.fillRect(0, waistY - 19, W, 5);
        x.fillRect(0, waistY + 16, W, 5);
        // White front obi knot + hanging ends at center front
        x.fillStyle = "#FAF8F4";
        x.strokeStyle = INK;
        x.lineWidth = 4;
        x.beginPath();
        x.roundRect(cx - 22, waistY - 11, 44, 22, 8);
        x.fill();
        x.stroke();
        for (const sg of [-1, 1]) {
          x.beginPath();
          x.moveTo(cx + sg * 8, waistY + 9);
          x.lineTo(cx + sg * 24, waistY + 54);
          x.lineTo(cx + sg * 12, waistY + 58);
          x.lineTo(cx + sg * 1, waistY + 11);
          x.closePath();
          x.fill();
          x.stroke();
        }

        // Kosode crossover V-collar (left-over-right traditional wrap) with vermilion under-collar
        x.fillStyle = sk.collarColor ?? "#D62B2B";
        x.beginPath();
        x.moveTo(cx - 48, 0);
        x.lineTo(cx, 108);
        x.lineTo(cx + 48, 0);
        x.closePath();
        x.fill();
        x.stroke();

        // Crisp white outer kimono lapels crossing cleanly over red inner collar
        x.fillStyle = sk.color;
        x.beginPath();
        x.moveTo(cx + 68, 0);
        x.lineTo(cx - 10, 126);
        x.lineTo(cx - 32, 118);
        x.lineTo(cx + 38, 0);
        x.closePath();
        x.fill();
        x.stroke();

        x.beginPath();
        x.moveTo(cx - 68, 0);
        x.lineTo(cx + 16, 134);
        x.lineTo(cx + 36, 122);
        x.lineTo(cx - 38, 0);
        x.closePath();
        x.fill();
        x.stroke();

        // Clean ink hem line along bottom of hakama
        x.fillStyle = INK;
        x.fillRect(0, H - 10, W, 10);
      } else if (pat === "maid") {
        // Frilly Akihabara maid cafe uniform: black bodice & skirt, crisp white lace bib + scalloped apron + pink ribbon sash
        const skirtCol = sk.skirtColor ?? sk.color;
        const accentPink = sk.trimColor ?? "#F279B8";
        x.fillStyle = skirtCol;
        x.fillRect(0, waistY, W, H - waistY);

        // White lace apron bib on front bodice
        x.fillStyle = "#FCFBF9";
        x.strokeStyle = INK;
        x.lineWidth = 4;
        x.beginPath();
        x.moveTo(cx - 56, 32);
        x.lineTo(cx + 56, 32);
        x.lineTo(cx + 44, waistY - 8);
        x.lineTo(cx - 44, waistY - 8);
        x.closePath();
        x.fill();
        x.stroke();

        // Cute white Peter Pan collar flaps at top neckline
        x.fillStyle = "#FFFFFF";
        for (const sg of [-1, 1]) {
          x.beginPath();
          x.moveTo(cx, 54);
          x.quadraticCurveTo(cx + sg * 54, 72, cx + sg * 76, 18);
          x.lineTo(cx + sg * 52, 0);
          x.lineTo(cx, 0);
          x.closePath();
          x.fill();
          x.stroke();
        }

        // Cute vertical pink lace trim + 2 pink heart/pearl buttons down front bodice
        x.fillStyle = accentPink;
        for (const by of [waistY - 76, waistY - 38]) {
          x.beginPath();
          x.arc(cx, by, 7, 0, Math.PI * 2);
          x.fill();
          x.stroke();
        }

        // White scalloped petticoat lace ruffle along bottom hem all around skirt
        x.fillStyle = "#FFFFFF";
        x.fillRect(0, H - 36, W, 36);
        x.strokeStyle = INK;
        x.lineWidth = 4;
        x.beginPath();
        for (let sx = 0; sx <= W; sx += 32) {
          x.arc(sx + 16, H - 36, 16, Math.PI, 0, false);
        }
        x.fill();
        x.stroke();

        // Crisp white scalloped maid apron panel centered across front of skirt
        const apHalf = 104;
        const apBot = H - 62;
        x.fillStyle = "#FFFFFF";
        x.beginPath();
        x.moveTo(cx - apHalf, waistY + 8);
        x.lineTo(cx + apHalf, waistY + 8);
        x.lineTo(cx + apHalf - 10, apBot - 14);
        x.quadraticCurveTo(cx, apBot + 16, cx - apHalf + 10, apBot - 14);
        x.closePath();
        x.fill();
        x.stroke();

        // Subtle pink accent stripe inside apron hem
        x.strokeStyle = accentPink;
        x.lineWidth = 5;
        x.beginPath();
        x.moveTo(cx - apHalf + 16, apBot - 24);
        x.quadraticCurveTo(cx, apBot, cx + apHalf - 16, apBot - 24);
        x.stroke();

        // Bubblegum-pink satin waist sash around entire waist
        x.fillStyle = accentPink;
        x.fillRect(0, waistY - 12, W, 24);
        x.fillStyle = INK;
        x.fillRect(0, waistY - 15, W, 5);
        x.fillRect(0, waistY + 11, W, 5);
      } else {
        // Default Mayuri tunic dress: navy collar flaps, 2 cream front buttons, flush waist & hem trim
        if (sk.collarColor) {
          x.fillStyle = sk.collarColor;
          for (const sg of [-1, 1]) {
            x.beginPath();
            x.moveTo(cx, 88);
            x.lineTo(cx + sg * 54, 96);
            x.lineTo(cx + sg * 66, 0);
            x.lineTo(cx, 0);
            x.closePath();
            x.fill();
            x.stroke();
          }
        }
        if (sk.buttonColor) {
          x.fillStyle = sk.buttonColor;
          x.lineWidth = 4;
          for (const by of [waistY - 82, waistY - 38]) {
            x.beginPath();
            x.arc(cx, by, 7, 0, Math.PI * 2);
            x.fill();
            x.stroke();
          }
        }
        if (sk.trimColor) {
          x.fillStyle = sk.trimColor;
          x.fillRect(0, waistY - 12, W, 24);
          x.fillStyle = INK;
          x.fillRect(0, waistY - 15, W, 5);
          x.fillRect(0, waistY + 11, W, 5);

          x.fillStyle = sk.trimColor;
          x.fillRect(0, H - 44, W, 44);
          x.fillStyle = INK;
          x.fillRect(0, H - 48, W, 6);

          x.strokeStyle = "rgba(47, 69, 120, 0.22)";
          x.lineWidth = 4;
          for (let fi = 1; fi <= 7; fi++) {
            const fx = (W / 8) * fi;
            x.beginPath();
            x.moveTo(fx, waistY + 38);
            x.quadraticCurveTo(fx + (fi % 2 === 0 ? 4 : -4), (waistY + H) * 0.52, fx, H - 56);
            x.stroke();
          }
        }
      }

      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });

    const skMat = once(`dressMat|${dressTexKey}`, () =>
      paintMat({
        map: skirtTex,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.12,
        light: env.light,
        side: THREE.DoubleSide,
      })
    );
    const dressMesh = new THREE.Mesh(makeSeamlessDress(0), skMat);
    dressMesh.castShadow = true;
    dressMesh.receiveShadow = true;
    const dressInkMesh = new THREE.Mesh(makeSeamlessDress(0.028), inkInner);
    dressInkMesh.castShadow = false;
    dressInkMesh.receiveShadow = false;
    g.add(dressMesh, dressInkMesh);
  }

  // --- Head & tapered skin neck: rigidly anchored 3D assembly ---
  const [hsx, hsy] = sty.headScale ?? [1, 1];
  const cheekFull = sty.cheekFull ?? 0;
  const head = new THREE.Group();
  head.position.copy(jt.head);
  head.scale.set(hsx, hsy, hsx);
  const headTurn = pose.head?.turn ?? pose.turn;
  head.quaternion
    .setFromUnitVectors(new THREE.Vector3(0, 1, 0), jt.headAxis)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), headTurn));

  const skinMat = once(`skinMat|${sty.skin}`, () =>
    paintMat({
      color: sty.skin,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.08,
      light: env.light,
    })
  );

  // Short tapered skin neck bridging jt.spine(0.86) to jt.head (reuses cached unit tapered cylinders — zero alloc!)
  const neckBot = jt.spine(0.86).p.clone();
  const neckTop = jt.head.clone().addScaledVector(jt.headAxis, -0.05);
  const neckDir = neckTop.clone().sub(neckBot);
  const neckLen = neckDir.length();
  if (neckLen > 0.02) {
    const neckRBot = Math.min(0.24, 0.175 * (0.65 + 0.35 * bodyW));
    const unitNeckGeo = once("unitNeckCyl", () => new THREE.CylinderGeometry(0.78, 1.0, 1.0, 12, 1, false));
    const unitNeckInkGeo = once("unitNeckInkCyl", () => new THREE.CylinderGeometry(0.78, 1.0, 1.0, 12, 1, true));
    const neckQuat = new THREE.Quaternion().setFromUnitVectors(_worldUp, neckDir.normalize());
    const neckMid = neckBot.clone().lerp(neckTop, 0.5);

    const neckMesh = new THREE.Mesh(unitNeckGeo, skinMat);
    neckMesh.position.copy(neckMid);
    neckMesh.quaternion.copy(neckQuat);
    neckMesh.scale.set(neckRBot, neckLen, neckRBot);
    neckMesh.castShadow = true;
    neckMesh.receiveShadow = true;

    const neckInkMesh = new THREE.Mesh(unitNeckInkGeo, inkInner);
    neckInkMesh.position.copy(neckMid);
    neckInkMesh.quaternion.copy(neckQuat);
    neckInkMesh.scale.set(neckRBot + 0.028, neckLen + 0.01, neckRBot + 0.028);
    neckInkMesh.castShadow = false;
    neckInkMesh.receiveShadow = false;
    g.add(neckMesh, neckInkMesh);
  }

  const skinMesh = new THREE.Mesh(once(`gSkin5|${seed}|${cheekFull}`, () => skinGeo(seed, cheekFull, 0)), skinMat);
  skinMesh.castShadow = true;
  skinMesh.receiveShadow = true;
  const skinInkMesh = new THREE.Mesh(
    once(`gSkinInk6|${seed}|${cheekFull}`, () => skinGeo(seed, cheekFull, 0.03)),
    inkInner
  );
  skinInkMesh.castShadow = false;
  skinInkMesh.receiveShadow = false;
  head.add(skinMesh, skinInkMesh);

  const faceY = pose.head?.faceY ?? 0;
  const tex = faceTex(pose.face, 0, 0, 1, sty.skin, sty.mark);
  // Cached MeshStandardMaterial per cached face texture -> zero material allocation per frame!
  let fMat = faceMatWeakCache.get(tex);
  if (!fMat) {
    fMat = faceMat(tex);
    faceMatWeakCache.set(tex, fMat);
  }
  const faceGeo = once(`gFaceShell|${seed}|${cheekFull}|${Math.round(faceY * 100)}`, () =>
    faceShellGeo(seed, cheekFull, faceY)
  );
  const faceMesh = new THREE.Mesh(faceGeo, fMat);
  faceMesh.castShadow = false;
  faceMesh.receiveShadow = true;
  head.add(faceMesh);

  // 3D sculpted hair & hats with live multi-link physics swing
  if (sty.hair) {
    const hairObj = makeHair(sty.hair, env.light, sway, bg);
    setSolidCastShadow(hairObj);
    head.add(hairObj);
  }
  if (sty.hat) {
    const hatObj = makeHat(sty.hat, env.light, sway, bg);
    hatObj.position.y += pose.head?.hatY ?? 0;
    hatObj.rotation.x += pose.head?.hatTilt ?? 0;
    setSolidCastShadow(hatObj);
    head.add(hatObj);
  }
  g.add(head);

  // --- Contact shadow blobs & tight sole AO discs under planted feet (castShadow = false) ---
  const y0 = env.ground ?? 0;
  const ts = once("blobTex", () => blobTex());
  const shadowColorKey = env.shadow ?? "#3A2C3E";
  const shadowOpKey = Math.round((env.shadowStrength ?? 0.4) * 100);
  const shadowMat = once(
    `shMat|${shadowColorKey}|${shadowOpKey}`,
    () =>
      new THREE.MeshBasicMaterial({
        map: ts,
        color: shadowColorKey,
        transparent: true,
        opacity: (env.shadowStrength ?? 0.4) * 0.48,
        depthWrite: false,
        toneMapped: false,
      })
  );
  const plane = once("gPlane", () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const blob = (x: number, z: number, sx: number, sz: number, order: number) => {
    const m = new THREE.Mesh(plane, shadowMat);
    m.position.set(x, y0 + 0.005 * order, z);
    m.scale.set(sx, 1, sz);
    m.renderOrder = -2 + order;
    m.castShadow = false;
    g.add(m);
  };
  const lx = -env.light[0];
  const lz = -env.light[2];
  const ll = Math.hypot(lx, lz) || 1;
  const height = Math.max(0, pose.hips[1] - y0);
  const mx = ((jt.ankleR.x + jt.ankleL.x) / 2) * 0.5 + pose.hips[0] * 0.5;
  const mz = ((jt.ankleR.z + jt.ankleL.z) / 2) * 0.5 + pose.hips[2] * 0.5;
  const stretch = env.shadowLength ?? 1;
  if (stretch > 1.15) {
    const m = new THREE.Mesh(plane, shadowMat);
    m.position.set(mx + (lx / ll) * 0.34 * stretch, y0 + 0.005, mz + (lz / ll) * 0.34 * stretch);
    m.scale.set(1.05, 1, 1.08 * stretch);
    m.rotation.y = Math.atan2(lx, lz);
    m.renderOrder = -1;
    m.castShadow = false;
    g.add(m);
  } else {
    blob(mx + (lx / ll) * 0.22, mz + (lz / ll) * 0.22, 1.48 - height * 0.14, 0.82, 1);
  }
  // Tight dark ambient-occlusion contact discs directly beneath each planted sole
  const aoColorKey = env.shadow ?? "#2A1B2E";
  const soleAoMat = once(
    `aoMat|${aoColorKey}|${shadowOpKey}`,
    () =>
      new THREE.MeshBasicMaterial({
        map: ts,
        color: aoColorKey,
        transparent: true,
        opacity: Math.min(0.72, (env.shadowStrength ?? 0.4) * 1.48),
        depthWrite: false,
        toneMapped: false,
      })
  );
  for (const [t, p] of [
    [jt.ankleR, jt.toeR],
    [jt.ankleL, jt.toeL],
  ] as const) {
    const h = t.y - y0;
    if (h > 0.3) continue;
    blob((t.x + p.x) / 2, (t.z + p.z) / 2, 0.56 * (1 - h), 0.36 * (1 - h), 2);
    const ao = new THREE.Mesh(plane, soleAoMat);
    ao.position.set((t.x + p.x) / 2, y0 + 0.014, (t.z + p.z) / 2);
    ao.scale.set(0.36 * (1 - h), 1, 0.24 * (1 - h));
    ao.renderOrder = 1;
    ao.castShadow = false;
    g.add(ao);
  }

  // Scale character from ground plane so feet/knees stay planted cleanly in Stand, Sit, Kneel, Crouch & Climb
  if (sty.size && sty.size !== 1) {
    const lowestSole = Math.min(jt.ankleR.y, jt.ankleL.y, jt.toeR.y, jt.toeL.y, jt.kneeR.y, jt.kneeL.y) - M.stroke * 1.1;
    const ys = Math.min(y0, Math.max(y0 - 0.04, lowestSole));
    const k = sty.size;
    g.scale.setScalar(k);
    g.position.set(pose.hips[0] * (1 - k), ys * (1 - k), pose.hips[2] * (1 - k));
  }

  applySiteLight(g, env.site);
  g.userData.trash = trash;
  g.userData.joints = jt;
  return g;
}

export function disposeCharacter(g: THREE.Object3D) {
  for (const b of (g.userData.trash ?? []) as { dispose?: () => void }[]) {
    b?.dispose?.();
  }
}
