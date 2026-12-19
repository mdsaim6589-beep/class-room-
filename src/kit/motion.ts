// Cartoon Shorts Kit · Motion & Walk Cycles (pure functions of frame/phase)
import type { Face, Foot, V3 } from "./skeleton";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const ramp = (f: number, a: number, b: number) => smooth((f - a) / (b - a));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Step duration measured on target style: 10.6 f at 30 fps (character_sheet.md §11). */
export const STEP_F = 10.6;
export const ANKLE_Y = 0.034;

/** Looping walk-in-place cycle on a turntable/stage (2-step cycle = 21.2 f) with bent knees and 0.16 D head bob. */
export function walkCycle(at: [number, number], turn: number, f: number, height = 1.21, stride = 0.52, width = 0.17) {
  const period = STEP_F * 2;
  const phase = (((f % period) + period) % period) / period; // 0..1
  const u: [number, number] = [Math.sin(turn), Math.cos(turn)];
  const r: [number, number] = [-Math.cos(turn), Math.sin(turn)];

  const footAt = (side: 1 | -1, p: number): Foot => {
    // 0..0.5 = stance (planted on floor sliding backward relative to hips), 0.5..1 = swing (lifted forward with bent knee)
    const ph = ((p % 1) + 1) % 1;
    let s: number;
    let y: number;
    let toe: number;
    if (ph < 0.5) {
      const t = ph / 0.5;
      s = mix(stride * 0.5, -stride * 0.5, t);
      y = ANKLE_Y;
      toe = 0;
    } else {
      const q = (ph - 0.5) / 0.5;
      const e = smooth(q);
      s = mix(-stride * 0.5, stride * 0.5, e);
      y = ANKLE_Y + 0.34 * Math.sin(Math.PI * Math.pow(q, 0.85));
      toe = 0.9 * Math.sin(Math.PI * q) * (1 - q) - 0.35 * Math.sin(Math.PI * clamp((q - 0.62) / 0.38));
    }
    return {
      p: [at[0] + u[0] * s + r[0] * side * width, y, at[1] + u[1] * s + r[1] * side * width],
      heading: turn,
      toe,
    };
  };

  const bob = 0.14 * Math.pow(Math.cos(phase * Math.PI * 2), 2);
  const forwardR = Math.cos(phase * Math.PI * 2);
  // Lateral hip weight shift over the planted stance foot (right stance 0..0.5 -> +r, left stance 0.5..1 -> -r)
  const hipShift = Math.sin(phase * Math.PI * 2) * width * 0.34;
  // Subtle counter-phase torso twist opposing leg stride (left shoulder forward when right foot leads)
  const torsoTwist = -0.095 * forwardR;
  return {
    hips: [at[0] + r[0] * hipShift, height - bob, at[1] + r[1] * hipShift] as V3,
    footR: footAt(1, phase),
    footL: footAt(-1, phase + 0.5),
    forwardR,
    hipShift,
    torsoTwist,
    phase,
  };
}

export interface ParabolicBounceOpts {
  /** Initial height above floor (>= 0). Default 1.0 */
  y0?: number;
  /** Initial vertical velocity (+up). Default 0 */
  vy0?: number;
  /** Downward gravity acceleration (> 0). Default 9.81 */
  gravity?: number;
  /** Coefficient of restitution in [0, 1). Default 0.52 */
  restitution?: number;
  /** Rebound velocity threshold below which motion settles on floor. Default 0.08 */
  minBounceVel?: number;
  /** Maximum analytical bounce iterations. Default 12 */
  maxBounces?: number;
}

export interface ParabolicBounceResult {
  y: number;
  vy: number;
  bounceCount: number;
  grounded: boolean;
}

/**
 * Pure deterministic parabolic gravity trajectory with damped floor bounces (y >= 0).
 * Solved analytically per arc so any timestamp `t >= 0` evaluates with zero drift.
 */
export function parabolicBounce(t: number, opts: ParabolicBounceOpts = {}): ParabolicBounceResult {
  const y0 = Math.max(0, opts.y0 ?? 1.0);
  const vy0 = opts.vy0 ?? 0;
  const g = Math.max(1e-4, opts.gravity ?? 9.81);
  const e = clamp(opts.restitution ?? 0.52, 0, 0.98);
  const minVel = Math.max(1e-4, opts.minBounceVel ?? 0.08);
  const maxBounces = Math.max(0, Math.floor(opts.maxBounces ?? 12));

  if (t <= 0) {
    return { y: y0, vy: vy0, bounceCount: 0, grounded: y0 <= 0 && vy0 <= 0 };
  }
  if (y0 === 0 && vy0 <= 0) {
    return { y: 0, vy: 0, bounceCount: 0, grounded: true };
  }

  // First flight segment from (y0, vy0) until floor contact
  const disc = Math.max(0, vy0 * vy0 + 2 * g * y0);
  const vImpact0 = Math.sqrt(disc);
  const tFirstHit = (vy0 + vImpact0) / g;

  if (t < tFirstHit) {
    const y = Math.max(0, y0 + vy0 * t - 0.5 * g * t * t);
    return { y, vy: vy0 - g * t, bounceCount: 0, grounded: false };
  }

  let elapsed = tFirstHit;
  let vRebound = vImpact0 * e;
  let bounces = 1;

  while (bounces <= maxBounces && vRebound >= minVel) {
    const arcDuration = (2 * vRebound) / g;
    if (t < elapsed + arcDuration) {
      const localT = t - elapsed;
      const y = Math.max(0, vRebound * localT - 0.5 * g * localT * localT);
      return { y, vy: vRebound - g * localT, bounceCount: bounces, grounded: false };
    }
    elapsed += arcDuration;
    vRebound *= e;
    bounces += 1;
  }

  return { y: 0, vy: 0, bounceCount: bounces, grounded: true };
}

export interface AnticipationDipOpts {
  /** Maximum downward crouch depth (> 0). Default 0.16 */
  depth?: number;
  /** Normalized time in (0.1, 0.9) where crouch reaches lowest point. Default 0.62 */
  peakAt?: number;
}

/**
 * Pure deterministic pre-action anticipation dip curve (returns <= 0 on t in [0, 1], 0 at ends).
 * Eases smoothly into the crouch and springs sharply back toward launch.
 */
export function anticipationDip(t: number, opts: AnticipationDipOpts = {}): number {
  const depth = Math.max(0, opts.depth ?? 0.16);
  const peakAt = clamp(opts.peakAt ?? 0.62, 0.1, 0.9);
  if (t <= 0 || t >= 1 || depth === 0) return 0;

  if (t <= peakAt) {
    const u = smooth(t / peakAt);
    return -depth * u;
  }
  const u = (t - peakAt) / (1 - peakAt);
  // Crisp upward spring release out of the crouch
  const release = 1 - Math.pow(u, 1.65) * (3 - 2 * u);
  return -depth * clamp(release, 0, 1);
}

export interface LandingSquashOpts {
  /** Peak vertical compression fraction in [0, 0.55]. Default 0.22 */
  impact?: number;
  /** Normalized time in (0.05, 0.6) where maximum squash occurs. Default 0.22 */
  peakAt?: number;
  /** Subtle elastic rebound overshoot above 1.0 on recovery. Default 0.04 */
  overshoot?: number;
}

/**
 * Pure deterministic volume-preserving landing squash scale [sx, sy, sz] where sx * sy * sz === 1.
 * Compresses vertically on landing impact and rebounds smoothly to [1, 1, 1].
 */
export function landingSquash(t: number, opts: LandingSquashOpts = {}): V3 {
  const impact = clamp(opts.impact ?? 0.22, 0, 0.55);
  const peakAt = clamp(opts.peakAt ?? 0.22, 0.05, 0.6);
  const overshoot = clamp(opts.overshoot ?? 0.04, 0, 0.2);

  if (t <= 0 || t >= 1 || impact === 0) {
    return [1, 1, 1];
  }

  let sy: number;
  if (t < peakAt) {
    const u = smooth(t / peakAt);
    sy = 1 - impact * u;
  } else {
    const u = (t - peakAt) / (1 - peakAt);
    const decay = Math.pow(1 - u, 2.1);
    const wave = Math.cos(u * Math.PI * 1.5);
    const rebound = u < 0.667 ? -impact * decay * wave : overshoot * Math.sin((u - 0.667) / 0.333 * Math.PI) * (1 - u);
    sy = clamp(1 + rebound, 0.45, 1.25);
  }

  const radial = 1 / Math.sqrt(sy);
  return [radial, sy, radial];
}

/** 4-frame blink starting at each frame in `when`. */
export function blinkAt(f: number, when: number[]): number {
  for (const c of when) {
    const d = f - c;
    if (d >= 0 && d < 4) return [0.65, 1, 1, 0.5][Math.floor(d)];
  }
  return 0;
}

/** Phased face change over ~10 f: eyes swap inside a blink, mouth follows. */
export function faceChange(a: Face, b: Face, q: number): Face {
  if (q <= 0) return a;
  if (q >= 1) return b;
  const blink = q < 0.25 ? 0 : q < 0.42 ? (q - 0.25) / 0.17 : q < 0.6 ? 1 - (q - 0.42) / 0.18 : 0;
  const eyes = q < 0.42 ? a : b;
  const mouth = q < 0.68 ? a : b;
  return {
    ...eyes,
    blink: Math.max(blink, eyes.blink ?? 0),
    mouth: mouth.mouth,
    mouthTilt: mouth.mouthTilt,
    mouthX: mouth.mouthX,
    mouthScale: q < 0.68 ? 1 - 0.4 * ramp(q, 0.5, 0.68) : 0.55 + 0.45 * ramp(q, 0.68, 0.9),
    mouthOpen: q < 0.68 ? mouth.mouthOpen : mix(0.35, mouth.mouthOpen ?? 1, ramp(q, 0.68, 0.95)),
  };
}
