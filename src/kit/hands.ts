// Cartoon Shorts Kit · Sculpted 5-Finger Gloved Hands with Plum Ink Shells
// Every character wears tailored outfit-matched gloves with crisp BackSide plum outlines
// and pose-aware articulation (open, relaxed, grip, point, paw).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { HeldPropKind } from "./skeleton";
import { INK, inkMat, paintMat, type Layer } from "./paint";

export interface GloveStyle {
  /** Primary glove fabric/leather color matching the outfit. */
  color: string;
  /** Tailored wrist cuff or strap color matching jacket cuffs, trim, or collar. */
  cuffColor: string;
  /** Optional cuff/knuckle accent trim color (button, piping, knuckle guard). */
  trimColor?: string;
  /** Surface PBR finish preset (strictly matte / low-sheen, zero plastic glare). */
  finish?: "fabric" | "leather" | "tactical";
}

export type HandPoseKind = "open" | "relaxed" | "grip" | "point" | "paw";

export interface MinimalGloveStyleInput {
  glove?: GloveStyle;
  coatTail?: { color: string; lining?: string; lapelColor?: string };
  tunicSkirt?: { color: string; skirtColor?: string; trimColor?: string; collarColor?: string };
  upperSleeve?: { color: string; cuffColor?: string };
  clothes: Layer[];
  shoeColor?: string;
}

interface FingerSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  r1: number;
  r2: number;
  len1: number;
  len2: number;
  splay: number;
  curl1: number;
  curl2: number;
  isThumb?: boolean;
}

interface HandGeoPack {
  body: THREE.BufferGeometry;
  bodyInk: THREE.BufferGeometry;
  cuff: THREE.BufferGeometry;
  cuffInk: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  trimInk: THREE.BufferGeometry;
}

const handGeoCache = new Map<string, HandGeoPack>();

const _forearm = new THREE.Vector3();
const _inward = new THREE.Vector3();
const _backTarget = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _worldDown = new THREE.Vector3(0, -1, 0);
const _worldUp = new THREE.Vector3(0, 1, 0);
const _offset = new THREE.Vector3();

/** Normalize geometry attributes so BufferGeometryUtils.mergeGeometries merges cleanly. */
function prepForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped = parts.map(prepForMerge);
  const merged = mergeGeometries(prepped, false);
  for (const p of prepped) p.dispose();
  if (!merged) {
    return new THREE.SphereGeometry(0.05, 12, 10);
  }
  return merged;
}

function buildSculptedPalm(extra: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 18, 12);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    // Slightly wider across knuckles (+z), fuller heel at wrist (-z), gentle dorsal arch (+y)
    const rx = 0.063 * (1 + 0.13 * uz) + extra;
    const ry = 0.032 * (1 - 0.1 * uz) + extra;
    const rz = 0.044 + extra * 0.9;
    const dorsalArch = 0.006 * (1 - ux * ux) * (uy > 0 ? 1 : -0.3);
    pos.setXYZ(i, ux * rx, uy * ry + dorsalArch, uz * rz);
  }
  g.computeVertexNormals();
  return g;
}

function buildFingerParts(spec: FingerSpec, sideSign: 1 | -1, extra: number): THREE.BufferGeometry[] {
  const r1 = spec.r1 + extra;
  const r2 = spec.r2 + extra;
  const parts: THREE.BufferGeometry[] = [];

  if (spec.isThumb) {
    // Thumb abducts out toward +x * sideSign and opposes inward toward -y palm
    const prox = new THREE.CapsuleGeometry(r1, spec.len1, 4, 8);
    prox.translate(0, spec.len1 * 0.5, 0);
    prox.rotateX(Math.PI / 2);

    const proxPivot = new THREE.Matrix4();
    const proxQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(spec.curl1, sideSign * spec.splay, sideSign * -0.45, "YXZ")
    );
    proxPivot.compose(new THREE.Vector3(spec.baseX, spec.baseY, spec.baseZ), proxQuat, new THREE.Vector3(1, 1, 1));
    prox.applyMatrix4(proxPivot);
    parts.push(prox);

    const tipBaseLocal = new THREE.Vector3(0, 0, spec.len1).applyQuaternion(proxQuat).add(
      new THREE.Vector3(spec.baseX, spec.baseY, spec.baseZ)
    );
    const dist = new THREE.CapsuleGeometry(r2, spec.len2, 4, 8);
    dist.translate(0, spec.len2 * 0.5, 0);
    dist.rotateX(Math.PI / 2);
    const distQuat = proxQuat
      .clone()
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(spec.curl2, sideSign * -0.22, 0, "YXZ")));
    const distMat = new THREE.Matrix4().compose(tipBaseLocal, distQuat, new THREE.Vector3(1, 1, 1));
    dist.applyMatrix4(distMat);
    parts.push(dist);
    return parts;
  }

  // Standard finger: proximal phalanx + distal phalanx aligned along +z and curled toward -y palm
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(spec.curl1, sideSign * spec.splay, 0, "YXZ"));
  const prox = new THREE.CapsuleGeometry(r1, spec.len1, 4, 8);
  prox.translate(0, spec.len1 * 0.5, 0);
  prox.rotateX(Math.PI / 2);
  prox.applyMatrix4(
    new THREE.Matrix4().compose(new THREE.Vector3(spec.baseX, spec.baseY, spec.baseZ), q1, new THREE.Vector3(1, 1, 1))
  );
  parts.push(prox);

  const midPos = new THREE.Vector3(0, 0, spec.len1)
    .applyQuaternion(q1)
    .add(new THREE.Vector3(spec.baseX, spec.baseY, spec.baseZ));
  const q2 = q1.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(spec.curl2, 0, 0, "YXZ")));
  const dist = new THREE.CapsuleGeometry(r2, spec.len2, 4, 8);
  dist.translate(0, spec.len2 * 0.5, 0);
  dist.rotateX(Math.PI / 2);
  dist.applyMatrix4(new THREE.Matrix4().compose(midPos, q2, new THREE.Vector3(1, 1, 1)));
  parts.push(dist);
  return parts;
}

function getFingerSpecs(sideSign: 1 | -1, handPose: HandPoseKind): FingerSpec[] {
  const splayMul = handPose === "open" ? 1.35 : handPose === "point" ? 0.65 : 0.92;
  const curls: Record<
    HandPoseKind,
    {
      index: [number, number];
      middle: [number, number];
      ring: [number, number];
      pinky: [number, number];
      thumb: [number, number];
      thumbSplay: number;
    }
  > = {
    open: {
      index: [0.14, 0.18],
      middle: [0.17, 0.21],
      ring: [0.22, 0.26],
      pinky: [0.28, 0.32],
      thumb: [0.12, 0.18],
      thumbSplay: 0.62,
    },
    relaxed: {
      index: [0.32, 0.4],
      middle: [0.4, 0.48],
      ring: [0.48, 0.56],
      pinky: [0.58, 0.66],
      thumb: [0.24, 0.32],
      thumbSplay: 0.52,
    },
    grip: {
      index: [0.84, 0.96],
      middle: [0.9, 1.02],
      ring: [0.94, 1.06],
      pinky: [0.98, 1.1],
      thumb: [0.42, 0.56],
      thumbSplay: 0.42,
    },
    point: {
      index: [0.03, 0.05],
      middle: [1.05, 1.15],
      ring: [1.12, 1.22],
      pinky: [1.18, 1.26],
      thumb: [0.48, 0.6],
      thumbSplay: 0.36,
    },
    paw: {
      index: [0.72, 0.94],
      middle: [0.76, 0.96],
      ring: [0.78, 0.98],
      pinky: [0.82, 1.0],
      thumb: [0.38, 0.52],
      thumbSplay: 0.44,
    },
  };
  const c = curls[handPose];

  return [
    // Thumb (+x * sideSign)
    {
      baseX: sideSign * 0.052,
      baseY: -0.008,
      baseZ: -0.006,
      r1: 0.0145,
      r2: 0.0126,
      len1: 0.032,
      len2: 0.026,
      splay: c.thumbSplay,
      curl1: c.thumb[0],
      curl2: c.thumb[1],
      isThumb: true,
    },
    // Index finger
    {
      baseX: sideSign * 0.042,
      baseY: 0.002,
      baseZ: 0.034,
      r1: 0.0132,
      r2: 0.0112,
      len1: 0.036,
      len2: 0.03,
      splay: handPose === "point" ? 0.01 : 0.1 * splayMul,
      curl1: c.index[0],
      curl2: c.index[1],
    },
    // Middle finger
    {
      baseX: sideSign * 0.014,
      baseY: 0.004,
      baseZ: 0.038,
      r1: 0.0136,
      r2: 0.0116,
      len1: 0.041,
      len2: 0.034,
      splay: 0.02 * splayMul,
      curl1: c.middle[0],
      curl2: c.middle[1],
    },
    // Ring finger
    {
      baseX: sideSign * -0.015,
      baseY: 0.002,
      baseZ: 0.035,
      r1: 0.0128,
      r2: 0.0108,
      len1: 0.037,
      len2: 0.031,
      splay: -0.06 * splayMul,
      curl1: c.ring[0],
      curl2: c.ring[1],
    },
    // Pinky finger
    {
      baseX: sideSign * -0.041,
      baseY: -0.002,
      baseZ: 0.028,
      r1: 0.0112,
      r2: 0.0094,
      len1: 0.029,
      len2: 0.024,
      splay: -0.14 * splayMul,
      curl1: c.pinky[0],
      curl2: c.pinky[1],
    },
  ];
}

function buildCuffGeometry(extra: number): THREE.BufferGeometry {
  const h = 0.052 + extra * 1.1;
  // Slightly flared glove wrist cuff covering forearm end (-0.076 .. -0.024)
  const g = new THREE.CylinderGeometry(0.041 + extra, 0.049 + extra, h, 16, 1, false);
  g.rotateX(Math.PI / 2);
  g.scale(1.16, 0.84, 1);
  g.translate(0, 0, -0.05);
  g.computeVertexNormals();
  return g;
}

function buildTrimGeometry(sideSign: 1 | -1, extra: number): THREE.BufferGeometry {
  // Tailored back-of-wrist cuff strap + subtle decorative knuckle band/stud
  const strap = new THREE.CylinderGeometry(0.044 + extra, 0.046 + extra, 0.014 + extra * 1.4, 16, 1, false);
  strap.rotateX(Math.PI / 2);
  strap.scale(1.17, 0.85, 1);
  strap.translate(0, 0, -0.031);

  const button = new THREE.SphereGeometry(0.01 + extra * 0.85, 10, 8);
  button.scale(1, 0.55, 1);
  button.translate(sideSign * -0.012, 0.035, -0.031);

  return mergeParts([strap, button]);
}

/**
 * Cached unit-scale gloved 5-finger hand geometry pack (palm + 5 two-joint fingers + flared cuff + trim)
 * paired with slim BackSide plum ink shells so adjacent fingers stay crisply separated.
 */
export function getGlovedHandGeoPack(sideSign: 1 | -1, handPose: HandPoseKind): HandGeoPack {
  const key = `${sideSign > 0 ? "R" : "L"}|${handPose}`;
  const hit = handGeoCache.get(key);
  if (hit) return hit;

  const specs = getFingerSpecs(sideSign, handPose);
  const solidParts: THREE.BufferGeometry[] = [buildSculptedPalm(0)];
  const inkParts: THREE.BufferGeometry[] = [buildSculptedPalm(0.011)];

  for (const sp of specs) {
    solidParts.push(...buildFingerParts(sp, sideSign, 0));
    // Slim 0.0068 ink shell on fingers so each finger has a sharp plum border without merging into a blob
    inkParts.push(...buildFingerParts(sp, sideSign, 0.0068));
  }

  const pack: HandGeoPack = {
    body: mergeParts(solidParts),
    bodyInk: mergeParts(inkParts),
    cuff: buildCuffGeometry(0),
    cuffInk: buildCuffGeometry(0.011),
    trim: buildTrimGeometry(sideSign, 0),
    trimInk: buildTrimGeometry(sideSign, 0.0085),
  };
  handGeoCache.set(key, pack);
  return pack;
}

/** Automatically resolves an outfit-matched GloveStyle if not explicitly defined on Style3. */
export function resolveGloveStyle(sty: MinimalGloveStyleInput): GloveStyle {
  if (sty.glove) return sty.glove;

  const coat = sty.coatTail;
  const dress = sty.tunicSkirt;
  const sleeve = sty.upperSleeve;
  const shirtLayer = sty.clothes.find((l) => l.t === "plain");
  const baseShirt = shirtLayer && shirtLayer.t === "plain" ? shirtLayer.color : "#E4E6EC";

  if (coat) {
    return {
      color: coat.color,
      cuffColor: coat.lining ?? coat.lapelColor ?? baseShirt,
      trimColor: coat.lapelColor,
      finish: "fabric",
    };
  }
  if (dress) {
    return {
      color: dress.color,
      cuffColor: dress.trimColor ?? dress.collarColor ?? "#FFFFFF",
      trimColor: dress.collarColor ?? dress.trimColor,
      finish: "fabric",
    };
  }
  return {
    color: sleeve?.color ?? baseShirt,
    cuffColor: sleeve?.cuffColor ?? sty.shoeColor ?? "#36333D",
    finish: "fabric",
  };
}

/** Determines natural glove finger pose from character gesture & whether this hand holds/braces a prop. */
export function inferHandPose(opts: {
  side: "R" | "L";
  holdingProp: boolean;
  nearPropHand: boolean;
  handPoseHint?: HandPoseKind;
}): HandPoseKind {
  if (opts.holdingProp || opts.nearPropHand) return "grip";
  if (opts.handPoseHint) return opts.handPoseHint;
  return "relaxed";
}

function getFinishPbr(finish: GloveStyle["finish"]): { roughness: number; metalness: number; envMapIntensity: number } {
  if (finish === "leather") {
    return { roughness: 0.78, metalness: 0.04, envMapIntensity: 0.16 };
  }
  if (finish === "tactical") {
    return { roughness: 0.8, metalness: 0.06, envMapIntensity: 0.15 };
  }
  return { roughness: 0.92, metalness: 0.0, envMapIntensity: 0.12 };
}

export interface HandPlacement {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/**
 * Computes anatomical wrist-to-fingertip orientation and subtle prop-cradling offset
 * for both free arms and prop-gripping hands (zero gimbal flip across arm elevations).
 */
export function computeGlovedHandPlacement(opts: {
  sideSign: 1 | -1;
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  hand: THREE.Vector3;
  front: THREE.Vector3;
  right: THREE.Vector3;
  handScale: number;
  handPose: HandPoseKind;
  heldPropKind?: HeldPropKind;
  heldPropQuat?: THREE.Quaternion;
  otherHandPos?: THREE.Vector3;
}): HandPlacement {
  const { sideSign, shoulder, hand, elbow, front, right, handScale, handPose, heldPropKind, heldPropQuat, otherHandPos } =
    opts;

  // Prop-holding hand: align palm cleanly against back/grip of prop so fingers wrap instead of clipping LCD screens
  if (heldPropKind && heldPropQuat) {
    if (heldPropKind === "flipPhone" || heldPropKind === "glowPhone") {
      // In phone local space: +z = LCD screen, -z = back cover, +y = lid up
      // Fingers wrap across back toward opposite edge; palm (-Y_hand) presses against -z_prop
      _zAxis.set(-0.9 * sideSign, 0.14, 0.38).normalize().applyQuaternion(heldPropQuat);
      _yAxis.set(0.32 * sideSign, -0.08, -0.94).normalize().applyQuaternion(heldPropQuat);
      _xAxis.crossVectors(_yAxis, _zAxis).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      const q = new THREE.Quaternion().setFromRotationMatrix(_mat4);
      // Shift palm slightly behind (-z_prop) so screen remains crisp and unoccluded
      _offset.copy(_yAxis).multiplyScalar(0.032 * handScale);
      return { position: hand.clone().add(_offset), quaternion: q };
    }
    if (heldPropKind === "pager") {
      // Pager LCD faces +z_prop; cradle bottom/back so green display stays 100% readable
      _zAxis.set(-0.35 * sideSign, 0.86, 0.36).normalize().applyQuaternion(heldPropQuat);
      _yAxis.set(0.18 * sideSign, -0.34, -0.92).normalize().applyQuaternion(heldPropQuat);
      _xAxis.crossVectors(_yAxis, _zAxis).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      const q = new THREE.Quaternion().setFromRotationMatrix(_mat4);
      _offset.copy(_yAxis).multiplyScalar(0.034 * handScale);
      return { position: hand.clone().add(_offset), quaternion: q };
    }
    if (heldPropKind === "suppressedSmg") {
      // SMG pistol grip extends down (-y_prop), barrel along +z_prop
      _zAxis.set(-0.88 * sideSign, -0.1, 0.46).normalize().applyQuaternion(heldPropQuat);
      _yAxis.set(0.42 * sideSign, 0.08, -0.9).normalize().applyQuaternion(heldPropQuat);
      _xAxis.crossVectors(_yAxis, _zAxis).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      const q = new THREE.Quaternion().setFromRotationMatrix(_mat4);
      _offset.copy(_yAxis).multiplyScalar(0.024 * handScale);
      return { position: hand.clone().add(_offset), quaternion: q };
    }
  }

  _forearm.subVectors(hand, elbow);
  if (_forearm.lengthSq() < 1e-6) {
    _forearm.copy(front);
  }
  _zAxis.copy(_forearm).normalize();

  // Inward toward character midline: for Right hand (sideSign=+1 at -right? wait: right is +R), inward is -sideSign * right
  _inward.copy(right).multiplyScalar(-sideSign);

  // If left hand is bracing near a prop held in the other hand (e.g. Moeka texting or Rounder aiming), face palm toward otherHandPos
  if (handPose === "grip" && otherHandPos && otherHandPos.distanceTo(hand) < 0.65) {
    _backTarget.subVectors(hand, otherHandPos).addScaledVector(front, -0.25);
  } else if (handPose === "paw") {
    // Faris cat-paw pose: palms tilt playfully forward/downward toward viewer
    _backTarget.copy(front).multiplyScalar(-0.72).addScaledVector(_worldUp, 0.55).addScaledVector(_inward, -0.35);
  } else {
    // Blend from inward-facing palm (arms down/forward) to forward-facing palm (arms raised overhead/waving)
    const raise = Math.min(1, Math.max(0, (hand.y - (shoulder.y - 0.12)) / 0.55));
    _backTarget
      .copy(_inward)
      .multiplyScalar(-(0.86 - 0.34 * raise))
      .addScaledVector(front, -0.24 - 0.62 * raise)
      .addScaledVector(_worldDown, -0.22 * (1 - raise));
  }

  // Orthogonalize back-of-hand direction (+Y) against forearm axis (+Z)
  _yAxis.copy(_backTarget).addScaledVector(_zAxis, -_backTarget.dot(_zAxis));
  if (_yAxis.lengthSq() < 1e-5) {
    _yAxis.crossVectors(_zAxis, right);
    if (_yAxis.lengthSq() < 1e-5) _yAxis.copy(front);
  }
  _yAxis.normalize();

  _xAxis.crossVectors(_yAxis, _zAxis).normalize();
  _yAxis.crossVectors(_zAxis, _xAxis).normalize();
  _mat4.makeBasis(_xAxis, _yAxis, _zAxis);

  return {
    position: hand.clone(),
    quaternion: new THREE.Quaternion().setFromRotationMatrix(_mat4),
  };
}

const gloveMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getCachedGloveMat(
  color: string,
  finish: GloveStyle["finish"],
  pbr: { roughness: number; metalness: number; envMapIntensity: number },
  light: [number, number, number]
): THREE.MeshStandardMaterial {
  const key = `${color}|${finish ?? "fabric"}`;
  let m = gloveMatCache.get(key);
  if (!m) {
    m = paintMat({
      color,
      roughness: pbr.roughness,
      metalness: pbr.metalness,
      envMapIntensity: pbr.envMapIntensity,
      light,
    });
    gloveMatCache.set(key, m);
  }
  return m;
}

/** Builds a sculpted 5-finger gloved hand THREE.Group with outfit-matched PBR materials & slim plum outlines. */
export function buildGlovedHand(opts: {
  sideSign: 1 | -1;
  handPose: HandPoseKind;
  glove: GloveStyle;
  handScale: number;
  light: [number, number, number];
  trash: (THREE.BufferGeometry | THREE.Texture | THREE.Material)[];
  sharedInkMat?: THREE.Material;
}): THREE.Group {
  const { sideSign, handPose, glove, handScale, light, trash, sharedInkMat } = opts;
  const pack = getGlovedHandGeoPack(sideSign, handPose);
  const pbr = getFinishPbr(glove.finish);

  const bodyMat = getCachedGloveMat(glove.color, glove.finish, pbr, light);
  const cuffMat = getCachedGloveMat(glove.cuffColor, glove.finish, pbr, light);
  const trimMat = glove.trimColor ? getCachedGloveMat(glove.trimColor, glove.finish, pbr, light) : cuffMat;
  const ink = sharedInkMat ?? inkMat(INK, THREE.BackSide);
  if (!sharedInkMat) trash.push(ink);

  const grp = new THREE.Group();
  grp.scale.setScalar(handScale);

  const bodyMesh = new THREE.Mesh(pack.body, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  const bodyInk = new THREE.Mesh(pack.bodyInk, ink);
  bodyInk.castShadow = false;
  bodyInk.receiveShadow = false;

  const cuffMesh = new THREE.Mesh(pack.cuff, cuffMat);
  cuffMesh.castShadow = true;
  cuffMesh.receiveShadow = true;
  const cuffInk = new THREE.Mesh(pack.cuffInk, ink);
  cuffInk.castShadow = false;
  cuffInk.receiveShadow = false;

  const trimMesh = new THREE.Mesh(pack.trim, trimMat);
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  const trimInk = new THREE.Mesh(pack.trimInk, ink);
  trimInk.castShadow = false;
  trimInk.receiveShadow = false;

  grp.add(bodyMesh, bodyInk, cuffMesh, cuffInk, trimMesh, trimInk);
  return grp;
}
