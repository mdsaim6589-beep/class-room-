// Cartoon Shorts Kit · 3D IK Skeleton
// Pure function of the pose: no state between frames. Unit: D = head width = 1.
import * as THREE from "three";
import type { ChainSway } from "./clothPhysics";
import type { HandPoseKind } from "./hands";

export type V3 = [number, number, number];

/** Foot: p = ankle (end of the leg stroke), heading = where the hook points (rad, 0 = +z), toe = hook pitch (rad, + = toe down). */
export interface Foot {
  p: V3;
  heading: number;
  toe?: number;
}

export type Eyes = "moon" | "line" | "chevron" | "O" | "arc" | "blank" | "ring" | "big" | "sharp" | "closed";
export type Mouth =
  | "smirk"
  | "line"
  | "wavy"
  | "teeth"
  | "o"
  | "laugh"
  | "smile"
  | "talk"
  | "frown"
  | "openSmile"
  | "cat"
  | "pout"
  | "grit"
  | "gasp"
  | "slack";

export interface MouthShape {
  w: number;
  h: number;
  teeth?: number;
  tongue?: number;
  round?: number;
}

export interface Face {
  eyes: Eyes;
  lid?: number;
  /** Raises the lower eyelid for smug, skeptical, flustered, or intense anime squints (0..1). */
  lowerLid?: number;
  blink?: number;
  irisColor?: string;
  eyelash?: "cute" | "elegant";
  /** Subtle anime nose styling: delicate button glint for girls, sharp anime bridge shadow for Okabe. */
  noseStyle?: "cute" | "anime";
  cuteNose?: boolean;
  /** Thick expressive brows for Okabe/Daru, delicate tapered anime brows for Kurisu/Mayuri. */
  browWeight?: "thick" | "delicate";
  mouth: Mouth;
  mouthScale?: number;
  mouthTilt?: number;
  mouthX?: number;
  mouthOpen?: number;
  brows?: { ang: number; height: number; asym?: number } | null;
  eyesY?: number;
  talk?: MouthShape;
  locks?: string;
  locksStyle?: "messy" | "sideSwept" | "straightBangs" | "sideburns";
  blush?: number;
  sweat?: boolean;
  /** Sparkling 4-point anime stars inside eyes (Excited / Tuturu!). */
  starEyes?: boolean;
  /** Pinprick trembling pupils for dramatic anime shock/panic. */
  shockShrink?: boolean;
  /** Classic red anime temple anger/tsundere pop vein. */
  angerVein?: boolean;
  /** Vertical pale-blue anime dread/gloom forehead shadow lines. */
  gloomShade?: boolean;
  /** Heavy dark under-eye exhaustion circles (Frantic Desperation / Hollow Defeat). */
  eyeBags?: boolean;
  /** Glistening emotional tears along lower lash line (Mayuri Quiet Dread). */
  tears?: boolean;
  /** Pale washed-out horror wash over upper face (Past-Self Pure Horror). */
  paleTerror?: boolean;
  look?: [number, number];
}

export type HeldPropKind = "flipPhone" | "notebook" | "pager" | "glowPhone" | "suppressedSmg" | "chalk";

export interface Pose3 {
  hips: V3;
  turn: number;
  lean?: [number, number];
  /** Character-local lean [sideRightRad, forwardRad] that rotates cleanly with pose.turn! */
  localLean?: [number, number];
  bend?: [number, number];
  head?: {
    turn?: number;
    /** Vertical head nod in radians (+ = nod/look down, - = tilt chin/look up). */
    pitch?: number;
    /** Camera-plane tilt (legacy) or character-local side tilt in radians. */
    tilt?: number;
    /** Character-local head roll (cute side cock) in radians. */
    roll?: number;
    dx?: number;
    dy?: number;
    faceY?: number;
    hatY?: number;
    hatTilt?: number;
    swing?: number;
  };
  footR: Foot;
  footL: Foot;
  handR: V3;
  handL: V3;
  handPoseR?: HandPoseKind;
  handPoseL?: HandPoseKind;
  coat?: number;
  /** Real-time 2-tier coupled pendulum chain for realistic hair, coat, skirt & ribbon swing. */
  clothSway?: ChainSway;
  heldProp?: {
    hand: "R" | "L";
    kind: HeldPropKind;
    yaw?: number;
    pitch?: number;
    tilt?: number;
    closed?: boolean;
  };
  elbowPoleR?: V3;
  elbowPoleL?: V3;
  kneePoleR?: V3;
  kneePoleL?: V3;
  face: Face;
}

/** Measurements in D (character_sheet.md §1–§5). */
export const DIM = {
  spineLen: 1.28,
  chin: 1.08,
  rmax: 0.365,
  rtop: 0.31,
  sb: 0.3,
  st: 1.06,
  headR: 0.5,
  headH: 0.93,
  thigh: 0.65,
  shin: 0.65,
  upperArm: 0.66,
  forearm: 0.46,
  stroke: 0.031,
  hand: 0.08,
  foot: 0.22,
  inkHead: 0.032,
  inkTorso: 0.03,
  shoulderS: 0.97,
  shoulderX: 0.235,
  hipS: 0.07,
  hipX: 0.13,
};

const v = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Analytic two-bone IK (law of cosines) with a pole vector. Constant lengths; capped at 98.5% so limbs never lock straight. */
export function ik2(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const d = target.clone().sub(root);
  let L = d.length();
  const dir = L > 1e-5 ? d.clone().divideScalar(L) : new THREE.Vector3(0, -1, 0);
  L = Math.min(Math.max(L, Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.985);
  const tip = root.clone().addScaledVector(dir, L);
  const cosA = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L);
  const m = l1 * cosA;
  const h = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-8) perp.set(dir.y, -dir.x, 0.3);
  perp.normalize();
  const joint = root.clone().addScaledVector(dir, m).addScaledVector(perp, h);
  return { joint, tip };
}

export interface Joints {
  spine: (t: number) => { p: THREE.Vector3; tan: THREE.Vector3 };
  front: THREE.Vector3;
  right: THREE.Vector3;
  chin: THREE.Vector3;
  head: THREE.Vector3;
  headAxis: THREE.Vector3;
  shoulderR: THREE.Vector3;
  shoulderL: THREE.Vector3;
  elbowR: THREE.Vector3;
  elbowL: THREE.Vector3;
  handR: THREE.Vector3;
  handL: THREE.Vector3;
  hipR: THREE.Vector3;
  hipL: THREE.Vector3;
  kneeR: THREE.Vector3;
  kneeL: THREE.Vector3;
  ankleR: THREE.Vector3;
  ankleL: THREE.Vector3;
  toeR: THREE.Vector3;
  toeL: THREE.Vector3;
}

function torsoRadiusAtS(s: number, bodyWidth: number): number {
  const t = Math.min(1, Math.max(0, (s - 0.08) / 1.02));
  const bellyCurve = Math.sin(t * Math.PI);
  return (DIM.rtop + (DIM.rmax - DIM.rtop) * bellyCurve) * bodyWidth;
}

/** Pushes a point strictly outside the character's 3D head ellipsoid, biasing laterally to the arm's own side so arms never slice across the face. */
function pushOutOfHeadEllipsoid(
  pt: THREE.Vector3,
  headCenter: THREE.Vector3,
  rx: number,
  ry: number,
  rz: number,
  sideDir: THREE.Vector3,
  frontDir: THREE.Vector3
): boolean {
  const dx = pt.x - headCenter.x;
  const dy = pt.y - headCenter.y;
  const dz = pt.z - headCenter.z;
  const nx = dx / rx;
  const ny = dy / ry;
  const nz = dz / rz;
  const m = Math.hypot(nx, ny, nz);
  if (m >= 1) return false;

  const d = new THREE.Vector3(dx, dy, dz);
  const sideComp = d.dot(sideDir);
  const frontComp = d.dot(frontDir);

  // If the point is inside or crossing the front face midline, sweep it cleanly outward to the arm's own lateral side
  if (m < 0.22 || (frontComp > -0.05 && sideComp < rx * 0.42)) {
    const out = sideDir
      .clone()
      .multiplyScalar(0.92)
      .addScaledVector(frontDir, 0.24)
      .add(new THREE.Vector3(0, dy >= 0 ? 0.22 : -0.12, 0))
      .normalize();
    // Scale outward onto the ellipsoid boundary
    const denom = Math.hypot(out.x / rx, out.y / ry, out.z / rz) || 1;
    pt.copy(headCenter).addScaledVector(out, 1.03 / denom);
  } else {
    const scale = 1.03 / m;
    pt.set(headCenter.x + dx * scale, headCenter.y + dy * scale, headCenter.z + dz * scale);
  }
  return true;
}

/** Pushes a point strictly outside the character's curved torso volume along the spine. */
function pushOutOfTorso(
  pt: THREE.Vector3,
  spine: (t: number) => { p: THREE.Vector3; tan: THREE.Vector3 },
  bodyWidth: number,
  margin: number,
  sideDir: THREE.Vector3,
  frontDir: THREE.Vector3
): boolean {
  let bestDistSq = Infinity;
  let bestC: THREE.Vector3 | null = null;
  let bestR = 0;

  for (let i = 0; i <= 8; i++) {
    const t = 0.08 + (i / 8) * 0.78;
    const fr = spine(t);
    const dSq = pt.distanceToSquared(fr.p);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestC = fr.p;
      bestR = torsoRadiusAtS(t * DIM.spineLen, bodyWidth) + margin;
    }
  }

  if (!bestC || bestDistSq >= bestR * bestR) return false;

  const offset = pt.clone().sub(bestC);
  offset.y *= 0.25; // push primarily horizontally away from torso cylinder
  if (offset.lengthSq() < 1e-4) {
    offset.copy(sideDir).multiplyScalar(0.85).addScaledVector(frontDir, 0.35);
  }
  offset.normalize();
  // Ensure the arm never gets pushed to the opposite side of the torso
  if (offset.dot(sideDir) < 0.15 && offset.dot(frontDir) < 0.45) {
    offset.addScaledVector(sideDir, 0.55).normalize();
  }
  pt.set(bestC.x + offset.x * bestR, pt.y, bestC.z + offset.z * bestR);
  return true;
}

function solveArmSafe(
  shoulder: THREE.Vector3,
  rawTarget: THREE.Vector3,
  basePole: THREE.Vector3,
  sideSign: 1 | -1,
  headCenter: THREE.Vector3,
  headRx: number,
  headRy: number,
  headRz: number,
  spine: (t: number) => { p: THREE.Vector3; tan: THREE.Vector3 },
  bodyWidth: number,
  right: THREE.Vector3,
  front: THREE.Vector3
): { joint: THREE.Vector3; tip: THREE.Vector3 } {
  const sideDir = right.clone().multiplyScalar(sideSign);
  const target = rawTarget.clone();
  const pole = basePole.clone();

  // First ensure target hand itself is outside the head/face and torso
  pushOutOfHeadEllipsoid(target, headCenter, headRx, headRy, headRz, sideDir, front);
  pushOutOfTorso(target, spine, bodyWidth, 0.11, sideDir, front);

  let solved = ik2(shoulder, target, DIM.upperArm, DIM.forearm, pole);

  // Iteratively clear forearm & elbow segments from slicing through the head/face or torso
  const probe = new THREE.Vector3();
  const segHeadRx = headRx - 0.025;
  const segHeadRy = headRy - 0.025;
  const segHeadRz = headRz - 0.025;

  for (let iter = 0; iter < 4; iter++) {
    let hitHead = false;
    let hitTorso = false;

    // Check elbow + 3 forearm sample points against the head ellipsoid
    for (const frac of [0, 0.3, 0.58, 0.85, 1]) {
      probe.copy(solved.joint).lerp(solved.tip, frac);
      if (pushOutOfHeadEllipsoid(probe, headCenter, segHeadRx, segHeadRy, segHeadRz, sideDir, front)) {
        hitHead = true;
        // Nudge hand target & elbow pole smoothly outward to the arm's lateral side
        target.addScaledVector(sideDir, 0.14).addScaledVector(front, 0.03);
        pole.addScaledVector(sideDir, 0.55);
        break;
      }
    }

    // Check elbow + mid-forearm against the torso volume
    if (!hitHead) {
      for (const frac of [0.35, 0.7, 1]) {
        probe.copy(solved.joint).lerp(solved.tip, frac);
        if (pushOutOfTorso(probe, spine, bodyWidth, 0.09, sideDir, front)) {
          hitTorso = true;
          target.addScaledVector(sideDir, 0.08).addScaledVector(front, 0.04);
          pole.addScaledVector(sideDir, 0.45);
          break;
        }
      }
    }

    if (!hitHead && !hitTorso) break;
    pushOutOfHeadEllipsoid(target, headCenter, headRx, headRy, headRz, sideDir, front);
    pushOutOfTorso(target, spine, bodyWidth, 0.11, sideDir, front);
    solved = ik2(shoulder, target, DIM.upperArm, DIM.forearm, pole);
  }

  return solved;
}

export function solvePose(
  pose: Pose3,
  toCam: THREE.Vector3,
  bodyWidth = 1,
  headScale: [number, number] = [1, 1]
): Joints {
  const M = DIM;
  const P0 = v(pose.hips);
  const g = pose.turn;
  const front = new THREE.Vector3(Math.sin(g), 0, Math.cos(g));
  const right = new THREE.Vector3(-Math.cos(g), 0, Math.sin(g));

  // Combine world lean (legacy) + body-local lean ([sideRightRad, forwardRad]) so bowing/kneeling/peeking works at any turn angle!
  const [ax, az] = pose.lean ?? [0, 0];
  let dir = new THREE.Vector3(Math.sin(ax), Math.cos(ax) * Math.cos(az), Math.sin(az) * Math.cos(ax)).normalize();
  if (pose.localLean) {
    const [sideRad, fwdRad] = pose.localLean;
    const clampedSide = Math.max(-0.95, Math.min(0.95, sideRad));
    const clampedFwd = Math.max(-0.85, Math.min(1.15, fwdRad));
    // Tilt spine forward around character's right axis (forwardRad > 0 leans toward front) and sideways around front axis
    dir.applyAxisAngle(right, -clampedFwd).applyAxisAngle(front, -clampedSide).normalize();
  }

  const [cx, cz] = pose.bend ?? [0, 0];
  // Express bend in character-local space when localLean is active so curved spine always bows naturally
  const bendVec = pose.localLean
    ? right.clone().multiplyScalar(cx).addScaledVector(front, cz)
    : new THREE.Vector3(cx, 0, cz);
  const P2 = P0.clone().addScaledVector(dir, M.spineLen);
  const P1 = P0.clone().addScaledVector(dir, M.spineLen / 2).add(bendVec);
  const spine = (t: number) => {
    const u = 1 - t;
    const p = P0.clone().multiplyScalar(u * u).addScaledVector(P1, 2 * u * t).addScaledVector(P2, t * t);
    const tan = P1.clone().sub(P0).multiplyScalar(2 * u).addScaledVector(P2.clone().sub(P1), 2 * t).normalize();
    return { p, tan };
  };

  const chin = spine(M.chin / M.spineLen).p;
  const c = pose.head ?? {};
  const headTurn = c.turn ?? g;
  const headFront = new THREE.Vector3(Math.sin(headTurn), 0, Math.cos(headTurn));
  const headRight = new THREE.Vector3(-Math.cos(headTurn), 0, Math.sin(headTurn));

  // Neck-pivoted 3-axis head axis: blends spine top tangent, camera tilt, body-local roll, AND vertical nod pitch!
  const headAxis = spine(1)
    .tan.clone()
    .multiplyScalar(0.8)
    .add(new THREE.Vector3(0, 0.2, 0))
    .normalize()
    .applyAxisAngle(toCam, c.tilt ?? 0);
  if (c.roll) {
    headAxis.applyAxisAngle(headFront, -c.roll).normalize();
  }
  if (c.pitch) {
    const clampedPitch = Math.max(-0.78, Math.min(0.85, c.pitch));
    // Positive pitch nods head forward/down toward headFront; negative pitch tilts chin up!
    headAxis.applyAxisAngle(headRight, -clampedPitch).normalize();
  }

  const head = chin.clone().addScaledVector(headAxis, 0.455).add(new THREE.Vector3(c.dx ?? 0, c.dy ?? 0, 0));
  const es = spine(M.shoulderS / M.spineLen);
  const eh = spine(M.hipS / M.spineLen);
  const wMul = 0.45 + 0.55 * bodyWidth;
  const shoulderR = es.p.clone().addScaledVector(right, M.shoulderX * wMul);
  const shoulderL = es.p.clone().addScaledVector(right, -M.shoulderX * wMul);
  const liftR = Math.min(0.085, Math.max(0, (pose.handR[1] - shoulderR.y) * 0.14));
  const liftL = Math.min(0.085, Math.max(0, (pose.handL[1] - shoulderL.y) * 0.14));
  if (liftR > 0) {
    shoulderR.y += liftR;
    shoulderR.addScaledVector(right, -liftR * 0.18);
  }
  if (liftL > 0) {
    shoulderL.y += liftL;
    shoulderL.addScaledVector(right, liftL * 0.18);
  }
  const hipR = eh.p.clone().addScaledVector(right, M.hipX * wMul);
  const hipL = eh.p.clone().addScaledVector(right, -M.hipX * wMul);
  const down = new THREE.Vector3(0, -0.4, 0);
  const poleER = pose.elbowPoleR ? v(pose.elbowPoleR) : front.clone().multiplyScalar(-0.7).addScaledVector(right, 0.6).add(down);
  const poleEL = pose.elbowPoleL ? v(pose.elbowPoleL) : front.clone().multiplyScalar(-0.7).addScaledVector(right, -0.6).add(down);
  const poleKR = pose.kneePoleR ? v(pose.kneePoleR) : front.clone().addScaledVector(right, 0.3);
  const poleKL = pose.kneePoleL ? v(pose.kneePoleL) : front.clone().addScaledVector(right, -0.3);

  // Character-specific head ellipsoid bounds (includes ink outline + hand radius so nothing pierces the face!)
  const [hsx, hsy] = headScale;
  const headRx = M.headR * hsx + 0.1;
  const headRy = M.headR * M.headH * hsy + 0.1;
  const headRz = M.headR * hsx + 0.11;

  const aR = solveArmSafe(
    shoulderR,
    v(pose.handR),
    poleER,
    1,
    head,
    headRx,
    headRy,
    headRz,
    spine,
    bodyWidth,
    right,
    front
  );
  const aL = solveArmSafe(
    shoulderL,
    v(pose.handL),
    poleEL,
    -1,
    head,
    headRx,
    headRy,
    headRz,
    spine,
    bodyWidth,
    right,
    front
  );
  const lR = ik2(hipR, v(pose.footR.p), M.thigh, M.shin, poleKR);
  const lL = ik2(hipL, v(pose.footL.p), M.thigh, M.shin, poleKL);
  const toe = (t: THREE.Vector3, foot: Foot) => {
    const k = foot.toe ?? 0;
    return t
      .clone()
      .add(new THREE.Vector3(Math.sin(foot.heading) * Math.cos(k), -Math.sin(k), Math.cos(foot.heading) * Math.cos(k)).multiplyScalar(M.foot));
  };
  return {
    spine,
    front,
    right,
    chin,
    head,
    headAxis,
    shoulderR,
    shoulderL,
    elbowR: aR.joint,
    elbowL: aL.joint,
    handR: aR.tip,
    handL: aL.tip,
    hipR: hipR,
    hipL: hipL,
    kneeR: lR.joint,
    kneeL: lL.joint,
    ankleR: lR.tip,
    ankleL: lL.tip,
    toeR: toe(lR.tip, pose.footR),
    toeL: toe(lL.tip, pose.footL),
  };
}

/** Point relative to the body: to the character's right, up, and forward, measured from the shirt hem. */
export function local(hips: V3, turn: number, right: number, up: number, front: number): V3 {
  return [
    hips[0] - Math.cos(turn) * right + Math.sin(turn) * front,
    hips[1] + up,
    hips[2] + Math.sin(turn) * right + Math.cos(turn) * front,
  ];
}
