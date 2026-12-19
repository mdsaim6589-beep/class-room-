// Cartoon Shorts Kit · Painted 3D Hats & Hair with Plum Ink Shells & Real-Life Multi-Link Swing
// Head coordinates: origin at head centre, +y up, +z face, unit D.
import * as THREE from "three";
import { paintMat, inkMat, INK } from "./paint";
import { sampleChainSway, type ChainSway } from "./clothPhysics";
import type { V3 } from "./skeleton";

export type Hat =
  | { t: "cloche"; color: string; band: string }
  | { t: "cap"; color: string; visor?: string; accent?: string }
  | { t: "catMaid"; color: string; accent: string; lace: string }
  | { t: "tacticalVisor"; color: string; visor: string; accent?: string };

export interface Hair {
  style:
    | "swept"
    | "longStraight"
    | "bob"
    | "shortCap"
    | "buzz"
    | "lukaParted"
    | "twinTails"
    | "moekaMessy";
  color: string;
  shade?: [number, number, number];
  theta: number;
  vol?: number;
  length?: number;
  tieColor?: string;
}

type P2 = [number, number];
type Mod = (r: number, y: number, phi: number) => P2;

function lathe(profile: P2[], seg: number, mod?: Mod): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = profile.length;
  const W = seg + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= seg; j++) {
      const phi = (j / seg) * Math.PI * 2 - Math.PI;
      let [r, y] = profile[i];
      if (mod) [r, y] = mod(r, y, phi);
      pos.push(r * Math.sin(phi), y, r * Math.cos(phi));
      uv.push(j / seg, 1 - i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * W + j;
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

const inflate = (p: P2[], T: number): P2[] =>
  p.map((q, i) => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    return [Math.max(0, q[0] - ty * T), q[1] + tx * T] as P2;
  });

const painted = (color: string, light: V3, _shade?: [number, number, number], _sheen?: number) =>
  paintMat({
    color,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.15,
    light,
    side: THREE.DoubleSide,
  });

export function backness(phi: number): number {
  const d = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
  const x = Math.min(1, Math.max(0, (d - 1.51) / 0.45));
  return 1 - (1 - x) * (1 - x);
}

function capPoint(
  R: number,
  RY: number,
  theta: number,
  phi: number,
  extra: number,
  vol: number,
  low?: [number, number, number]
): [number, number, number] {
  let ex = extra;
  if (low) {
    const k = Math.min(1, Math.max(0, (theta - low[0]) / (low[1] - low[0])));
    ex = extra + (low[2] - extra) * k * k * (3 - 2 * k);
  }
  const x = Math.min(1, Math.max(0, (theta - 1.1) / 0.4));
  const v = vol * (1 - x * x * (3 - 2 * x)) + ex;
  return [(R + v) * Math.sin(theta) * Math.sin(phi), (RY + v) * Math.cos(theta), (R + v) * Math.sin(theta) * Math.cos(phi)];
}

export interface CapOpts {
  extra?: number;
  more?: number;
  seg?: number;
  rows?: number;
  phi0?: number;
  vTot?: number;
  vol?: number;
  low?: [number, number, number];
}

export function capGeo(R: number, RY: number, lim: (phi: number) => number, o: CapOpts = {}): THREE.BufferGeometry {
  const SEG = o.seg ?? 96;
  const ROWS = o.rows ?? 28;
  const W = SEG + 1;
  const ex = o.extra ?? 0;
  const vol = o.vol ?? 0;
  const phi0 = o.phi0 ?? -Math.PI;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= ROWS; i++) {
    for (let j = 0; j <= SEG; j++) {
      const phi = (j / SEG) * Math.PI * 2 + phi0;
      const t = ((lim(phi) + (o.more ?? 0)) * i) / ROWS;
      const q = capPoint(R, RY, t, phi, ex, vol, o.low);
      const n = new THREE.Vector3(q[0] / (R * R), q[1] / (RY * RY), q[2] / (R * R)).normalize();
      pos.push(q[0], q[1], q[2]);
      nor.push(n.x, n.y, n.z);
      uv.push(j / SEG, o.vTot ? 1 - t / o.vTot : 1 - i / ROWS);
    }
  }
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * W + j;
      const b = a + W;
      const c = a + 1;
      const d = b + 1;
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

export function edgeGeo(
  R: number,
  RY: number,
  lim: (phi: number) => number,
  o: { extra?: number; radius: number; vol?: number; n?: number }
): THREE.BufferGeometry {
  const n = o.n ?? 180;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const phi = (i / n) * Math.PI * 2 - Math.PI;
    pts.push(new THREE.Vector3(...capPoint(R, RY, lim(phi), phi, o.extra ?? 0, o.vol ?? 0)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), n * 2, o.radius, 6, true);
}

// Cloche hat profile (Mayuri): extra-cute rounded bell dome with soft framing brim
const CLOCHE: P2[] = [
  [0, 0.46],
  [0.19, 0.45],
  [0.35, 0.4],
  [0.47, 0.3],
  [0.53, 0.16],
  [0.55, 0.04],
  [0.625, -0.02],
  [0.68, -0.062],
  [0.66, -0.084],
  [0.575, -0.055],
  [0.515, -0.008],
  [0.46, 0.04],
  [0, 0.04],
];

// Baseball cap crown profile (Daru)
const CAP_CROWN: P2[] = [
  [0, 0.36],
  [0.16, 0.35],
  [0.32, 0.3],
  [0.44, 0.2],
  [0.515, 0.06],
  [0.525, -0.04],
  [0.495, -0.05],
  [0.46, 0.0],
  [0, 0.0],
];

function capVisorGeo(extra = 0): THREE.BufferGeometry {
  const Nu = 24;
  const Nv = 8;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= Nv; j++) {
    const v = j / Nv;
    for (let i = 0; i <= Nu; i++) {
      const u = i / Nu - 0.5;
      const ang = u * Math.PI * 0.92;
      const r0 = 0.505;
      const reach = 0.37 * Math.cos(u * Math.PI * 0.85);
      const r = r0 + (reach + extra * 1.4) * v;
      const arch = 0.065 * Math.cos(u * Math.PI * 1.1) * v;
      const drop = -0.055 * v - 0.025 * v * v;
      const x = r * Math.sin(ang);
      const z = r * Math.cos(ang);
      const y = -0.015 + drop + arch + (extra > 0 ? -0.008 : 0);
      pos.push(x, y, z);
    }
  }
  const W = Nu + 1;
  for (let j = 0; j < Nv; j++) {
    for (let i = 0; i < Nu; i++) {
      const a = j * W + i;
      const b = a + W;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const hatCache = new Map<string, THREE.Object3D>();
const bandMatCache = new Map<string, THREE.MeshStandardMaterial>();

function getBandMat(color: string, light: V3): THREE.MeshStandardMaterial {
  const k = `${color}|${light.map((n) => Math.round(n * 20)).join(",")}`;
  let m = bandMatCache.get(k);
  if (!m) {
    m = painted(color, light);
    bandMatCache.set(k, m);
  }
  return m;
}

/** Dynamic swaying ribbon tails hanging from Mayuri's cloche hat side bow! */
function ribbonTailGeo(
  offset: number,
  length: number,
  sway: ChainSway | undefined,
  extra = 0
): THREE.BufferGeometry {
  const Nv = 8;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= Nv; j++) {
    const t = j / Nv;
    const s = sampleChainSway(sway, t);
    const w = (0.024 + 0.012 * t) + extra;
    const cx = offset * (0.02 + 0.05 * t) + s.x * 0.24 + Math.sin((sway?.phase ?? 0) * 4.5 + offset) * 0.012 * t;
    const cy = -0.015 - length * t + s.billow * 0.05 * t;
    const cz = 0.01 + 0.025 * t + s.z * 0.2;
    pos.push(cx - w, cy, cz, cx + w, cy, cz);
  }
  for (let j = 0; j < Nv; j++) {
    const a = j * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeHat(
  o: Hat,
  light: V3,
  sway?: ChainSway,
  trash?: THREE.BufferGeometry[]
): THREE.Object3D {
  const k = JSON.stringify([o, light.map((n) => Math.round(n * 20))]);
  let base = hatCache.get(k);
  const inner = inkMat(INK, THREE.BackSide);

  if (!base) {
    const g = new THREE.Group();
    const ink = inkMat(INK);

    if (o.t === "cloche") {
      const mainMat = painted(o.color, light);
      const bandMat = getBandMat(o.band, light);
      g.add(
        new THREE.Mesh(lathe(CLOCHE, 56), mainMat),
        new THREE.Mesh(lathe(inflate(CLOCHE, 0.028), 56), inner)
      );
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.536, 0.552, 0.098, 48, 1, true), bandMat);
      band.position.y = 0.09;
      g.add(band);
      for (const [yy, rr] of [
        [0.138, 0.537],
        [0.043, 0.553],
      ]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.012, 6, 52).rotateX(Math.PI / 2), ink);
        rim.position.y = yy;
        g.add(rim);
      }
      // Cute 3D navy ribbon bow on side of cloche hat
      const bowGrp = new THREE.Group();
      bowGrp.position.set(0.53, 0.092, 0.22);
      bowGrp.rotation.y = 1.1;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), bandMat);
      const knotInk = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), inner);
      bowGrp.add(knot, knotInk);
      for (const sg of [-1, 1]) {
        const loop = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bandMat);
        loop.scale.set(0.08, 0.05, 0.028);
        loop.position.set(sg * 0.078, 0.01, 0);
        loop.rotation.z = -sg * 0.2;
        const loopInk = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), inner);
        loopInk.scale.set(0.104, 0.072, 0.048);
        loopInk.position.copy(loop.position);
        loopInk.rotation.copy(loop.rotation);
        bowGrp.add(loop, loopInk);
      }
      g.add(bowGrp);
      g.position.y = 0.185;
      g.rotation.x = -0.11;
    } else if (o.t === "catMaid") {
      // FARIS NYANNYAN: Prominent black cat-ear Akihabara maid headband with frilly white lace & pink inner ears!
      const earMat = painted(o.color, light, [0.55, 0.52, 0.65], 0.42);
      const pinkMat = painted(o.accent, light, [0.76, 0.62, 0.74], 0.35);
      const laceMat = painted(o.lace, light, [0.84, 0.82, 0.9], 0.25);

      // Curved lace-trimmed maid headband arch across the crown
      const bandArc = new THREE.TorusGeometry(0.545, 0.042, 10, 44, Math.PI * 0.94);
      const bandMesh = new THREE.Mesh(bandArc, laceMat);
      bandMesh.rotation.z = Math.PI * 0.03;
      const bandInk = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.064, 10, 44, Math.PI * 0.94), inner);
      bandInk.rotation.z = Math.PI * 0.03;
      g.add(bandMesh, bandInk);

      // Scalloped white lace frills along the front rim of the headband
      for (let i = -5; i <= 5; i++) {
        const ang = Math.PI * 0.5 + i * 0.2;
        const frill = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), laceMat);
        frill.scale.set(1.0, 0.85, 0.42);
        frill.position.set(Math.cos(ang) * 0.56, Math.sin(ang) * 0.56, 0.055);
        const frillInk = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), inner);
        frillInk.scale.copy(frill.scale);
        frillInk.position.copy(frill.position);
        g.add(frill, frillInk);
      }

      // Two prominent, perky sculpted 3D black cat ears with cute pink inner triangles
      const earGeo = new THREE.ConeGeometry(0.145, 0.31, 4);
      earGeo.scale(1.05, 1, 0.52);
      const earInkGeo = new THREE.ConeGeometry(0.175, 0.355, 4);
      earInkGeo.scale(1.08, 1, 0.58);
      const innerEarGeo = new THREE.ConeGeometry(0.088, 0.2, 4);
      innerEarGeo.scale(1.0, 1, 0.36);

      for (const sg of [-1, 1] as const) {
        const earGrp = new THREE.Group();
        earGrp.position.set(sg * 0.32, 0.55, 0.06);
        earGrp.rotation.z = -sg * 0.42;
        earGrp.rotation.y = sg * 0.16;
        earGrp.rotation.x = 0.08;
        const outerEar = new THREE.Mesh(earGeo, earMat);
        const outerEarInk = new THREE.Mesh(earInkGeo, inner);
        const innerEar = new THREE.Mesh(innerEarGeo, pinkMat);
        innerEar.position.set(0, -0.02, 0.044);
        // Cute small pink ribbon accent at ear base
        const bow = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), pinkMat);
        bow.scale.set(1.25, 0.65, 0.6);
        bow.position.set(sg * 0.03, -0.14, 0.055);
        const bowInk = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), inner);
        bowInk.scale.copy(bow.scale);
        bowInk.position.copy(bow.position);
        earGrp.add(outerEar, outerEarInk, innerEar, bow, bowInk);
        g.add(earGrp);
      }

      g.position.set(0, 0.03, 0.02);
      g.rotation.x = -0.14;
    } else if (o.t === "tacticalVisor") {
      // SERN ROUNDER: Contrasted charcoal ballistic helmet + slightly smoother wrap-around visor
      const helmMat = paintMat({
        color: o.color,
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0.15,
        light,
        side: THREE.DoubleSide,
      });
      const visorMat = paintMat({
        color: o.visor,
        roughness: 0.35,
        metalness: 0.4,
        envMapIntensity: 0.25,
        light,
        side: THREE.DoubleSide,
      });
      const accentMat = paintMat({
        color: o.accent ?? "#3E4454",
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0.15,
        light,
        side: THREE.DoubleSide,
      });
      const helmProfile: P2[] = [
        [0, 0.44],
        [0.22, 0.42],
        [0.4, 0.32],
        [0.52, 0.16],
        [0.565, 0.0],
        [0.555, -0.11],
        [0.51, -0.11],
        [0.49, 0.02],
        [0, 0.02],
      ];
      g.add(
        new THREE.Mesh(lathe(helmProfile, 48), helmMat),
        new THREE.Mesh(lathe(inflate(helmProfile, 0.028), 48), inner)
      );
      // Curved dark tactical brow visor ridge above eyes
      const visorGeo = new THREE.CylinderGeometry(0.555, 0.565, 0.15, 36, 1, true, -Math.PI * 0.36, Math.PI * 0.72);
      const visorMesh = new THREE.Mesh(visorGeo, visorMat);
      visorMesh.position.set(0, -0.055, 0.025);
      const rimTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.562, 0.018, 8, 42).rotateX(Math.PI / 2),
        accentMat
      );
      rimTrim.position.y = 0.015;
      g.add(visorMesh, rimTrim);
      // Side tactical comm-earcups in contrasted charcoal accent
      const cupGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.075, 16).rotateZ(Math.PI / 2);
      const cupInkGeo = new THREE.CylinderGeometry(0.128, 0.128, 0.092, 16).rotateZ(Math.PI / 2);
      for (const sg of [-1, 1]) {
        const cup = new THREE.Mesh(cupGeo, accentMat);
        cup.position.set(sg * 0.545, -0.06, -0.02);
        const cupInk = new THREE.Mesh(cupInkGeo, inner);
        cupInk.position.copy(cup.position);
        g.add(cup, cupInk);
      }
      g.position.y = 0.09;
      g.rotation.x = -0.04;
    } else {
      const capMat = painted(o.color, light);
      const visorMat = painted(o.visor ?? o.color, light);
      g.add(
        new THREE.Mesh(lathe(CAP_CROWN, 48), capMat),
        new THREE.Mesh(lathe(inflate(CAP_CROWN, 0.028), 48), inner)
      );
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), visorMat);
      btn.scale.set(1, 0.55, 1);
      btn.position.y = 0.365;
      const btnInk = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), inner);
      btnInk.scale.set(1, 0.65, 1);
      btnInk.position.copy(btn.position);
      g.add(btn, btnInk);

      const visor = new THREE.Mesh(capVisorGeo(0), visorMat);
      const visorInk = new THREE.Mesh(capVisorGeo(0.028), ink);
      visorInk.position.y = -0.026;
      g.add(visor, visorInk);

      if (o.accent) {
        const patchMat = painted(o.accent, light, [0.75, 0.72, 0.68], 0.2);
        const patch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.02), patchMat);
        patch.position.set(0, 0.145, 0.49);
        patch.rotation.x = -0.32;
        const patchInk = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.078, 0.014), ink);
        patchInk.position.set(0, 0.145, 0.486);
        patchInk.rotation.x = -0.32;
        g.add(patchInk, patch);
      }

      g.position.y = 0.155;
      g.rotation.x = -0.09;
    }

    hatCache.set(k, g);
    base = g;
  }

  const out = base.clone();

  // Add physics-swinging ribbon tails to Mayuri's cloche bow!
  if (o.t === "cloche") {
    const bandMat = getBandMat(o.band, light);
    const tailAnchor = new THREE.Group();
    tailAnchor.position.set(0.53, 0.078, 0.22);
    tailAnchor.rotation.y = 1.1;
    for (const [off, len] of [
      [-1, 0.25],
      [1, 0.21],
    ]) {
      const gT = ribbonTailGeo(off, len, sway, 0);
      const gTi = ribbonTailGeo(off, len, sway, 0.014);
      if (trash) trash.push(gT, gTi);
      tailAnchor.add(new THREE.Mesh(gT, bandMat), new THREE.Mesh(gTi, inner));
    }
    out.add(tailAnchor);
  }

  return out;
}

const HAIR_R = 0.514;
const HAIR_RY = 0.48;
const HAIR_NAPE = 2.86;
const hairBaseCache = new Map<string, THREE.Object3D>();
const hairMatCache = new Map<string, THREE.MeshStandardMaterial>();

/** Sculpted 3D tapered hair strand hugging the head surface with a crisp plum ink shell. */
function taperedStrandGeo(
  pts: THREE.Vector3[],
  rRoot: number,
  rMid: number,
  rTip: number,
  flatZ = 0.62,
  extra = 0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const seg = 14;
  const radial = 8;
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vtx = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, center);
    const r =
      t < 0.35
        ? rRoot + (rMid - rRoot) * (t / 0.35)
        : rMid + (rTip - rMid) * Math.pow((t - 0.35) / 0.65, 1.25);
    const rr = Math.max(0.004, r) + extra;
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      vtx.fromBufferAttribute(p, idx).sub(center);
      dir.copy(center).normalize();
      const proj = vtx.dot(dir);
      vtx.addScaledVector(dir, proj * (flatZ - 1));
      vtx.multiplyScalar(rr).add(center);
      p.setXYZ(idx, vtx.x, vtx.y, vtx.z);
      // Align vUv.y = 1 at root -> 0 at tip to match capGeo and longDrapeGeo
      uv.setXY(idx, j / radial, 1 - t);
    }
  }
  uv.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function skullPt(theta: number, phi: number, lift = 0.018): THREE.Vector3 {
  const r = HAIR_R + lift;
  const ry = HAIR_RY + lift;
  return new THREE.Vector3(
    r * Math.sin(theta) * Math.sin(phi),
    ry * Math.cos(theta),
    r * Math.sin(theta) * Math.cos(phi)
  );
}

/** True 3D sculpted bangs, crown sweep & sideburns attached directly to the head. */
function add3DBangs(style: Hair["style"], g: THREE.Group, mat: THREE.Material, inner: THREE.Material) {
  const addStrand = (
    coords: [number, number, number][],
    rRoot: number,
    rMid: number,
    rTip: number,
    flatZ = 0.54,
    inkExtra = 0.018
  ) => {
    const pts = coords.map(([th, ph, lift]) => skullPt(th, ph, lift));
    g.add(
      new THREE.Mesh(taperedStrandGeo(pts, rRoot, rMid, rTip, flatZ, 0), mat),
      new THREE.Mesh(taperedStrandGeo(pts, rRoot, rMid, rTip, flatZ, inkExtra), inner)
    );
  };

  if (style === "swept") {
    // OKABE RINTAROU: Authentic anime reference hairstyle!
    // Low, close-hugging messy tousled crown with short outward-flaring ruffled spikes around crown & temples
    // + connected swept forehead locks whose flared roots merge seamlessly into the lowered crown cap.
    const addSpike = (
      th0: number,
      ph0: number,
      dx: number,
      dy: number,
      dz: number,
      rRoot: number,
      rMid: number
    ) => {
      const p0 = skullPt(th0, ph0, 0.008);
      const p1 = p0.clone().add(new THREE.Vector3(dx * 0.55, dy * 0.58, dz * 0.55));
      const p2 = p0.clone().add(new THREE.Vector3(dx, dy, dz));
      g.add(
        new THREE.Mesh(taperedStrandGeo([p0, p1, p2], rRoot, rMid, 0.006, 0.68, 0), mat),
        new THREE.Mesh(taperedStrandGeo([p0, p1, p2], rRoot, rMid, 0.006, 0.68, 0.019), inner)
      );
    };

    // 1. Sleek low windswept crown locks (hugging the skull smoothly, slightly tousled back-right like the photo!)
    addSpike(0.44, -0.58, -0.055, 0.088, -0.095, 0.064, 0.052);
    addSpike(0.36, -0.18, 0.035, 0.096, -0.105, 0.07, 0.056);
    addSpike(0.38, 0.28, 0.085, 0.082, -0.105, 0.068, 0.054);
    addSpike(0.5, 0.72, 0.125, 0.062, -0.085, 0.062, 0.048);
    addSpike(0.52, -0.96, -0.12, 0.056, -0.07, 0.06, 0.048);

    // 2. Iconic outward-flaring ruffled temple & side tufts (matching Steins;Gate photo silhouette!)
    addSpike(0.84, -1.16, -0.128, 0.032, -0.045, 0.054, 0.042);
    addSpike(1.06, -1.24, -0.115, -0.022, -0.025, 0.048, 0.036);
    addSpike(0.82, 1.18, 0.135, 0.028, -0.045, 0.054, 0.042);
    addSpike(1.04, 1.26, 0.12, -0.024, -0.025, 0.048, 0.036);
    // Back-crown tousled volume for crisp 3/4 and side angles
    addSpike(0.56, -2.15, -0.075, 0.055, -0.12, 0.062, 0.048);
    addSpike(0.56, 2.15, 0.075, 0.055, -0.12, 0.062, 0.048);
    addSpike(0.62, Math.PI, 0.01, 0.052, -0.13, 0.066, 0.052);

    // 3. Connected swept anime forehead locks — wide flattened roots anchored flush inside the lowered crown cap
    //    so they emerge seamlessly from the hairline rather than floating as disconnected thin strands.
    addStrand(
      [
        [0.74, -0.52, 0.012],
        [0.98, -0.42, 0.022],
        [1.14, -0.32, 0.02],
        [1.27, -0.24, 0.014],
      ],
      0.044,
      0.03,
      0.005,
      0.44,
      0.013
    );
    addStrand(
      [
        [0.72, -0.22, 0.012],
        [0.97, -0.12, 0.022],
        [1.15, -0.04, 0.02],
        [1.28, 0.02, 0.014],
      ],
      0.046,
      0.031,
      0.005,
      0.44,
      0.013
    );
    addStrand(
      [
        [0.73, 0.14, 0.012],
        [0.97, 0.24, 0.022],
        [1.14, 0.32, 0.019],
        [1.26, 0.38, 0.013],
      ],
      0.044,
      0.029,
      0.005,
      0.44,
      0.013
    );
    // Soft upper temple sweep locks bridging crown cap smoothly into the sideburns
    addStrand(
      [
        [0.78, -0.74, 0.014],
        [1.02, -0.68, 0.022],
        [1.22, -0.58, 0.016],
      ],
      0.042,
      0.028,
      0.006,
      0.46,
      0.013
    );
    addStrand(
      [
        [0.78, 0.74, 0.014],
        [1.02, 0.68, 0.022],
        [1.22, 0.58, 0.016],
      ],
      0.042,
      0.028,
      0.006,
      0.46,
      0.013
    );
    // Crisp sideburn framing locks along left & right temples (rooted smoothly inside crown cap)
    addStrand(
      [
        [0.84, -0.88, 0.014],
        [1.14, -0.9, 0.022],
        [1.42, -0.86, 0.02],
        [1.64, -0.78, 0.012],
      ],
      0.036,
      0.03,
      0.005,
      0.52,
      0.015
    );
    addStrand(
      [
        [0.84, 0.88, 0.014],
        [1.14, 0.9, 0.022],
        [1.42, 0.86, 0.02],
        [1.64, 0.78, 0.012],
      ],
      0.036,
      0.03,
      0.005,
      0.52,
      0.015
    );
  } else if (style === "longStraight") {
    // KURISU MAKISE: Silky, graceful asymmetrical side-swept chestnut-red anime bangs
    addStrand(
      [
        [0.62, -0.44, 0.018],
        [0.84, -0.22, 0.03],
        [1.04, 0.06, 0.032],
        [1.18, 0.36, 0.024],
      ],
      0.048,
      0.056,
      0.01,
      0.48
    );
    addStrand(
      [
        [0.66, -0.28, 0.018],
        [0.9, -0.02, 0.03],
        [1.11, 0.26, 0.03],
        [1.23, 0.5, 0.022],
      ],
      0.044,
      0.052,
      0.009,
      0.48
    );
    addStrand(
      [
        [0.7, -0.04, 0.018],
        [0.94, 0.16, 0.026],
        [1.15, 0.36, 0.024],
        [1.27, 0.48, 0.016],
      ],
      0.034,
      0.04,
      0.008,
      0.48
    );
    addStrand(
      [
        [0.7, 0.16, 0.018],
        [0.96, 0.38, 0.028],
        [1.18, 0.6, 0.026],
        [1.36, 0.76, 0.018],
      ],
      0.042,
      0.05,
      0.009,
      0.5
    );
    addStrand(
      [
        [0.68, -0.58, 0.018],
        [0.94, -0.68, 0.026],
        [1.2, -0.74, 0.026],
        [1.4, -0.78, 0.016],
      ],
      0.042,
      0.05,
      0.009,
      0.5
    );
  } else if (style === "bob") {
    // MAYURI SHIINA: Extra-cute soft wispy straight-across forehead bangs framing her big sparkling eyes!
    const strands: [number, number, number][] = [
      [-0.64, 1.38, 0.042],
      [-0.42, 1.31, 0.044],
      [-0.2, 1.29, 0.044],
      [0.0, 1.28, 0.045],
      [0.2, 1.29, 0.044],
      [0.42, 1.31, 0.044],
      [0.64, 1.38, 0.042],
    ];
    for (const [ph, len, rMid] of strands) {
      addStrand(
        [
          [0.82, ph * 0.9, 0.014],
          [1.06, ph * 0.96, 0.022],
          [len, ph, 0.021],
        ],
        rMid * 0.85,
        rMid,
        0.015,
        0.46
      );
    }
  } else if (style === "shortCap") {
    // Daru: short dark-brown shaggy temple sideburns peeking cleanly beneath his olive cap
    for (const side of [-1, 1] as const) {
      addStrand(
        [
          [1.06, side * 1.02, 0.012],
          [1.34, side * 1.06, 0.02],
          [1.62, side * 0.98, 0.022],
          [1.82, side * 0.88, 0.014],
        ],
        0.042,
        0.05,
        0.012,
        0.58
      );
      addStrand(
        [
          [1.12, side * 1.38, 0.012],
          [1.42, side * 1.4, 0.02],
          [1.72, side * 1.32, 0.018],
        ],
        0.04,
        0.046,
        0.012,
        0.58
      );
    }
  } else if (style === "buzz") {
    // MR. BRAUN: Short rugged dark-brown temple tufts hugging his crew cut
    for (const side of [-1, 1] as const) {
      addStrand(
        [
          [0.95, side * 1.12, 0.008],
          [1.22, side * 1.14, 0.012],
          [1.46, side * 1.06, 0.008],
        ],
        0.032,
        0.034,
        0.008,
        0.52
      );
    }
  } else if (style === "lukaParted") {
    // LUKA URUSHIBARA: Delicate, neat center-parted glossy black bangs framing her soft cheeks
    for (const side of [-1, 1] as const) {
      addStrand(
        [
          [0.64, side * 0.08, 0.015],
          [0.88, side * 0.24, 0.024],
          [1.14, side * 0.42, 0.024],
          [1.36, side * 0.56, 0.016],
        ],
        0.038,
        0.046,
        0.01,
        0.48
      );
      addStrand(
        [
          [0.68, side * 0.34, 0.015],
          [0.96, side * 0.52, 0.024],
          [1.24, side * 0.68, 0.022],
          [1.48, side * 0.76, 0.014],
        ],
        0.036,
        0.044,
        0.009,
        0.48
      );
    }
    // Single wispy center lock between brows
    addStrand(
      [
        [0.66, 0.0, 0.015],
        [0.92, -0.02, 0.022],
        [1.18, 0.02, 0.016],
      ],
      0.02,
      0.024,
      0.006,
      0.46
    );
  } else if (style === "twinTails") {
    // FARIS NYANNYAN: Thick, bouncy side-swept bubblegum-pink anime bangs
    addStrand(
      [
        [0.64, -0.46, 0.018],
        [0.88, -0.2, 0.032],
        [1.1, 0.1, 0.032],
        [1.24, 0.36, 0.022],
      ],
      0.052,
      0.062,
      0.012,
      0.48
    );
    addStrand(
      [
        [0.68, -0.18, 0.018],
        [0.94, 0.06, 0.03],
        [1.16, 0.3, 0.028],
        [1.28, 0.48, 0.018],
      ],
      0.046,
      0.054,
      0.012,
      0.48
    );
    addStrand(
      [
        [0.72, 0.14, 0.018],
        [0.96, 0.38, 0.028],
        [1.2, 0.58, 0.026],
        [1.36, 0.72, 0.016],
      ],
      0.044,
      0.052,
      0.011,
      0.48
    );
    addStrand(
      [
        [0.7, -0.62, 0.018],
        [0.96, -0.7, 0.028],
        [1.24, -0.74, 0.024],
        [1.42, -0.76, 0.014],
      ],
      0.044,
      0.05,
      0.011,
      0.48
    );
  } else if (style === "moekaMessy") {
    // MOEKA KIRYU: Long, slightly messy reddish-brown bangs shadowing her brow & glasses
    const bangs: [number, number, number][] = [
      [-0.58, 1.48, 0.044],
      [-0.36, 1.39, 0.046],
      [-0.14, 1.36, 0.044],
      [0.08, 1.4, 0.042],
      [0.32, 1.38, 0.045],
      [0.56, 1.46, 0.044],
    ];
    for (const [ph, len, rMid] of bangs) {
      addStrand(
        [
          [0.68, ph * 0.85, 0.016],
          [0.98, ph * 0.96, 0.026],
          [len, ph + (ph < 0 ? 0.04 : -0.04), 0.024],
        ],
        rMid * 0.85,
        rMid,
        0.012,
        0.48
      );
    }
  }
}

/** Multi-link real-life swinging hair sheet (2-tier S-curve pendulum wave from crown -> mid -> waist tips!). */
function longDrapeGeo(
  length: number,
  extra = 0,
  sway?: ChainSway,
  narrowShoulders = false,
  layerOffset = 0
): THREE.BufferGeometry {
  const Nu = 26;
  const Nv = 18;
  const phase = sway?.phase ?? 0;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= Nv; j++) {
    const v = j / Nv;
    const s = sampleChainSway(sway, v);
    const y = 0.16 - v * length + s.billow * 0.14 * v;
    const baseSpread = narrowShoulders
      ? 0.455 + 0.095 * Math.sin(v * Math.PI * 0.85) - 0.04 * v * v
      : 0.495 + 0.08 * Math.sin(v * Math.PI * 0.85) - 0.05 * v * v;
    const zCurve = (narrowShoulders ? -0.175 : -0.125) - 0.16 * Math.sin(v * Math.PI * 0.65) - 0.06 * v - layerOffset;
    const scaleAmp = 0.55 + 0.52 * length;
    const swayX = s.x * 0.48 * scaleAmp;
    const swayZ = (s.z * 0.4 - s.billow * 0.34) * scaleAmp;
    for (let i = 0; i <= Nu; i++) {
      const u = i / Nu;
      const phi = Math.PI * 0.55 + u * Math.PI * 0.9;
      // Organic silky ripple traveling down the hair shaft
      const ripple =
        (0.014 + Math.abs(s.billow) * 0.025) *
        Math.sin(u * Math.PI * 6 - v * 3.8 + phase * 3.2) *
        v;
      const r = baseSpread + extra + ripple + s.billow * 0.085 * v;
      const tipCut =
        v > 0.78
          ? -(0.075 + layerOffset * 0.3) * Math.abs(Math.sin(u * Math.PI * 5 + layerOffset * 6)) * ((v - 0.78) / 0.22)
          : 0;
      const x = r * Math.sin(phi) + swayX + (u - 0.5) * s.billow * 0.14 * v;
      const z = zCurve + r * Math.cos(phi) * 0.56 - (extra > 0 ? extra * 0.55 : 0) + swayZ;
      pos.push(x, y + tipCut - (extra > 0 && j === Nv ? extra : 0), z);
      uv.push(u, 1 - v);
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

/** Tapered side hair lock driven by 2-tier S-curve real-life pendulum physics. */
function sideLockMesh(
  side: 1 | -1,
  length: number,
  curlIn: number,
  radius: number,
  mat: THREE.Material,
  inner: THREE.Material,
  sway?: ChainSway,
  trash?: THREE.BufferGeometry[]
): THREE.Group {
  const grp = new THREE.Group();
  const phase = sway?.phase ?? 0;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const s = sampleChainSway(sway, t);
    const flutter = Math.sin(phase * 3.8 + side * 1.4 - t * 2.5) * 0.015 * t;
    const x =
      side * (0.385 + 0.125 * Math.sin(Math.min(1, t * 1.65) * (Math.PI / 2)) - curlIn * t * t + s.billow * 0.09) +
      s.x * (0.28 + 0.14 * length) +
      flutter;
    const y = 0.27 - t * (length + 0.15) + s.billow * 0.04 * t;
    const z = 0.075 + 0.11 * Math.sin(t * Math.PI * 0.72) - 0.05 * t + s.z * (0.24 + 0.1 * length);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const seg = 18;
  const radial = 9;
  const makeTapered = (ex: number) => {
    const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
    const p = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const center = new THREE.Vector3();
    const vtx = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      curve.getPointAt(t, center);
      const taperTop = Math.min(1, 0.55 + t * 2.5);
      const r = radius * taperTop * (1 - 0.78 * Math.pow(t, 1.5)) + ex;
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        vtx.fromBufferAttribute(p, idx).sub(center).multiplyScalar(r).add(center);
        p.setXYZ(idx, vtx.x, vtx.y, vtx.z);
        uv.setXY(idx, j / radial, 1 - t);
      }
    }
    uv.needsUpdate = true;
    g.computeVertexNormals();
    if (trash) trash.push(g);
    return g;
  };
  grp.add(new THREE.Mesh(makeTapered(0), mat), new THREE.Mesh(makeTapered(0.022), inner));
  return grp;
}

/** Dynamic bouncing collar-grazing nape & lower-side spikes for Okabe's ruffled anime hair. */
function okabeNapeLocks(
  mat: THREE.Material,
  inner: THREE.Material,
  sway?: ChainSway,
  trash?: THREE.BufferGeometry[]
): THREE.Group {
  const grp = new THREE.Group();
  // Includes lower-side neck spikes (phi ±1.92) visible from front like the reference photo, plus back nape tufts!
  const specs: [number, number, number][] = [
    [-1.92, -0.06, 0.24],
    [-2.48, -0.03, 0.26],
    [-2.94, 0, 0.24],
    [2.94, 0, 0.24],
    [2.48, 0.03, 0.26],
    [1.92, 0.06, 0.24],
  ];
  for (const [ph, flareX, len] of specs) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const s = sampleChainSway(sway, t);
      const r = 0.495 + 0.045 * t;
      const x = r * Math.sin(ph) + flareX * t + s.x * 0.22;
      const y = -0.15 - len * t;
      const z = r * Math.cos(ph) - 0.06 * t + s.z * 0.18 - s.billow * 0.08;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const gM = taperedStrandGeo(pts, 0.032, 0.036, 0.005, 0.65, 0);
    const gI = taperedStrandGeo(pts, 0.032, 0.036, 0.005, 0.65, 0.017);
    if (trash) trash.push(gM, gI);
    grp.add(new THREE.Mesh(gM, mat), new THREE.Mesh(gI, inner));
  }
  return grp;
}

let twinTailTieGeo: THREE.SphereGeometry | null = null;
let twinTailTieInkGeo: THREE.SphereGeometry | null = null;

function getHairMaterial(p: Hair, light: V3): THREE.MeshStandardMaterial {
  const mk = `${p.color}|${Math.round(light[0] * 20)},${Math.round(light[1] * 20)},${Math.round(light[2] * 20)}`;
  let mat = hairMatCache.get(mk);
  if (!mat) {
    mat = paintMat({
      color: p.color,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.15,
      light,
      side: THREE.DoubleSide,
    });
    hairMatCache.set(mk, mat);
  }
  return mat;
}

export function makeHair(
  p: Hair,
  light: V3,
  sway?: ChainSway,
  trash?: THREE.BufferGeometry[]
): THREE.Object3D {
  const baseKey = JSON.stringify([p, light.map((n) => Math.round(n * 20))]);
  const mat = getHairMaterial(p, light);
  const inner = inkMat(INK, THREE.BackSide);

  let base = hairBaseCache.get(baseKey);
  if (!base) {
    const vol = p.vol ?? 0.02;
    const g = new THREE.Group();
    const ink = inkMat(INK);

    const lim = (phi: number) => {
      const s = backness(phi);
      let t = p.theta;
      if (p.style === "swept") {
        // Lower front hairline slightly so crown cap blends smoothly into swept forehead locks
        const frontArc = Math.cos(Math.min(Math.PI * 0.5, Math.abs(phi) * 0.85));
        t += (0.095 + 0.04 * frontArc + 0.042 * Math.sin(phi * 5 + 0.5)) * (1 - s);
      } else if (p.style === "longStraight" || p.style === "twinTails") {
        t += 0.04 * Math.cos(phi * 2 - 0.4) * (1 - s);
      } else if (p.style === "buzz") {
        // Slightly receding hairline at front temples (Mr. Braun!)
        const temple = Math.exp(-Math.pow((Math.abs(phi) - 0.55) / 0.28, 2));
        t -= 0.13 * temple * (1 - s);
      }
      return t + (HAIR_NAPE - p.theta) * s;
    };

    g.add(
      new THREE.Mesh(capGeo(HAIR_R, HAIR_RY, lim, { seg: 128, vol }), mat),
      new THREE.Mesh(
        capGeo(HAIR_R, HAIR_RY, lim, { seg: 128, vol, extra: 0.029, more: 0.036, low: [1.05, 1.4, 0.01] }),
        inner
      )
    );

    if (p.style !== "shortCap" && p.style !== "buzz") {
      const edgeR = p.style === "swept" ? 0.009 : 0.014;
      const edgeEx = p.style === "swept" ? -0.003 : 0.004;
      g.add(
        new THREE.Mesh(
          edgeGeo(HAIR_R, HAIR_RY, (phi) => lim(phi) + 0.02, { extra: edgeEx, radius: edgeR, vol, n: 220 }),
          ink
        )
      );
    }

    add3DBangs(p.style, g, mat, inner);
    hairBaseCache.set(baseKey, g);
    base = g;
  }

  const out = base.clone();

  // Dynamic real-life swinging hair layers (disposed cleanly via trash on rebuild)
  if (p.style === "longStraight") {
    const len = p.length ?? 1.54;
    // Main waist-length silky drape + secondary feathered outer hair layer for rich anime beauty & wave motion
    const gDrape = longDrapeGeo(len, 0, sway, true, 0);
    const gDrapeInk = longDrapeGeo(len, 0.028, sway, true, 0);
    const gLayer2 = longDrapeGeo(len * 0.72, 0, sway, true, 0.032);
    if (trash) trash.push(gDrape, gDrapeInk, gLayer2);
    out.add(new THREE.Mesh(gDrape, mat), new THREE.Mesh(gDrapeInk, inner), new THREE.Mesh(gLayer2, mat));
    out.add(sideLockMesh(-1, 0.68, 0.05, 0.06, mat, inner, sway, trash));
    out.add(sideLockMesh(1, 0.68, 0.05, 0.06, mat, inner, sway, trash));
  } else if (p.style === "bob") {
    const bobLen = p.length ?? 0.56;
    const gBob = longDrapeGeo(bobLen, 0, sway, false, 0);
    const gBobInk = longDrapeGeo(bobLen, 0.028, sway, false, 0);
    if (trash) trash.push(gBob, gBobInk);
    out.add(new THREE.Mesh(gBob, mat), new THREE.Mesh(gBobInk, inner));
    // Extra-cute fuller inward-curled bob cheek locks
    out.add(sideLockMesh(-1, 0.49, 0.15, 0.076, mat, inner, sway, trash));
    out.add(sideLockMesh(1, 0.49, 0.15, 0.076, mat, inner, sway, trash));
  } else if (p.style === "lukaParted") {
    // Luka Urushibara: straight, glossy black hair cut just past the chin with sleek framing cheek locks
    const len = p.length ?? 0.68;
    const gLuka = longDrapeGeo(len, 0, sway, true, 0);
    const gLukaInk = longDrapeGeo(len, 0.028, sway, true, 0);
    if (trash) trash.push(gLuka, gLukaInk);
    out.add(new THREE.Mesh(gLuka, mat), new THREE.Mesh(gLukaInk, inner));
    out.add(sideLockMesh(-1, 0.56, 0.07, 0.068, mat, inner, sway, trash));
    out.add(sideLockMesh(1, 0.56, 0.07, 0.068, mat, inner, sway, trash));
  } else if (p.style === "moekaMessy") {
    // Moeka Kiryu: shoulder-length slightly messy reddish-brown hair with layered uneven strands
    const len = p.length ?? 0.86;
    const gMoeka = longDrapeGeo(len, 0, sway, true, 0);
    const gMoekaInk = longDrapeGeo(len, 0.028, sway, true, 0);
    if (trash) trash.push(gMoeka, gMoekaInk);
    out.add(new THREE.Mesh(gMoeka, mat), new THREE.Mesh(gMoekaInk, inner));
    out.add(sideLockMesh(-1, 0.66, 0.02, 0.066, mat, inner, sway, trash));
    out.add(sideLockMesh(1, 0.72, 0.03, 0.064, mat, inner, sway, trash));
  } else if (p.style === "twinTails") {
    // FARIS NYANNYAN: High, voluminous, bouncy bubblegum-pink twin-tails with physics swing & ribbon ties!
    const tailLen = p.length ?? 1.24;
    const tieMat = getBandMat(p.tieColor ?? "#241D28", light);
    const phase = sway?.phase ?? 0;

    // Soft short back nape hair beneath twin-tails
    const gNape = longDrapeGeo(0.36, 0, sway, false, 0);
    const gNapeInk = longDrapeGeo(0.36, 0.026, sway, false, 0);
    if (trash) trash.push(gNape, gNapeInk);
    out.add(new THREE.Mesh(gNape, mat), new THREE.Mesh(gNapeInk, inner));
    out.add(sideLockMesh(-1, 0.45, 0.06, 0.056, mat, inner, sway, trash));
    out.add(sideLockMesh(1, 0.45, 0.06, 0.056, mat, inner, sway, trash));

    for (const side of [-1, 1] as const) {
      // Hair tie ribbon knot perched high on upper crown sides (shared cached geometry — zero per-frame alloc/leak)
      const tieBall = new THREE.Mesh(
        (twinTailTieGeo ??= new THREE.SphereGeometry(0.088, 10, 8)),
        tieMat
      );
      tieBall.position.set(side * 0.46, 0.34, -0.06);
      const tieBallInk = new THREE.Mesh(
        (twinTailTieInkGeo ??= new THREE.SphereGeometry(0.11, 10, 8)),
        inner
      );
      tieBallInk.position.copy(tieBall.position);
      out.add(tieBall, tieBallInk);

      // Thick voluminous swinging twin-tail plume!
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const s = sampleChainSway(sway, t);
        const bounce = Math.sin(phase * 4.2 + side * 1.1 - t * 2.8) * 0.028 * t;
        const archOut = Math.sin(Math.min(1, t * 1.45) * (Math.PI * 0.68)) * 0.38;
        const x =
          side * (0.48 + archOut + 0.06 * Math.sin(t * Math.PI * 2.2) + s.billow * 0.14 * t) +
          s.x * 0.44 * t +
          bounce;
        const y = 0.36 + 0.12 * Math.sin(Math.min(1, t * 3.2) * Math.PI) - tailLen * Math.pow(t, 1.08) + s.billow * 0.08 * t;
        const z = -0.07 - 0.12 * Math.sin(t * Math.PI * 0.75) + s.z * 0.32 * t;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const gMain = taperedStrandGeo(pts, 0.078, 0.155, 0.024, 0.86, 0);
      const gInk = taperedStrandGeo(pts, 0.078, 0.155, 0.024, 0.86, 0.022);
      if (trash) trash.push(gMain, gInk);
      out.add(new THREE.Mesh(gMain, mat), new THREE.Mesh(gInk, inner));
    }
  } else if (p.style === "swept") {
    out.add(okabeNapeLocks(mat, inner, sway, trash));
  }

  return out;
}
