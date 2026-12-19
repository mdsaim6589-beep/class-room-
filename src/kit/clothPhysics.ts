// Cartoon Shorts Kit · Multi-Link Real-Life Hair & Cloth Pendulum Physics + Leg Capsule Collision
// Decoupled pure math (unit-testable via node:test): 2-tier coupled pendulum chain (mid + tip)
// producing natural S-curve wave propagation, tip whip lag, breeze flutter, and gravity settle.
import * as THREE from "three";

export interface ChainSway {
  midX: number;
  midZ: number;
  tipX: number;
  tipZ: number;
  billow: number;
  phase: number;
}

export interface ClothBodyState {
  /** Upper/mid-segment lateral & front-back sway in D units. */
  midX: number;
  midZ: number;
  midVelX: number;
  midVelZ: number;
  /** Lower/tip-segment lateral & front-back sway in D units (lags mid for real S-curve follow-through). */
  tipX: number;
  tipZ: number;
  tipVelX: number;
  tipVelZ: number;
  /** Outward hem/hair billow from spin, bounce, or wind. */
  billow: number;
  billowVel: number;
  /** Previous turn angle (rad) for angular-velocity inertia. */
  lastTurn: number;
  /** Previous hip Y height (D) for vertical bounce impulse. */
  lastHipY: number;
  /** Internal clock for multi-frequency aerodynamic flutter. */
  time: number;
}

export interface ClothStepInput {
  turn: number;
  hipY: number;
  /** Target external sway impulse (walk stride, gesture whip, recoil). */
  driveX: number;
  driveZ: number;
  /** Breeze strength 0..1 (0 = still air, 0.14 = gentle room air, 1 = brisk Akihabara breeze). */
  breeze: number;
  /** Upper segment stiffness (long hair ~ 20, coat ~ 24, skirt ~ 28). */
  stiffness?: number;
  /** Upper segment damping (lower = livelier real-life swing). */
  damping?: number;
  /** Per-character phase seed so the 4 cast members swing organically out of phase. */
  phaseSeed?: number;
}

export function createClothState(initialTurn = 0, initialHipY = 1.21): ClothBodyState {
  return {
    midX: 0,
    midZ: 0,
    midVelX: 0,
    midVelZ: 0,
    tipX: 0,
    tipZ: 0,
    tipVelX: 0,
    tipVelZ: 0,
    billow: 0,
    billowVel: 0,
    lastTurn: initialTurn,
    lastHipY: initialHipY,
    time: 0,
  };
}

export function toChainSway(st: ClothBodyState): ChainSway {
  return {
    midX: st.midX,
    midZ: st.midZ,
    tipX: st.tipX,
    tipZ: st.tipZ,
    billow: st.billow,
    phase: st.time,
  };
}

/** Shortest signed angular delta in [-pi, pi]. */
function angleDelta(next: number, prev: number): number {
  let d = next - prev;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Pure 2-tier coupled damped pendulum integrator with 3 sub-steps for rock-solid stability.
 * - Tier 1 (mid) reacts to turn inertia, hip bounce, gesture/walk drive, and primary breeze.
 * - Tier 2 (tip) is spring-coupled to Tier 1 with softer stiffness & lighter damping so hair/cloth tips
 *   whip, ripple, and trail behind with genuine S-curve follow-through just like real life.
 */
export function stepClothPhysics(state: ClothBodyState, input: ClothStepInput, dtRaw: number): ClothBodyState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  if (dt <= 1e-6) return state;

  const k1 = input.stiffness ?? 22;
  const c1 = input.damping ?? 5.4;
  // Lower tips are more supple and lightly damped for graceful real-life secondary follow-through
  const k2 = k1 * 0.78;
  const c2 = c1 * 0.65;
  const seed = input.phaseSeed ?? 0;

  const dTurn = angleDelta(input.turn, state.lastTurn);
  const angVel = Math.max(-14, Math.min(14, dTurn / dt));
  const hipVelY = Math.max(-8, Math.min(8, (input.hipY - state.lastHipY) / dt));

  const nextTime = state.time + dt;
  const breezeAmp = input.breeze * 0.34;
  // Primary slow wave + secondary faster flutter on tips
  const gustMidX =
    breezeAmp *
    (0.66 * Math.sin(nextTime * 2.25 + seed) + 0.34 * Math.sin(nextTime * 4.8 + seed * 1.7));
  const gustMidZ =
    breezeAmp *
    0.58 *
    (0.62 * Math.cos(nextTime * 1.85 + seed * 1.2) + 0.38 * Math.sin(nextTime * 4.1 + seed * 0.8));
  const gustTipExtraX =
    breezeAmp *
    0.55 *
    Math.sin(nextTime * 3.4 + seed - 0.95) +
    breezeAmp * 0.25 * Math.sin(nextTime * 6.9 + seed * 2.1);
  const gustTipExtraZ =
    breezeAmp *
    0.45 *
    Math.cos(nextTime * 2.9 + seed * 1.3 - 0.85);

  const targetMidX = Math.max(-0.56, Math.min(0.56, input.driveX * 0.8 - angVel * 0.062 + gustMidX));
  const targetMidZ = Math.max(-0.46, Math.min(0.46, input.driveZ * 0.8 - Math.abs(angVel) * 0.035 + gustMidZ));
  const targetBillow = Math.max(
    0,
    Math.min(0.38, Math.abs(angVel) * 0.042 + Math.max(0, -hipVelY) * 0.06 + input.breeze * 0.18)
  );

  let { midX, midZ, midVelX, midVelZ, tipX, tipZ, tipVelX, tipVelZ, billow, billowVel } = state;
  const sub = 3;
  const h = dt / sub;
  for (let i = 0; i < sub; i++) {
    // Tier 1 (upper/mid hair & garment)
    const aMidX = k1 * (targetMidX - midX) - c1 * midVelX;
    const aMidZ = k1 * (targetMidZ - midZ) - c1 * midVelZ;
    midVelX += aMidX * h;
    midVelZ += aMidZ * h;
    midX += midVelX * h;
    midZ += midVelZ * h;

    // Tier 2 (lower tips) trails Tier 1 + carries extra angular whip & phase-delayed wind flutter
    const targetTipX = Math.max(-0.78, Math.min(0.78, midX * 1.32 - angVel * 0.045 + gustTipExtraX));
    const targetTipZ = Math.max(-0.66, Math.min(0.66, midZ * 1.32 - Math.abs(angVel) * 0.025 + gustTipExtraZ));
    const aTipX = k2 * (targetTipX - tipX) - c2 * tipVelX;
    const aTipZ = k2 * (targetTipZ - tipZ) - c2 * tipVelZ;
    tipVelX += aTipX * h;
    tipVelZ += aTipZ * h;
    tipX += tipVelX * h;
    tipZ += tipVelZ * h;

    // Outward billow / lift
    const aBil = k1 * 1.05 * (targetBillow - billow) - c1 * 1.05 * billowVel;
    billowVel += aBil * h;
    billow += billowVel * h;
  }

  return {
    midX: Math.max(-0.62, Math.min(0.62, midX)),
    midZ: Math.max(-0.52, Math.min(0.52, midZ)),
    midVelX,
    midVelZ,
    tipX: Math.max(-0.85, Math.min(0.85, tipX)),
    tipZ: Math.max(-0.72, Math.min(0.72, tipZ)),
    tipVelX,
    tipVelZ,
    billow: Math.max(-0.04, Math.min(0.42, billow)),
    billowVel,
    lastTurn: input.turn,
    lastHipY: input.hipY,
    time: nextTime,
  };
}

/** Fixed physics sub-step interval (60 Hz) so 30fps scene renders match 60Hz live preview identically. */
export const CLOTH_FIXED_DT = 1 / 60;

/**
 * Advances cloth physics over `frameDt` using fixed 1/60s sub-steps (e.g., 2 exact sub-steps per 30fps frame).
 * Smoothly interpolates turn & hipY across sub-steps so angular and vertical inertia match 60Hz preview.
 */
export function stepClothForFrame(
  st: ClothBodyState,
  input: ClothStepInput,
  frameDt: number
): ClothBodyState {
  if (frameDt <= 1e-6) return st;
  const totalDt = Math.min(frameDt, 0.12);
  const wholeSteps = Math.floor(totalDt / CLOTH_FIXED_DT + 1e-6);
  const rem = totalDt - wholeSteps * CLOTH_FIXED_DT;
  const hasRem = rem > 1e-5;
  const dts: number[] = [];
  for (let i = 0; i < wholeSteps; i++) dts.push(CLOTH_FIXED_DT);
  if (hasRem) dts.push(rem);
  if (dts.length === 0) return st;

  const startTurn = st.lastTurn;
  const totalTurnDelta = angleDelta(input.turn, startTurn);
  const startHipY = st.lastHipY;
  const totalHipDelta = input.hipY - startHipY;

  let cur = st;
  let elapsed = 0;
  for (const h of dts) {
    elapsed += h;
    const alpha = Math.min(1, elapsed / totalDt);
    cur = stepClothPhysics(
      cur,
      {
        ...input,
        turn: startTurn + totalTurnDelta * alpha,
        hipY: startHipY + totalHipDelta * alpha,
      },
      h
    );
  }
  return cur;
}

/**
 * Pre-rolls cloth & hair physics for `seconds` at fixed 1/60s sub-steps so exported scene renders
 * start naturally settled into ambient breeze and posture at frame 0.
 */
export function preRollCloth(
  input: ClothStepInput,
  seconds = 1.5,
  initialState?: ClothBodyState
): ClothBodyState {
  let cur = initialState ?? createClothState(input.turn, input.hipY);
  const steps = Math.max(0, Math.round(Math.max(0, seconds) / CLOTH_FIXED_DT));
  for (let i = 0; i < steps; i++) {
    cur = stepClothPhysics(cur, input, CLOTH_FIXED_DT);
  }
  return cur;
}

/** Evaluates smooth 2-tier S-curve displacement at normalized length parameter t in [0..1]. */
export function sampleChainSway(sway: ChainSway | undefined, t: number): { x: number; z: number; billow: number } {
  if (!sway || t <= 0) return { x: 0, z: 0, billow: 0 };
  // Smooth quadratic Bezier from (0) -> mid -> tip so the root stays anchored and tips whip naturally
  const u = 1 - t;
  const wMid = 2 * u * t;
  const wTip = t * t;
  return {
    x: wMid * sway.midX + wTip * sway.tipX,
    z: wMid * sway.midZ + wTip * sway.tipZ,
    billow: wTip * sway.billow,
  };
}

export interface CapsuleSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
}
export type LegCapsule = CapsuleSegment;

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _diff = new THREE.Vector3();

/**
 * Resolves cloth vertex against limb capsules (thighs, shins, arms) in-place.
 * Pushes any vertex smoothly outside each limb capsule so coats, skirts, and hair never clip legs or hands.
 */
export function resolveClothVertexCollisions(
  point: THREE.Vector3,
  centerAxis: THREE.Vector3,
  capsules: CapsuleSegment[]
): THREE.Vector3 {
  for (const cap of capsules) {
    _ab.subVectors(cap.b, cap.a);
    const lenSq = _ab.lengthSq();
    let t = 0;
    if (lenSq > 1e-8) {
      _ap.subVectors(point, cap.a);
      t = Math.max(0, Math.min(1, _ap.dot(_ab) / lenSq));
    }
    _closest.copy(cap.a).addScaledVector(_ab, t);
    _diff.subVectors(point, _closest);
    const dist = _diff.length();
    if (dist < cap.radius) {
      if (dist > 1e-5) {
        _diff.divideScalar(dist);
      } else {
        _diff.subVectors(point, centerAxis).setY(0);
        if (_diff.lengthSq() < 1e-6) _diff.set(0, 0, 1);
        _diff.normalize();
      }
      point.copy(_closest).addScaledVector(_diff, cap.radius);
    }
  }
  return point;
}
