/**
 * Deterministic timing & animation helpers adapted from the
 * WinkLore/ricksclips-style-shorts workflow.
 * Never uses Math.random() so every frame is reproducible and glitch-free.
 */

export const INK_HEX = '#2B1B24'; // Plum ink outline — never harsh pure black

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Deterministic hash in [0, 1). */
export const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Minimum-jerk 0..1 curve: single smooth bell of speed, zero jitter. */
export const minJerk = (t: number): number => {
  const x = clamp(t);
  return x * x * x * (10 - 15 * x + 6 * x * x);
};

/** Progress of a move running from frame f0 to f1. */
export const span = (f: number, f0: number, f1: number): number =>
  minJerk((f - f0) / Math.max(1, f1 - f0));

/**
 * Ricks-Clips signature gesture "hit":
 * anticipation dip -> crisp 2-frame snap -> overshoot -> spring settle.
 */
export function hit(
  f: number,
  f0: number,
  o: { antic?: number; act?: number; settle?: number; dip?: number; over?: number } = {},
): number {
  const antic = o.antic ?? 5;
  const act = o.act ?? 2;
  const settle = o.settle ?? 8;
  const dip = o.dip ?? 0.12;
  const over = o.over ?? 0.22;
  const t = f - f0;
  if (t <= 0) return 0;
  if (t < antic) return -dip * Math.sin((t / antic) * Math.PI * 0.5);
  if (t < antic + act) return lerp(-dip, 1 + over, (t - antic) / act);
  const s = t - antic - act;
  return 1 + over * Math.exp(-s / (settle * 0.35)) * Math.cos((s / settle) * Math.PI * 1.5);
}

/** Smooth slow rise for suspense or raising a hand. */
export const rise = (f: number, f0: number, dur: number): number => span(f, f0, f0 + dur);

/** Damped wobble after an impact or desk tap. */
export const wobble = (f: number, f0: number, freq = 0.55, decay = 7): number =>
  f < f0 ? 0 : Math.exp(-(f - f0) / decay) * Math.sin((f - f0) * freq * Math.PI);

/** Subtle, non-trembling per-character idle wave. */
export const idle = (f: number, seed: number, amp = 1): number =>
  amp * (Math.sin(f * 0.065 + seed * 3.1) * 0.6 + Math.sin(f * 0.029 + seed * 1.7) * 0.4);

/**
 * Periodic beat impulse inside a repeating cycle of `periodFrames` frames.
 * Returns a smooth Ricks-Clips pop-and-settle value in [0, ~1.2].
 */
export function periodicHit(
  f: number,
  periodFrames: number,
  phaseOffset: number,
  holdFrames = 14,
): number {
  const local = ((f + phaseOffset) % periodFrames + periodFrames) % periodFrames;
  if (local < 18) {
    return hit(local, 0, { antic: 4, act: 2, settle: 9, dip: 0.1, over: 0.2 });
  }
  if (local < 18 + holdFrames) {
    return 1;
  }
  const release = 1 - span(local, 18 + holdFrames, 18 + holdFrames + 12);
  return clamp(release, 0, 1);
}

/**
 * Headless-safe 2D canvas creator so unit/collision tests can run under Node
 * without a browser DOM.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const NOOP_CTX: any = new Proxy(function () {}, {
  get: () => NOOP_CTX,
  apply: () => NOOP_CTX,
  set: () => true,
});

export function makeCanvas(
  w: number,
  h: number,
): readonly [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (typeof document === 'undefined') {
    const fake = {
      width: w,
      height: h,
      getContext: () => NOOP_CTX,
    } as unknown as HTMLCanvasElement;
    return [fake, NOOP_CTX as CanvasRenderingContext2D] as const;
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx] as const;
}
