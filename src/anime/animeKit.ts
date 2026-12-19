/**
 * Faithful TypeScript Canvas 2D port of the user's `kit_0e5baef8.py` cel-shaded anime rig,
 * Irotore colored line art, 3-tier line weights, sunlit graphic rim stripes, classroom props,
 * and anime comedy shorthand overlays.
 */

export const STAGE_W = 1080;
export const STAGE_H = 1920;
export const STAGE_FPS = 30;

export const INK = 'rgb(24, 22, 27)';
export const INK_HEX = '#18161B';
export const LW = 6.0;

export const PALETTE = {
  GOLD: '#F2C14E',
  RED: '#D62828',
  LIME: '#B8F04A',
  CREAM: '#FFF6DC',
  CYAN: '#55D6FF',
  PURPLE: '#8A4FFF',
  EMERALD: '#2FE082',
  YELLOW: '#FFE45E',
  SUN_RIM: '#FFF3D1',
} as const;

export const BODY_TOP = -336;
export const BODY_BOT = -136;
export const WAIST_Y = -188;
export const HEAD_R = 85;
export const HEAD_CY = -427;
export const SHOULDER_Y = BODY_TOP + 34;

export type BodyBuild = 'broad_heavy' | 'sleek_v' | 'tailored_regular' | 'slim_youth' | 'slim_female';
export type JawStyle = 'natural_soft' | 'sharp_v' | 'strong_square' | 'smooth_oval';
export type BackHairStyle = 'none' | 'long' | 'twintails' | 'nape_tufts' | 'ponytail' | 'bun' | 'bob';
export type FrontHairStyle =
  | 'parted_neat'
  | 'short_layered'
  | 'bob_bangs'
  | 'curly_tuft'
  | 'ponytail_front'
  | 'wavy_sweep'
  | 'spiky_up'
  | 'bun_front'
  | 'long_side'
  | 'buzz_crop'
  | 'joj_gentleman'
  | 'thiory_angry';
export type EyeMode =
  | 'dot'
  | 'half'
  | 'glare'
  | 'squint'
  | 'wide'
  | 'shock'
  | 'intense_awe'
  | 'deadpan'
  | 'sparkle'
  | 'closed'
  | 'stressed_shut';
export type MouthRest = 'smile' | 'smirk' | 'flat' | 'frown' | 'scowl' | 'grit';
export type MouthMood = 'smug' | 'angry' | 'scolding' | 'deadpan' | 'excited' | 'gentle';
export type OutfitStyle = 'blazer' | 'tweed_suit' | 'waistcoat' | 'cardigan' | 'kamiz' | 'bd_shirt';
export type ArmPose =
  | 'down'
  | 'pocket'
  | 'hip'
  | 'present'
  | 'gesture'
  | 'point_up'
  | 'point_fwd'
  | 'point_short'
  | 'point_down'
  | 'desk_rest'
  | 'desk_slam'
  | 'hold_ruler'
  | 'hold_coffee'
  | 'hold_briefcase'
  | 'chin'
  | 'glasses'
  | 'whisper'
  | 'cross_x'
  | 'write_notes'
  | 'hide_laugh'
  | 'fist_excited'
  | 'fold_calm';
export type HandProp = 'none' | 'ruler' | 'coffee' | 'briefcase' | 'chalk' | 'pen' | 'notebook';

export interface AnimeCharSpec {
  id: string;
  name: string;
  roleLabel: string;
  gender?: 'female' | 'male';
  jawStyle: JawStyle;
  jawFirm?: boolean;
  jawDelicate?: boolean;
  bodyBuild: BodyBuild;
  skin: string;
  skinD: string;
  suit: string;
  suitD: string;
  shirt: string;
  tie: string;
  vest?: string;
  ornaCol?: string;
  outfit: OutfitStyle;
  hairFront: FrontHairStyle;
  hairBack: BackHairStyle;
  hairCol: string;
  hairD: string;
  hairHi: string;
  eyeCol: string;
  legCol: string;
  shoeCol: string;
  glasses?: 'none' | 'tortoise' | 'rect';
  freckles?: boolean;
  accessory?: 'none' | 'ribbon' | 'scarf' | 'pencil';
  chalkDust?: boolean;
}

export interface DrawCharOptions {
  face?: number;
  yaw?: number;
  pitch?: number;
  eyes?: EyeMode;
  mouth?: MouthRest;
  mouthMood?: MouthMood;
  mouthShape?: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'X' | null;
  brow?: number;
  browTilt?: number;
  arms?: [ArmPose, ArmPose];
  props?: [HandProp, HandProp];
  tilt?: number;
  bodyTilt?: number;
  bob?: number;
  squash?: number;
  sweat?: number; // <0 hidden, >=0 animation progress
  dread?: number; // 0..1 gloom shadow band
  vein?: number; // >0 pulsing anger vein
  veinSide?: number;
  light?: -1 | 1;
  rim?: string | null;
  pupil?: number;
  pupilY?: number;
  sparkle?: number;
  wind?: number;
  seated?: boolean;
  hideLegs?: boolean;
  walkPhase?: number | null;
  sideProfile?: boolean;
  backView?: boolean;
}

// ---------------------------------------------------------------------------
// Math & Easing Helpers
// ---------------------------------------------------------------------------
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

export function ease(u: number): number {
  const c = clamp(u, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

export function easeOutCubic(u: number): number {
  const c = clamp(u, 0, 1);
  return 1 - (1 - c) ** 3;
}

export function pop(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < 0.6) return 1.15 * easeOutCubic(u / 0.6);
  return 1.15 - 0.15 * ease((u - 0.6) / 0.4);
}

export function dampedSpring(dt: number, decay = 8.0, freq = 45.0): number {
  if (dt <= 0) return 0;
  return Math.exp(-decay * dt) * Math.sin(freq * dt);
}

export function K(t: number, t0: number, d: number): number {
  if (d <= 0) return t >= t0 ? 1 : 0;
  return clamp((t - t0) / d, 0, 1);
}

export function charBlink(t: number, cid: string): boolean {
  let h = 0;
  for (let i = 0; i < cid.length; i++) h += (i + 1) * cid.charCodeAt(i);
  const period = 3.0 + ((h % 13) / 12) * 1.2;
  const phase = (h * 0.41) % period;
  return ((t + phase) % period) < 2 / STAGE_FPS;
}

// ---------------------------------------------------------------------------
// Color Helpers & Irotore Colored Line Art (`autoInk`)
// ---------------------------------------------------------------------------
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0;
  let g = 0;
  let b = 0;
  switch (i % 6) {
    case 0:
      r = v;
      g = t;
      b = p;
      break;
    case 1:
      r = q;
      g = v;
      b = p;
      break;
    case 2:
      r = p;
      g = v;
      b = t;
      break;
    case 3:
      r = p;
      g = q;
      b = v;
      break;
    case 4:
      r = t;
      g = p;
      b = v;
      break;
    default:
      r = v;
      g = p;
      b = q;
      break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function rgba(hexOrRgb: string, alpha = 1): string {
  const [r, g, b] = hexToRgb(hexOrRgb);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

export function shadeHex(hex: string, factor = 0.78): string {
  const [r, g, b] = hexToRgb(hex);
  const rr = Math.round(clamp(r * factor, 0, 255));
  const gg = Math.round(clamp(g * factor, 0, 255));
  const bb = Math.round(clamp(b * factor, 0, 255));
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
}

export function lightenHex(hex: string, amt = 0.28): string {
  const [r, g, b] = hexToRgb(hex);
  const rr = Math.round(clamp(r + (255 - r) * amt, 0, 255));
  const gg = Math.round(clamp(g + (255 - g) * amt, 0, 255));
  const bb = Math.round(clamp(b + (255 - b) * amt, 0, 255));
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
}

const _AUTO_INK_CACHE = new Map<string, string>();

/**
 * Exact Irotore colored line-art conversion from `kit_0e5baef8.py`.
 * Dark tones -> deep navy (20,24,40); desaturated -> cool slate; chromatic -> shifted/saturated/darkened ink.
 */
export function autoInk(fillHex: string, alpha = 1): string {
  const key = fillHex.toUpperCase();
  let base = _AUTO_INK_CACHE.get(key);
  if (!base) {
    const [r, g, b] = hexToRgb(fillHex);
    const [h, s, v] = rgbToHsv(r, g, b);
    let out: [number, number, number];
    if (v < 0.24) {
      out = [20, 24, 40];
    } else if (s < 0.175) {
      if (v >= 0.7) {
        out = [34, 40, 56];
      } else {
        const nv = clamp(v * 0.4, 0.17, 0.25);
        out = hsvToRgb(0.625, 0.52, nv);
      }
    } else {
      let hInk = h;
      if (h >= 0.03 && h <= 0.17) hInk = Math.max(0.032, h - 0.03);
      else if (h > 0.17 && h < 0.5) hInk = Math.min(0.54, h + 0.025);
      else if (h >= 0.5 && h <= 0.72) hInk = Math.min(0.7, h + 0.02);
      const sInk = clamp(s * 1.35 + 0.18, 0.45, 0.76);
      const vInk = clamp(v * 0.34, 0.18, 0.33);
      out = hsvToRgb(hInk, sInk, vInk);
    }
    base = `${out[0]}, ${out[1]}, ${out[2]}`;
    _AUTO_INK_CACHE.set(key, base);
  }
  return alpha >= 0.999 ? `rgb(${base})` : `rgba(${base}, ${clamp(alpha, 0, 1)})`;
}

/** 3-tier line-weight hierarchy calibrated to 1080p units, pre-divided by character scale. */
export function lineWeights(scale: number): [number, number, number] {
  const invS = 1 / clamp(scale, 0.54, 2.3);
  return [
    clamp(3.8 * invS, 1.65, 6.8),
    clamp(2.1 * invS, 0.92, 3.8),
    clamp(1.25 * invS, 0.56, 2.2),
  ];
}

export function rimStripeWidth(scale: number, maxLocal = 8.5): number {
  return clamp(6.0 / clamp(scale, 0.55, 2.25), 2.7, maxLocal);
}

const DAYLIGHT_ALIASES = new Set(['#FFF4D6', '#FFF3D1', '#FFF5D6', '#FFF6DC']);

export function resolveRimColor(fillHex: string, rim: string | null | undefined, aDay = 0.83, aAura = 0.92): string {
  if (rim && !DAYLIGHT_ALIASES.has(rim.toUpperCase())) {
    return rgba(rim, aAura);
  }
  const [sr, sg, sb] = hexToRgb(PALETTE.SUN_RIM);
  const [fr, fg, fb] = hexToRgb(fillHex);
  const lum = (0.2126 * fr + 0.7152 * fg + 0.0722 * fb) / 255;
  if (lum > 0.78) return `rgba(255, 252, 238, ${Math.min(aDay + 0.07, 0.94)})`;
  const mix = lum < 0.35 ? 0.8 : 0.72;
  const rr = Math.round(sr * mix + Math.min(fr + 48, 255) * (1 - mix));
  const gg = Math.round(sg * mix + Math.min(fg + 42, 255) * (1 - mix));
  const bb = Math.round(sb * mix + Math.min(fb + 24, 255) * (1 - mix));
  return `rgba(${rr}, ${gg}, ${bb}, ${aDay})`;
}

// ---------------------------------------------------------------------------
// Body Builds & Rig Metrics
// ---------------------------------------------------------------------------
const BODY_BUILDS: Record<
  BodyBuild,
  { shoulderW: number; waistW: number; hemW: number; armW: number; legW: number; neckW: number }
> = {
  broad_heavy: { shoulderW: 98, waistW: 60, hemW: 66, armW: 23.5, legW: 26.5, neckW: 22.5 },
  sleek_v: { shoulderW: 90, waistW: 54, hemW: 61, armW: 20.5, legW: 24, neckW: 19.5 },
  tailored_regular: { shoulderW: 87, waistW: 57, hemW: 65, armW: 20, legW: 23.5, neckW: 19 },
  slim_youth: { shoulderW: 78, waistW: 50, hemW: 60, armW: 18, legW: 21, neckW: 17 },
  slim_female: { shoulderW: 67, waistW: 40, hemW: 74, armW: 15.2, legW: 19.5, neckW: 14.5 },
};

function headRx(spec: AnimeCharSpec): number {
  if (spec.jawStyle === 'strong_square') return 75;
  if (spec.jawStyle === 'sharp_v') return 71.5;
  return 73.5;
}

function buildMetrics(spec: AnimeCharSpec, yawV: number, sideProfile: boolean) {
  const b = BODY_BUILDS[spec.bodyBuild];
  if (sideProfile) {
    return { shoulderW: 52, waistW: 42, hemW: 48, armW: b.armW, legW: b.legW, neckW: b.neckW * 0.92 };
  }
  const squeeze = 1 - 0.16 * Math.abs(yawV);
  return {
    shoulderW: b.shoulderW * squeeze,
    waistW: b.waistW * (1 - 0.12 * Math.abs(yawV)),
    hemW: b.hemW * (1 - 0.12 * Math.abs(yawV)),
    armW: b.armW,
    legW: b.legW,
    neckW: b.neckW,
  };
}

// Locked wrist/elbow coordinates matching `kit_0e5baef8.py`
const ARM_POSES: Record<ArmPose, { e: [number, number]; h: [number, number]; show: boolean; front: boolean; point: boolean }> = {
  down: { e: [-94, -234], h: [-96, -162], show: true, front: false, point: false },
  pocket: { e: [-102, -232], h: [-68, -174], show: false, front: false, point: false },
  hip: { e: [-134, -236], h: [-82, -188], show: true, front: false, point: false },
  present: { e: [-132, -296], h: [-204, -334], show: true, front: true, point: false },
  gesture: { e: [-136, -264], h: [-162, -348], show: true, front: false, point: false },
  point_up: { e: [-126, -302], h: [-134, -448], show: true, front: false, point: true },
  point_fwd: { e: [-128, -274], h: [-208, -302], show: true, front: true, point: true },
  point_short: { e: [-118, -264], h: [-166, -286], show: true, front: true, point: true },
  point_down: { e: [-128, -252], h: [-176, -158], show: true, front: true, point: true },
  desk_rest: { e: [-108, -238], h: [-74, -196], show: true, front: true, point: false },
  desk_slam: { e: [-128, -246], h: [-88, -194], show: true, front: true, point: false },
  hold_ruler: { e: [-134, -286], h: [-156, -386], show: true, front: true, point: false },
  hold_coffee: { e: [-114, -248], h: [-132, -290], show: true, front: true, point: false },
  hold_briefcase: { e: [-98, -230], h: [-102, -156], show: true, front: false, point: false },
  chin: { e: [-124, -274], h: [-38, -334], show: true, front: true, point: false },
  glasses: { e: [-126, -332], h: [-22, -422], show: true, front: true, point: false },
  whisper: { e: [-114, -296], h: [-42, -372], show: true, front: true, point: false },
  cross_x: { e: [-106, -284], h: [52, -346], show: true, front: true, point: false },
  write_notes: { e: [-104, -242], h: [-36, -196], show: true, front: true, point: false },
  hide_laugh: { e: [-118, -292], h: [-20, -382], show: true, front: true, point: false },
  fist_excited: { e: [-122, -264], h: [-52, -312], show: true, front: true, point: false },
  fold_calm: { e: [-104, -244], h: [14, -248], show: true, front: true, point: false },
};

// ---------------------------------------------------------------------------
// Path Helpers
// ---------------------------------------------------------------------------
function makePoly(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, close = true) {
  ctx.beginPath();
  if (!pts.length) return;
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r = 0) {
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (rad > 0) ctx.roundRect(x, y, w, h, rad);
  else ctx.rect(x, y, w, h);
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fill: string | CanvasGradient | null,
  lw = 0,
  r = 0,
  strokeCol = INK,
) {
  roundRectPath(ctx, x0, y0, x1, y1, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw > 0) {
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  lw: number,
  color = INK,
) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string | null,
  lw = 0,
  strokeCol = INK,
) {
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(r, 0.01), 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw > 0) {
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function drawOval(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fill: string | null,
  lw = 0,
  strokeCol = INK,
) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = Math.abs(x1 - x0) / 2;
  const ry = Math.abs(y1 - y0) / 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw > 0) {
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  opts: {
    font?: string;
    align?: CanvasTextAlign;
    stroke?: number;
    strokeCol?: string;
    skew?: number;
    alpha?: number;
    rot?: number;
  } = {},
) {
  const {
    font = '"Kalam", cursive',
    align = 'left',
    stroke = 0,
    strokeCol = INK_HEX,
    skew = -0.1,
    alpha = 1,
    rot = 0,
  } = opts;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  ctx.translate(x, y);
  if (rot) ctx.rotate((rot * Math.PI) / 180);
  if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.font = `700 ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (stroke > 0) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = stroke;
    ctx.strokeStyle = strokeCol;
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Head, Torso & Hair Silhouette Builders (Exact `kit_0e5baef8.py` Curves)
// ---------------------------------------------------------------------------
function traceHeadPath(ctx: CanvasRenderingContext2D, R: number, spec: AnimeCharSpec, yawV: number) {
  const rx = headRx(spec);
  const chinX = clamp(yawV * 12, -12, 12);
  ctx.beginPath();
  if (spec.jawStyle === 'smooth_oval') {
    ctx.moveTo(0, -R - 2);
    ctx.bezierCurveTo(rx * 0.74, -R - 2, rx * 1.02, -R * 0.54, rx * 0.96, 4);
    ctx.bezierCurveTo(rx * 0.9, R * 0.58, rx * 0.52 + chinX * 0.45, R * 0.96, chinX * 0.55, R * 0.96);
    ctx.bezierCurveTo(-rx * 0.52 + chinX * 0.45, R * 0.96, -rx * 0.9, R * 0.58, -rx * 0.96, 4);
    ctx.bezierCurveTo(-rx * 1.02, -R * 0.54, -rx * 0.74, -R - 2, 0, -R - 2);
    ctx.closePath();
    return;
  }
  if (spec.jawStyle === 'strong_square') {
    ctx.moveTo(0, -R);
    ctx.bezierCurveTo(rx * 0.76, -R, rx * 1.02, -R * 0.5, rx * 0.98, 6);
    ctx.lineTo(rx * 0.94, 30);
    ctx.lineTo(rx * 0.74 + chinX * 0.25, 58);
    ctx.lineTo(chinX + 17.5, R * 0.99);
    ctx.lineTo(chinX - 17.5, R * 0.99);
    ctx.lineTo(-rx * 0.74 + chinX * 0.25, 58);
    ctx.lineTo(-rx * 0.94, 30);
    ctx.lineTo(-rx * 0.98, 6);
    ctx.bezierCurveTo(-rx * 1.02, -R * 0.5, -rx * 0.76, -R, 0, -R);
    ctx.closePath();
    return;
  }
  if (spec.jawStyle === 'sharp_v') {
    ctx.moveTo(0, -R);
    ctx.bezierCurveTo(rx * 0.75, -R, rx * 1.01, -R * 0.5, rx * 0.97, 6);
    ctx.bezierCurveTo(rx * 0.94, 28, rx * 0.8 + chinX * 0.2, 48, rx * 0.64 + chinX * 0.38, 60);
    ctx.lineTo(chinX + 8.5, R * 0.99);
    ctx.quadraticCurveTo(chinX, R * 1.02, chinX - 8.5, R * 0.99);
    ctx.lineTo(-rx * 0.64 + chinX * 0.38, 60);
    ctx.bezierCurveTo(-rx * 0.8 + chinX * 0.2, 48, -rx * 0.94, 28, -rx * 0.97, 6);
    ctx.bezierCurveTo(-rx * 1.01, -R * 0.5, -rx * 0.75, -R, 0, -R);
    ctx.closePath();
    return;
  }
  const chinHalf = spec.jawFirm ? 13.5 : spec.jawDelicate ? 9.0 : 11.5;
  const cheekY = spec.jawFirm ? 56 : 62;
  ctx.moveTo(0, -R);
  ctx.bezierCurveTo(rx * 0.75, -R, rx * 1.01, -R * 0.5, rx * 0.97, 8);
  ctx.bezierCurveTo(rx * 0.95, 32, rx * 0.84 + chinX * 0.2, cheekY - 8, rx * 0.68 + chinX * 0.35, cheekY);
  ctx.quadraticCurveTo(rx * 0.38 + chinX * 0.58, R * 0.95, chinX + chinHalf * 0.55, R * 0.97);
  ctx.quadraticCurveTo(chinX, R * 0.99, chinX - chinHalf * 0.55, R * 0.97);
  ctx.quadraticCurveTo(-rx * 0.38 + chinX * 0.58, R * 0.95, -rx * 0.68 + chinX * 0.35, cheekY);
  ctx.bezierCurveTo(-rx * 0.84 + chinX * 0.2, cheekY - 8, -rx * 0.95, 32, -rx * 0.97, 8);
  ctx.bezierCurveTo(-rx * 1.01, -R * 0.5, -rx * 0.75, -R, 0, -R);
  ctx.closePath();
}

function traceTorsoPath(
  ctx: CanvasRenderingContext2D,
  m: { shoulderW: number; waistW: number; hemW: number; neckW: number },
  backView: boolean,
  isFemale = false,
) {
  const sw = m.shoulderW;
  const ww = m.waistW;
  const hw = m.hemW;
  const nw = m.neckW;
  const shY = BODY_TOP + 22;
  const hemY = isFemale ? BODY_BOT + 18 : BODY_BOT - 6;

  ctx.beginPath();
  if (isFemale) {
    // Graceful feminine torso: softer narrower shoulders, defined tapered waist, flared kamiz/skirt hem
    ctx.moveTo(-nw * 1.12, BODY_TOP + 2);
    ctx.lineTo(nw * 1.12, BODY_TOP + 2);
    ctx.quadraticCurveTo(sw * 0.72, BODY_TOP + 10, sw, shY + 14);
    ctx.bezierCurveTo(sw * 0.96, BODY_TOP + 68, ww * 1.08, WAIST_Y - 26, ww, WAIST_Y);
    ctx.bezierCurveTo(ww * 1.06, WAIST_Y + 26, hw * 0.96, hemY - 20, hw, hemY);
    ctx.quadraticCurveTo(0, hemY + 12, -hw, hemY);
    ctx.bezierCurveTo(-hw * 0.96, hemY - 20, -ww * 1.06, WAIST_Y + 26, -ww, WAIST_Y);
    ctx.bezierCurveTo(-ww * 1.08, WAIST_Y - 26, -sw * 0.96, BODY_TOP + 68, -sw, shY + 14);
    ctx.quadraticCurveTo(-sw * 0.72, BODY_TOP + 10, -nw * 1.12, BODY_TOP + 2);
    ctx.closePath();
    return;
  }

  ctx.moveTo(-nw * 1.15, BODY_TOP);
  ctx.lineTo(nw * 1.15, BODY_TOP);
  ctx.lineTo(sw * 0.94, shY - 4);
  ctx.quadraticCurveTo(sw + 2, shY + 2, sw, shY + 18);
  ctx.lineTo(ww, WAIST_Y);
  ctx.lineTo(hw, hemY);
  if (!backView) {
    ctx.lineTo(14, hemY + 2);
    ctx.lineTo(0, WAIST_Y + 24);
    ctx.lineTo(-14, hemY + 2);
  }
  ctx.lineTo(-hw, hemY);
  ctx.lineTo(-ww, WAIST_Y);
  ctx.lineTo(-sw, shY + 18);
  ctx.quadraticCurveTo(-sw - 2, shY + 2, -sw * 0.94, shY - 4);
  ctx.closePath();
}

function traceFrontHairPath(
  ctx: CanvasRenderingContext2D,
  spec: AnimeCharSpec,
  R: number,
  face: number,
  wind: number,
) {
  const rx = headRx(spec);
  const fs = face * 12;
  const wOff = wind * 20;
  const style = spec.hairFront;

  ctx.beginPath();
  if (style === 'joj_gentleman') {
    // Sleek silver-streaked gentleman crown with neat parted forehead sweep
    ctx.moveTo(-rx - 2, -10);
    ctx.ellipse(0, -4, rx + 4, R + 6, 0, Math.PI * 1.03, Math.PI * 1.97, false);
    ctx.lineTo(rx + 2, -10);
    ctx.lineTo(rx - 4, 16);
    ctx.lineTo(rx - 14, -30);
    ctx.quadraticCurveTo(38 + fs + wOff * 0.25, -48, 8 + fs, -20);
    ctx.lineTo(-4 + fs, -48);
    ctx.quadraticCurveTo(-38 + fs + wOff * 0.25, -42, -rx + 14, -26);
    ctx.lineTo(-rx + 4, 16);
    ctx.closePath();
    return;
  }
  if (style === 'thiory_angry') {
    // Realistic receding / ruffled brushed-back Bangladeshi teacher hair (no anime horns)
    ctx.moveTo(-rx - 1, -12);
    ctx.ellipse(0, -8, rx + 3, R + 3, 0, Math.PI * 1.05, Math.PI * 1.95, false);
    ctx.lineTo(rx + 1, -12);
    ctx.lineTo(rx - 5, 14);
    ctx.lineTo(rx - 14, -28);
    ctx.quadraticCurveTo(44 + fs, -54, 18 + fs, -44);
    ctx.quadraticCurveTo(-4 + fs, -58, -28 + fs, -42);
    ctx.quadraticCurveTo(-52 + fs, -50, -rx + 14, -28);
    ctx.lineTo(-rx + 5, 14);
    ctx.closePath();
    return;
  }
  if (style === 'spiky_up') {
    // Natural slightly textured young Bangladeshi boys' short cut (grounded, no huge anime spikes)
    ctx.moveTo(-rx - 1, -14);
    ctx.ellipse(0, -7, rx + 4, R + 6, 0, Math.PI * 1.03, Math.PI * 1.97, false);
    ctx.lineTo(rx + 1, -14);
    ctx.lineTo(rx - 5, 10);
    ctx.lineTo(rx - 14, -26);
    ctx.quadraticCurveTo(38 + fs + wOff * 0.2, -30, 18 + fs, -44);
    ctx.quadraticCurveTo(0 + fs + wOff * 0.2, -24, -20 + fs, -46);
    ctx.quadraticCurveTo(-42 + fs, -28, -rx + 14, -26);
    ctx.lineTo(-rx + 5, 10);
    ctx.closePath();
    return;
  }
  if (style === 'bob_bangs') {
    ctx.moveTo(-rx - 2, -6);
    ctx.ellipse(0, -4, rx + 5, R + 5, 0, Math.PI * 1.02, Math.PI * 1.98, false);
    ctx.lineTo(rx + 2, -6);
    ctx.quadraticCurveTo(rx + 10, 46, rx - 4 + wOff * 0.2, 68);
    ctx.quadraticCurveTo(rx - 18, 42, rx - 15, -26);
    ctx.lineTo(36 + fs, -16);
    ctx.lineTo(18 + fs, -42);
    ctx.lineTo(0 + fs, -16);
    ctx.lineTo(-18 + fs, -42);
    ctx.lineTo(-36 + fs, -16);
    ctx.lineTo(-rx + 15, -26);
    ctx.quadraticCurveTo(-rx + 18, 42, -rx + 4 + wOff * 0.2, 68);
    ctx.quadraticCurveTo(-rx - 10, 46, -rx - 2, -6);
    ctx.closePath();
    return;
  }
  if (style === 'curly_tuft') {
    ctx.moveTo(-rx - 2, -14);
    ctx.quadraticCurveTo(-rx - 18, -58, -54, -84);
    ctx.quadraticCurveTo(-24, -108, 0, -96);
    ctx.quadraticCurveTo(28, -108, 56, -84);
    ctx.quadraticCurveTo(rx + 18, -58, rx + 2, -14);
    ctx.lineTo(rx - 4, 18);
    ctx.lineTo(rx - 14, -22);
    ctx.quadraticCurveTo(42 + fs, -14, 24 + fs, -38);
    ctx.quadraticCurveTo(6 + fs, -8, -12 + fs, -36);
    ctx.quadraticCurveTo(-34 + fs, -10, -52 + fs, -36);
    ctx.lineTo(-rx + 14, -22);
    ctx.lineTo(-rx + 4, 18);
    ctx.closePath();
    return;
  }
  if (style === 'buzz_crop') {
    ctx.moveTo(-rx + 2, -18);
    ctx.ellipse(0, -6, rx + 1, R + 1, 0, Math.PI * 1.06, Math.PI * 1.94, false);
    ctx.quadraticCurveTo(32 + fs, -54, -32 + fs, -54);
    ctx.closePath();
    return;
  }
  if (style === 'wavy_sweep') {
    ctx.moveTo(-rx - 2, -10);
    ctx.ellipse(0, -5, rx + 5, R + 7, 0, Math.PI * 1.02, Math.PI * 1.98, false);
    ctx.lineTo(rx + 4, -10);
    ctx.quadraticCurveTo(rx + 4, 22, rx - 10 + wOff * 0.25, 44);
    ctx.quadraticCurveTo(rx - 12, 6, rx - 16, -28);
    ctx.quadraticCurveTo(34 + fs + wOff * 0.35, -8, 12 + fs, -44);
    ctx.quadraticCurveTo(-12 + fs + wOff * 0.35, -6, -34 + fs, -42);
    ctx.quadraticCurveTo(-50 + fs, -14, -rx + 16, -28);
    ctx.quadraticCurveTo(-rx + 12, 6, -rx + 10 + wOff * 0.25, 44);
    ctx.quadraticCurveTo(-rx - 4, 22, -rx - 2, -10);
    ctx.closePath();
    return;
  }
  if (style === 'long_side' || style === 'ponytail_front' || style === 'bun_front') {
    ctx.moveTo(-rx - 2, -12);
    ctx.ellipse(0, -5, rx + 3, R + 5, 0, Math.PI * 1.04, Math.PI * 1.96, false);
    ctx.lineTo(rx + 2, -12);
    ctx.quadraticCurveTo(rx + 2, 24, rx - 12 + wOff * 0.25, style === 'long_side' ? 54 : 30);
    ctx.quadraticCurveTo(rx - 12, 10, rx - 16, -30);
    ctx.lineTo(32 + fs + wOff * 0.25, -14);
    ctx.lineTo(14 + fs, -46);
    ctx.lineTo(-2 + fs + wOff * 0.25, -12);
    ctx.lineTo(-22 + fs, -46);
    ctx.lineTo(-42 + fs + wOff * 0.25, -14);
    ctx.lineTo(-rx + 16, -30);
    ctx.quadraticCurveTo(-rx + 12, 10, -rx + 12 + wOff * 0.25, style === 'long_side' ? 54 : 30);
    ctx.quadraticCurveTo(-rx - 2, 24, -rx - 2, -12);
    ctx.closePath();
    return;
  }
  // Default: neat short_layered / parted_neat (exact Reigen/Jin-Woo inspired fringe)
  ctx.moveTo(-rx - 2, -14);
  ctx.ellipse(0, -6, rx + 3, R + 4, 0, Math.PI * 1.04, Math.PI * 1.96, false);
  ctx.lineTo(rx + 2, -14);
  ctx.lineTo(rx - 4, 12);
  ctx.lineTo(rx - 14, -26);
  ctx.lineTo(42 + fs + wOff * 0.35, -16);
  ctx.lineTo(24 + fs, -48);
  ctx.lineTo(4 + fs + wOff * 0.35, -12);
  ctx.lineTo(-16 + fs, -48);
  ctx.lineTo(-38 + fs + wOff * 0.35, -16);
  ctx.lineTo(-54 + fs, -40);
  ctx.lineTo(-rx + 14, -26);
  ctx.lineTo(-rx + 4, 12);
  ctx.closePath();
}

function drawHairBackLayer(
  ctx: CanvasRenderingContext2D,
  spec: AnimeCharSpec,
  lwOuter: number,
  lightDir: number,
  rimCol: string | null,
  rimW: number,
  wind: number,
) {
  const bh = spec.hairBack;
  if (bh === 'none') return;
  const rx = headRx(spec);
  const wOff = wind * 18;
  const hInk = autoInk(spec.hairCol);

  const fillBack = () => {
    ctx.fillStyle = spec.hairCol;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = spec.hairD;
    ctx.fillRect(-rx - 60, 40, rx * 2 + 120, 140);
    ctx.restore();
    ctx.strokeStyle = hInk;
    ctx.lineWidth = lwOuter * 0.94;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  if (bh === 'long') {
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * (rx - 14), 16);
      ctx.bezierCurveTo(
        sx * (rx + 10) + wOff * 0.35,
        58,
        sx * (rx + 18) + wOff * 0.75,
        106,
        sx * (rx + 2) + wOff,
        148,
      );
      ctx.quadraticCurveTo(sx * (rx - 12) + wOff * 0.6, 118, sx * (rx - 22) + wOff * 0.4, 136);
      ctx.bezierCurveTo(sx * (rx - 24), 94, sx * (rx - 28), 54, sx * (rx - 30), 20);
      ctx.closePath();
      fillBack();
    }
    ctx.beginPath();
    ctx.moveTo(-rx * 0.56, 46);
    ctx.lineTo(-rx * 0.62 + wOff * 0.4, 132);
    ctx.lineTo(-rx * 0.2, 116);
    ctx.lineTo(0 + wOff * 0.5, 140);
    ctx.lineTo(rx * 0.2, 116);
    ctx.lineTo(rx * 0.62 + wOff * 0.4, 132);
    ctx.lineTo(rx * 0.56, 46);
    ctx.closePath();
    fillBack();
    return;
  }

  if (bh === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(14, -18);
    ctx.bezierCurveTo(72 + wOff * 0.4, -22, 108 + wOff * 0.7, 36, 78 + wOff, 118);
    ctx.quadraticCurveTo(64 + wOff * 0.7, 74, 48 + wOff * 0.5, 98);
    ctx.bezierCurveTo(54, 46, 36, 14, 10, -4);
    ctx.closePath();
    fillBack();
    if (spec.accessory === 'ribbon') {
      drawCircle(ctx, 42, -16, 11, PALETTE.GOLD, lwOuter * 0.55, autoInk(PALETTE.GOLD));
    }
    return;
  }

  if (bh === 'bun') {
    drawCircle(ctx, 0, -HEAD_R - 18, 30, spec.hairCol, lwOuter * 0.9, hInk);
    if (spec.accessory === 'ribbon') {
      drawRoundedBox(ctx, -20, -HEAD_R - 2, 20, -HEAD_R + 10, PALETTE.RED, lwOuter * 0.55, 4, autoInk(PALETTE.RED));
    }
    return;
  }

  if (bh === 'bob') {
    ctx.beginPath();
    ctx.moveTo(-rx - 4, -8);
    ctx.lineTo(-rx - 12, 62);
    ctx.quadraticCurveTo(0, 82, rx + 12, 62);
    ctx.lineTo(rx + 4, -8);
    ctx.closePath();
    fillBack();
    return;
  }

  // nape_tufts (subtle behind neck)
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 24, 44);
    ctx.lineTo(sx * 48 + wOff * 0.25, 76);
    ctx.lineTo(sx * 32 + wOff * 0.35, 92);
    ctx.lineTo(sx * 16, 72);
    ctx.closePath();
    ctx.fillStyle = spec.hairD;
    ctx.fill();
    ctx.strokeStyle = hInk;
    ctx.lineWidth = lwOuter * 0.85;
    ctx.stroke();
  }
  void lightDir;
  void rimCol;
  void rimW;
}

// ---------------------------------------------------------------------------
// Anime Comedy Shorthand Overlays (Exact `kit_0e5baef8.py`)
// ---------------------------------------------------------------------------
export function drawSweatdrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size = 1,
  progress = 0,
  lw = 2.2,
) {
  const sc = size;
  const sy0 = y + (progress % 1) * 28 * sc;
  ctx.beginPath();
  ctx.moveTo(x, sy0 - 20 * sc);
  ctx.bezierCurveTo(x + 12 * sc, sy0 - 2 * sc, x + 11.5 * sc, sy0 + 12 * sc, x, sy0 + 12 * sc);
  ctx.bezierCurveTo(x - 11.5 * sc, sy0 + 12 * sc, x - 12 * sc, sy0 - 2 * sc, x, sy0 - 20 * sc);
  ctx.closePath();
  ctx.fillStyle = 'rgba(126, 198, 242, 0.9)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawOval(ctx, x - 7 * sc, sy0 - 10 * sc, x + 1.5 * sc, sy0 + 4 * sc, 'rgba(230,247,255,0.92)');
  drawOval(ctx, x - 6 * sc, sy0 + 4 * sc, x + 10 * sc, sy0 + 14 * sc, 'rgba(75,148,202,0.72)');
  ctx.restore();
  ctx.strokeStyle = autoInk('#4B94CA');
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function drawAngerVein(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size = 1,
  pulseT = 0,
  lw = 2.2,
) {
  const sc = size * (1 + 0.14 * Math.sin(pulseT * 14));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  for (const [rx, ry] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(rx * 14.5, ry * 3.2);
    ctx.quadraticCurveTo(rx * 3.2, ry * 3.2, rx * 3.2, ry * 14.5);
    ctx.strokeStyle = 'rgba(255, 246, 236, 0.85)';
    ctx.lineWidth = lw * 1.9;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#C8222B';
    ctx.lineWidth = lw * 1.15;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDreadLines(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  intensity = 1,
  count = 13,
) {
  const inten = clamp(intensity, 0, 1);
  if (inten <= 0.02) return;
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  for (let i = 0; i < count; i++) {
    const jitter = Math.sin(i * 12.9898) * 0.22;
    const u = clamp((i + 0.4 + jitter) / Math.max(count, 1), 0.04, 0.96);
    const lx = x0 + spanX * u;
    const ly0 = y0 + ((i * 37) % 100) * 0.0014 * spanY;
    const ly1 = ly0 + spanY * (0.58 + ((i * 53) % 30) * 0.01);
    const g = ctx.createLinearGradient(lx, ly0, lx, ly1);
    g.addColorStop(0, `rgba(18,16,40,${0.8 * inten})`);
    g.addColorStop(0.55, `rgba(24,22,54,${0.48 * inten})`);
    g.addColorStop(1, 'rgba(24,22,54,0)');
    ctx.beginPath();
    ctx.moveTo(lx, ly0);
    ctx.lineTo(lx, ly1);
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.8 + (i % 3) * 0.85;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

export function drawSpeedLines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  seed = 1,
  count = 72,
  lineCol = 'rgba(20, 18, 28, 0.88)',
  bgHex?: string,
  innerR = 250,
) {
  if (bgHex) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }
  ctx.save();
  ctx.strokeStyle = lineCol;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const h = Math.abs(Math.sin(seed * 91.7 + i * 19.37));
    const h2 = Math.abs(Math.cos(seed * 47.1 + i * 31.11));
    const ang = (i / count) * Math.PI * 2 + (h - 0.5) * 0.08;
    const r0 = innerR + h2 * 190;
    const r1 = 1650;
    ctx.lineWidth = 3 + h * 11;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 1.15);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 1.15);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSunbeams(
  ctx: CanvasRenderingContext2D,
  xOrigin: number,
  lean = 320,
  count = 3,
  alpha = 0.16,
) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const x0 = xOrigin + i * 210;
    const g = ctx.createLinearGradient(x0, 180, x0 + lean, 1650);
    g.addColorStop(0, `rgba(255, 233, 166, ${alpha})`);
    g.addColorStop(1, 'rgba(255, 233, 166, 0)');
    makePoly(ctx, [
      [x0 - 70, 180],
      [x0 + 75, 180],
      [x0 + lean + 155, 1650],
      [x0 + lean - 155, 1650],
    ]);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
}

export function drawDustMotes(
  ctx: CanvasRenderingContext2D,
  t: number,
  count = 24,
  seed = 19,
  color = '#FFF3C8',
  alpha = 0.58,
) {
  for (let i = 0; i < count; i++) {
    const x0 = 50 + Math.abs(Math.sin(seed + i * 17.3)) * (STAGE_W - 100);
    const y0 = 180 + Math.abs(Math.cos(seed + i * 29.7)) * (STAGE_H - 420);
    const r = 2.2 + (i % 4) * 1.05;
    const ph = i * 1.7;
    const xx = x0 + Math.sin(t * 0.65 + ph) * 24;
    const yy = y0 + Math.cos(t * 0.55 + ph) * 18;
    const a = alpha * (0.5 + 0.5 * Math.sin(t * 1.9 + ph));
    drawCircle(ctx, xx, yy, r, rgba(color, a));
  }
}

export function drawWindStreaks(
  ctx: CanvasRenderingContext2D,
  t: number,
  direction = -1,
  color = 'rgba(255,255,255,0.68)',
  count = 16,
) {
  for (let i = 0; i < count; i++) {
    const y = 140 + ((i * 113) % (STAGE_H - 320));
    const spd = 1400 + (i % 5) * 320;
    const ln = 160 + (i % 4) * 65;
    const off = (t * spd + i * 247) % (STAGE_W + ln * 2);
    const x = direction < 0 ? STAGE_W + ln - off : off - ln;
    drawLine(ctx, x, y, x + ln * direction, y + (i % 2 === 0 ? -8 : 8), 3 + (i % 3) * 1.6, color);
  }
}

export function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  words: string[],
  activeIdx: number,
  y = 1585,
) {
  if (!words.length) return;
  const maxW = STAGE_W - 120;
  let size = 60;
  let widths: number[] = [];
  let spW = 0;
  let total = 0;

  const measure = (sz: number) => {
    ctx.font = `700 ${sz}px "Permanent Marker", "Impact", sans-serif`;
    spW = Math.max(ctx.measureText(' ').width * 1.85, sz * 0.4);
    widths = words.map((w) => ctx.measureText(w).width);
    total = widths.reduce((a, b) => a + b, 0) + spW * Math.max(words.length - 1, 0);
  };

  measure(size);
  while (total > maxW && size > 32) {
    size -= 3;
    measure(size);
  }

  const padX = 32;
  const padY = 20;
  const pillW = Math.min(total + padX * 2, STAGE_W - 44);
  drawRoundedBox(
    ctx,
    STAGE_W / 2 - pillW / 2,
    y - size * 0.88 - padY,
    STAGE_W / 2 + pillW / 2,
    y + size * 0.28 + padY,
    'rgba(10, 12, 22, 0.78)',
    3.5,
    22,
    'rgba(255, 255, 255, 0.16)',
  );

  let x = STAGE_W / 2 - total / 2;
  const strokeW = Math.max(9, size * 0.18);
  ctx.font = `700 ${size}px "Permanent Marker", "Impact", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const isActive = i === activeIdx;
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = INK_HEX;
    ctx.strokeText(w, x, y);
    ctx.fillStyle = isActive ? PALETTE.YELLOW : PALETTE.CREAM;
    ctx.fillText(w, x, y);
    x += widths[i] + spW;
  }
}

export function popCallout(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tLocal: number,
  size = 96,
  color: string = PALETTE.LIME,
  rot = -5,
  stroke = 16,
) {
  if (tLocal <= 0) return;
  const sc = pop(Math.min(tLocal / 0.24, 1));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(sc, sc);
  drawLabel(ctx, text, 0, 0, size, color, {
    font: '"Permanent Marker", "Impact", sans-serif',
    align: 'center',
    stroke,
    strokeCol: INK_HEX,
    skew: -0.06,
  });
  ctx.restore();
}

export function stampHit(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  u: number,
  rot = -7,
  size = 110,
  color: string = PALETTE.RED,
) {
  if (u <= 0) return;
  const sc = 2.35 - 1.35 * easeOutCubic(Math.min(u * 4.5, 1));
  const a = Math.min(u * 7, 1);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(sc, sc);
  ctx.font = `700 ${size}px "Permanent Marker", "Impact", sans-serif`;
  const w = ctx.measureText(text).width;
  drawRoundedBox(ctx, -w / 2 - 42, -size * 0.94, w / 2 + 42, size * 0.34, null, 12, 14, color);
  drawRoundedBox(ctx, -w / 2 - 28, -size * 0.8, w / 2 + 28, size * 0.2, null, 4.5, 10, color);
  drawLabel(ctx, text, 0, 0, size, color, {
    font: '"Permanent Marker", "Impact", sans-serif',
    align: 'center',
    skew: 0,
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Hands, Props, Limbs & Outfit Rendering
// ---------------------------------------------------------------------------
function drawSeamlessArm(
  ctx: CanvasRenderingContext2D,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  width: number,
  fillHex: string,
  shadeHexCol: string,
  lwOuter: number,
  lightDir: number,
  rimCol: string | null,
  rimW: number,
  blendShoulder: boolean,
  sideSign: number,
) {
  const outline = autoInk(fillHex);
  const traceCurve = () => {
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(lerp(p1[0], p0[0], 0.22), lerp(p1[1], p0[1], 0.22));
    ctx.quadraticCurveTo(p1[0], p1[1], lerp(p1[0], p2[0], 0.22), lerp(p1[1], p2[1], 0.22));
    ctx.lineTo(p2[0], p2[1]);
  };

  // Pass 1: Continuous outer ink silhouette
  if (blendShoulder) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-500, -900, 1000, 1100);
    ctx.arc(p0[0] - sideSign * width * 0.56, p0[1] + 5, width * 0.72 + lwOuter, 0, Math.PI * 2, true);
    ctx.clip('evenodd');
    traceCurve();
    ctx.strokeStyle = outline;
    ctx.lineWidth = width + lwOuter * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  } else {
    traceCurve();
    ctx.strokeStyle = outline;
    ctx.lineWidth = width + lwOuter * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // Pass 2: Base fill
  traceCurve();
  ctx.strokeStyle = fillHex;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle hard cel shadow offset stripe
  ctx.save();
  ctx.translate(-lightDir * width * 0.22, width * 0.14);
  traceCurve();
  ctx.strokeStyle = rgba(shadeHexCol, 0.75);
  ctx.lineWidth = width * 0.42;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Sunlit rim highlight tick along upper/light side
  ctx.save();
  ctx.translate(lightDir * width * 0.34, -rimW * 0.2);
  traceCurve();
  ctx.strokeStyle = resolveRimColor(fillHex, rimCol, 0.78, 0.88);
  ctx.lineWidth = Math.min(rimW * 0.72, width * 0.24);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawHandAndProp(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  theta: number,
  pose: ArmPose,
  prop: HandProp,
  sideSign: number,
  spec: AnimeCharSpec,
  lwOuter: number,
  lwMid: number,
  lwThin: number,
) {
  const handInk = autoInk(spec.skin);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(theta);

  // Hand palm
  drawRoundedBox(ctx, -10, -8.5, 13, 8.5, spec.skin, lwOuter * 0.8, 6, handInk);
  if (ARM_POSES[pose].point) {
    drawRoundedBox(ctx, 4, -3.5, 29, 3.5, spec.skin, lwMid * 0.95, 3, handInk);
  } else {
    drawLine(ctx, 6, -3.5, 12, -3.5, lwThin, handInk);
    drawLine(ctx, 6, 3.2, 12, 3.2, lwThin, handInk);
  }

  // Props anchored straight to hand
  if (prop === 'ruler') {
    ctx.rotate(-theta - 0.14 * sideSign);
    drawRoundedBox(ctx, -8, -112, 12, 18, '#D8B178', lwMid, 2, autoInk('#D8B178'));
    for (let ry = -96; ry <= 4; ry += 14) {
      drawLine(ctx, -7, ry, 2, ry, lwThin, '#5E3B1E');
    }
  } else if (prop === 'coffee') {
    ctx.rotate(-theta);
    drawRoundedBox(ctx, -14, -26, 14, 22, '#C8A068', lwMid, 4, autoInk('#C8A068'));
    drawRoundedBox(ctx, -14, -10, 14, 6, '#3B2820', 0, 0);
  } else if (prop === 'briefcase') {
    ctx.rotate(-theta);
    drawRoundedBox(ctx, -46, 12, 46, 74, '#4A3224', lwOuter * 0.85, 7, autoInk('#4A3224'));
    drawRoundedBox(ctx, -16, 0, 16, 14, '#322218', lwMid, 3, autoInk('#322218'));
    drawRoundedBox(ctx, -8, 36, 8, 48, PALETTE.GOLD, lwMid * 0.8, 2, autoInk(PALETTE.GOLD));
  } else if (prop === 'chalk') {
    drawRoundedBox(ctx, 6, -4.5, 38, 4.5, '#FAF8F2', lwMid * 0.9, 2, autoInk('#FAF8F2'));
  } else if (prop === 'pen') {
    ctx.rotate(sideSign > 0 ? -0.65 : 0.65);
    drawRoundedBox(ctx, -3.5, -34, 3.5, 18, '#2E5496', lwMid * 0.9, 2, autoInk('#2E5496'));
  } else if (prop === 'notebook') {
    ctx.rotate(-theta);
    drawRoundedBox(ctx, -38, -28, 38, 26, '#F7F3E6', lwMid, 4, autoInk('#F7F3E6'));
    drawLine(ctx, 0, -28, 0, 26, lwThin * 1.2, '#7C8798');
  }
  ctx.restore();
}

function drawShoe(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  mode: 'front_l' | 'front_r' | 'side_r' | 'side_l',
  spec: AnimeCharSpec,
  lwOuter: number,
  lwThin: number,
) {
  const shoeInk = autoInk(spec.shoeCol);
  ctx.save();
  ctx.translate(fx, fy);
  const bias = mode === 'front_l' ? -3 : mode === 'front_r' ? 3 : 0;
  ctx.beginPath();
  if (mode === 'side_r' || mode === 'side_l') {
    const d = mode === 'side_r' ? 1 : -1;
    ctx.moveTo(-12 * d, -14.5);
    ctx.lineTo(10 * d, -14.5);
    ctx.lineTo(24.5 * d, -6);
    ctx.quadraticCurveTo(26.5 * d, 0, 21.5 * d, 0);
    ctx.lineTo(-12.5 * d, 0);
    ctx.closePath();
  } else {
    ctx.moveTo(-12.5 + bias * 0.35, -14.5);
    ctx.lineTo(12.5 + bias * 0.35, -14.5);
    ctx.lineTo(16 + bias, -4.5);
    ctx.quadraticCurveTo(16.5 + bias, 0, 13 + bias, 0);
    ctx.lineTo(-13 + bias, 0);
    ctx.quadraticCurveTo(-16.5 + bias, 0, -16 + bias, -4.5);
    ctx.closePath();
  }
  ctx.fillStyle = spec.shoeCol;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(20, 21, 29, 0.7)';
  ctx.fillRect(-30, -3.5, 60, 6);
  ctx.restore();
  ctx.strokeStyle = shoeInk;
  ctx.lineWidth = lwOuter * 0.9;
  ctx.stroke();
  drawLine(ctx, -5 + bias * 0.8, -8.5, 3 + bias * 0.8, -8.5, lwThin * 1.15, 'rgba(255,255,255,0.75)');
  ctx.restore();
}

function drawLeg(
  ctx: CanvasRenderingContext2D,
  hip: [number, number],
  knee: [number, number],
  ankle: [number, number],
  spec: AnimeCharSpec,
  lwOuter: number,
  lwThin: number,
  mode: 'front_l' | 'front_r' | 'side_r' | 'side_l',
  lightDir: number,
  rimCol: string | null,
  rimW: number,
) {
  const b = BODY_BUILDS[spec.bodyBuild];
  const rHip = b.legW * 0.62;
  const rKnee = b.legW * 0.5;
  const rAnkle = b.legW * 0.4;
  const legInk = autoInk(spec.legCol);

  ctx.beginPath();
  ctx.moveTo(hip[0] - rHip, hip[1]);
  ctx.lineTo(knee[0] - rKnee, knee[1]);
  ctx.lineTo(ankle[0] - rAnkle, ankle[1]);
  ctx.lineTo(ankle[0] + rAnkle, ankle[1]);
  ctx.lineTo(knee[0] + rKnee, knee[1]);
  ctx.lineTo(hip[0] + rHip, hip[1]);
  ctx.closePath();
  ctx.fillStyle = spec.legCol;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadeHex(spec.legCol, 0.74);
  ctx.fillRect(
    lightDir < 0 ? hip[0] - rHip : hip[0] - rHip + rHip * 1.25,
    hip[1] - 4,
    rHip * 0.85,
    ankle[1] - hip[1] + 10,
  );
  ctx.fillStyle = resolveRimColor(spec.legCol, rimCol, 0.78, 0.9);
  ctx.fillRect(
    lightDir < 0 ? hip[0] + rHip - Math.min(rimW, 7) : hip[0] - rHip,
    hip[1],
    Math.min(rimW, 7),
    ankle[1] - hip[1],
  );
  drawLine(
    ctx,
    lerp(hip[0], knee[0], 0.65),
    lerp(hip[1], knee[1], 0.65),
    lerp(knee[0], ankle[0], 0.25),
    lerp(knee[1], ankle[1], 0.25),
    lwThin,
    rgba(legInk, 0.45),
  );
  ctx.restore();

  ctx.strokeStyle = legInk;
  ctx.lineWidth = lwOuter;
  ctx.lineJoin = 'round';
  ctx.stroke();

  drawShoe(ctx, ankle[0], ankle[1] + 10, mode, spec, lwOuter, lwThin);
}

// ---------------------------------------------------------------------------
// Main Anime Character Renderer (`drawAnimeChar`)
// ---------------------------------------------------------------------------
export function drawAnimeChar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  spec: AnimeCharSpec,
  opts: DrawCharOptions = {},
) {
  const {
    face = 0.08,
    yaw,
    pitch = 0,
    eyes = 'dot',
    mouth = 'smile',
    mouthMood = 'smug',
    mouthShape = null,
    brow = 0,
    browTilt = 0,
    arms = ['down', 'down'],
    props = ['none', 'none'],
    tilt = 0,
    bodyTilt = 0,
    bob = 0,
    squash = 0,
    sweat = -1,
    dread = 0,
    vein = 0,
    veinSide,
    light = -1,
    rim = null,
    pupil = 0,
    pupilY = 0,
    sparkle = 0,
    wind = 0,
    seated = false,
    hideLegs = false,
    walkPhase = null,
    sideProfile = false,
    backView = false,
  } = opts;

  const [lwOuter, lwMid, lwThin] = lineWeights(s);
  const rimW = rimStripeWidth(s, 8.5);
  const R = HEAD_R;
  const rx = headRx(spec);
  const skinInk = autoInk(spec.skin);
  const suitInk = autoInk(spec.suit);
  const baseFace = clamp(face, -0.85, 0.85);
  const yawDelta = yaw === undefined ? 0 : clamp(yaw - baseFace, -0.1, 0.1);
  const yawV = clamp(baseFace + yawDelta, -0.85, 0.85);
  const pitchPx = clamp(pitch * 10, -2.5, 2.5);
  const metrics = buildMetrics(spec, yawV, sideProfile);
  const shoulderX = sideProfile ? 18 : Math.max(metrics.shoulderW - metrics.armW * 0.44, 48);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // 1) Legs
  if (!hideLegs) {
    const hipY = BODY_BOT - 26;
    if (seated) {
      for (let i = 0; i < 2; i++) {
        const sx = i === 0 ? -1 : 1;
        drawLeg(
          ctx,
          [sx * 24, BODY_BOT - 6],
          [sx * 31 + yawV * 8, BODY_BOT + 24],
          [sx * 29 + yawV * 8, -10],
          spec,
          lwOuter,
          lwThin,
          i === 0 ? 'front_l' : 'front_r',
          light,
          rim,
          rimW,
        );
      }
    } else if (walkPhase !== null) {
      const s1 = Math.sin(walkPhase);
      const s2 = -s1;
      const lift1 = Math.max(0, s1) * 14;
      const lift2 = Math.max(0, s2) * 14;
      drawLeg(ctx, [-23, hipY], [-25, -74 - lift1 * 0.5], [-25, -10 - lift1 - s1 * 7], spec, lwOuter, lwThin, 'front_l', light, rim, rimW);
      drawLeg(ctx, [23, hipY], [25, -74 - lift2 * 0.5], [25, -10 - lift2 - s2 * 7], spec, lwOuter, lwThin, 'front_r', light, rim, rimW);
    } else {
      drawLeg(ctx, [-24, hipY], [-25, -74], [-25, -10], spec, lwOuter, lwThin, 'front_l', light, rim, rimW);
      drawLeg(ctx, [24, hipY], [25, -74], [25, -10], spec, lwOuter, lwThin, 'front_r', light, rim, rimW);
    }
  }

  ctx.translate(0, -bob * 0.65);
  ctx.scale(1 + squash * 0.52, 1 - squash);

  if (bodyTilt) {
    ctx.translate(0, BODY_BOT);
    ctx.rotate((bodyTilt * Math.PI) / 180);
    ctx.translate(0, -BODY_BOT);
  }

  const drawSingleArm = (idx: 0 | 1, side: -1 | 1, isFrontPass: boolean) => {
    const poseName = arms[idx];
    const pose = ARM_POSES[poseName];
    const m = side < 0 ? 1 : -1;
    const sx = shoulderX * side;
    const sy = SHOULDER_Y;
    const ex = sx + (pose.e[0] * m - sx) * 0.96;
    const ey = sy + (pose.e[1] - sy) * 0.96;
    const hx = pose.h[0] * m;
    const hy = pose.h[1];
    const theta = Math.atan2(hy - ey, hx - ex);

    drawSeamlessArm(
      ctx,
      [sx, sy],
      [ex, ey],
      [hx, hy],
      metrics.armW,
      spec.suit,
      spec.suitD,
      lwOuter,
      light,
      rim,
      rimW,
      isFrontPass && !sideProfile,
      side,
    );

    // Forearm-aligned crisp shirt cuff
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(theta);
    drawRoundedBox(ctx, -10, -metrics.armW * 0.48, 3, metrics.armW * 0.48, '#FAF8F2', lwMid, 2.5, autoInk('#FAF8F2'));
    ctx.restore();

    if (pose.show) {
      drawHandAndProp(ctx, hx, hy, theta, poseName, props[idx], side, spec, lwOuter, lwMid, lwThin);
    }
  };

  // Back arms
  const frontArms: Array<[0 | 1, -1 | 1]> = [];
  if (!sideProfile) {
    for (const [idx, side] of [
      [0, -1],
      [1, 1],
    ] as Array<[0 | 1, -1 | 1]>) {
      if (ARM_POSES[arms[idx]].front && !backView) frontArms.push([idx, side]);
      else drawSingleArm(idx, side, false);
    }
  }

  // Pelvis / trouser block bridging waist & hips
  if (!hideLegs) {
    const ww = metrics.waistW;
    const hipW = Math.max(ww + 4, 52);
    makePoly(ctx, [
      [-ww + 2, WAIST_Y - 4],
      [ww - 2, WAIST_Y - 4],
      [hipW, BODY_BOT - 8],
      [hipW * 0.72, BODY_BOT + 4],
      [-hipW * 0.72, BODY_BOT + 4],
      [-hipW, BODY_BOT - 8],
    ]);
    ctx.fillStyle = spec.legCol;
    ctx.fill();
    ctx.strokeStyle = autoInk(spec.legCol);
    ctx.lineWidth = lwOuter * 0.92;
    ctx.stroke();
    drawLine(ctx, 0, WAIST_Y + 8, 0, BODY_BOT - 4, lwThin, autoInk(spec.legCol));
  }

  // Upper torso & Bangladeshi school uniform (kamiz + orna for girls, crisp shirt or blazer for boys/faculty)
  const isFemale = spec.gender === 'female' || spec.bodyBuild === 'slim_female';
  traceTorsoPath(ctx, metrics, backView, isFemale);
  ctx.fillStyle = spec.suit;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Hard 2-tone cel shadow
  ctx.fillStyle = spec.suitD;
  if (light < 0) ctx.fillRect(metrics.waistW * 0.28, BODY_TOP - 10, metrics.shoulderW + 20, 260);
  else ctx.fillRect(-metrics.shoulderW - 24, BODY_TOP - 10, metrics.shoulderW * 0.72, 260);

  // Subtle sunlit rim stripe
  ctx.fillStyle = resolveRimColor(spec.suit, rim, 0.75, 0.85);
  if (light < 0) ctx.fillRect(-metrics.shoulderW - 2, BODY_TOP, Math.min(rimW + 2, 9), 240);
  else ctx.fillRect(metrics.shoulderW - Math.min(rimW + 2, 9), BODY_TOP, Math.min(rimW + 2, 9), 240);

  if (!backView) {
    const lapelShift = clamp(yawV * 8, -10, 10);
    if (spec.outfit === 'kamiz') {
      // Bangladeshi schoolgirl kamiz neckline + draped cross-body orna/dupatta scarf
      const orna = spec.ornaCol ?? spec.tie;
      const ornaInk = autoInk(orna);
      // Clean rounded scoop collar trim
      ctx.beginPath();
      ctx.arc(lapelShift * 0.4, BODY_TOP + 2, 22, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = ornaInk;
      ctx.lineWidth = lwMid * 1.1;
      ctx.stroke();

      // Draped diagonal orna / dupatta sash from left shoulder across chest to right hip
      makePoly(ctx, [
        [-metrics.shoulderW * 0.78, BODY_TOP + 6],
        [-metrics.shoulderW * 0.24, BODY_TOP + 4],
        [metrics.hemW * 0.88, WAIST_Y + 42],
        [metrics.hemW * 0.46, BODY_BOT + 18],
        [-metrics.waistW * 0.92, WAIST_Y - 12],
      ]);
      ctx.fillStyle = orna;
      ctx.fill();
      ctx.strokeStyle = ornaInk;
      ctx.lineWidth = lwMid;
      ctx.stroke();

      // Soft V-fold accent on orna
      drawLine(ctx, -metrics.shoulderW * 0.5, BODY_TOP + 18, metrics.waistW * 0.65, WAIST_Y + 24, lwThin * 1.2, rgba('#FFFFFF', 0.32));

      // Waist sash / belt band
      drawRoundedBox(
        ctx,
        -metrics.waistW - 4,
        WAIST_Y - 6,
        metrics.waistW + 4,
        WAIST_Y + 8,
        shadeHex(orna, 0.84),
        lwThin * 1.1,
        2,
        ornaInk,
      );
    } else if (spec.outfit === 'bd_shirt') {
      // Crisp Bangladeshi boys' white school shirt + collar + pocket crest + tie
      const shirtInk = autoInk(spec.shirt);
      for (const sx of [-1, 1]) {
        makePoly(ctx, [
          [sx * 24 + lapelShift * 0.35, BODY_TOP - 4],
          [sx * 5 + lapelShift * 0.4, BODY_TOP + 16],
          [sx * 27 + lapelShift * 0.35, BODY_TOP + 22],
        ]);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = shirtInk;
        ctx.lineWidth = lwThin * 1.1;
        ctx.stroke();
      }
      // Button placket + shirt pocket with school badge
      drawLine(ctx, lapelShift * 0.35, BODY_TOP + 22, 0, BODY_BOT, lwThin, rgba(shirtInk, 0.45));
      drawRoundedBox(ctx, 20 + lapelShift * 0.25, BODY_TOP + 48, 46 + lapelShift * 0.25, BODY_TOP + 76, '#F5F3EC', lwThin, 3, shirtInk);
      drawCircle(ctx, 33 + lapelShift * 0.25, BODY_TOP + 62, 5.5, spec.tie, lwThin * 0.8, autoInk(spec.tie));

      // School tie
      const tw = wind * 16 + yawV * 5;
      const tieInk = autoInk(spec.tie);
      makePoly(ctx, [
        [-5.5 + lapelShift * 0.4, BODY_TOP + 24],
        [5.5 + lapelShift * 0.4, BODY_TOP + 24],
        [10 + tw, BODY_TOP + 86],
        [tw * 1.05, BODY_TOP + 102],
        [-10 + tw, BODY_TOP + 86],
      ]);
      ctx.fillStyle = spec.tie;
      ctx.fill();
      ctx.strokeStyle = tieInk;
      ctx.lineWidth = lwMid * 0.9;
      ctx.stroke();
      makePoly(ctx, [
        [-7 + lapelShift * 0.4, BODY_TOP + 14],
        [7 + lapelShift * 0.4, BODY_TOP + 14],
        [5 + lapelShift * 0.4, BODY_TOP + 25],
        [-5 + lapelShift * 0.4, BODY_TOP + 25],
      ]);
      ctx.fillStyle = spec.tie;
      ctx.fill();
      ctx.strokeStyle = tieInk;
      ctx.lineWidth = lwMid * 0.85;
      ctx.stroke();
    } else {
      // Faculty jacket / waistcoat
      if (spec.outfit === 'waistcoat' && spec.vest) {
        makePoly(ctx, [
          [-38 + lapelShift * 0.4, BODY_TOP - 6],
          [38 + lapelShift * 0.4, BODY_TOP - 6],
          [44, WAIST_Y + 26],
          [-44, WAIST_Y + 26],
        ]);
        ctx.fillStyle = spec.vest;
        ctx.fill();
      }
      makePoly(ctx, [
        [-28 + lapelShift * 0.4, BODY_TOP - 6],
        [lapelShift, BODY_TOP + 92],
        [28 + lapelShift * 0.4, BODY_TOP - 6],
      ]);
      ctx.fillStyle = spec.shirt;
      ctx.fill();

      makePoly(ctx, [
        [-24 + lapelShift * 0.3, BODY_TOP + 4],
        [lapelShift * 0.5, BODY_TOP + 28],
        [24 + lapelShift * 0.3, BODY_TOP + 4],
      ]);
      ctx.fillStyle = '#C6BFAE';
      ctx.fill();

      const shirtInk = autoInk(spec.shirt);
      for (const sx of [-1, 1]) {
        makePoly(ctx, [
          [sx * 24 + lapelShift * 0.35, BODY_TOP - 6],
          [sx * 5 + lapelShift * 0.4, BODY_TOP + 15],
          [sx * 26 + lapelShift * 0.35, BODY_TOP + 22],
        ]);
        ctx.fillStyle = '#FAF8F2';
        ctx.fill();
        ctx.strokeStyle = shirtInk;
        ctx.lineWidth = lwThin * 1.1;
        ctx.stroke();
      }

      if (spec.accessory === 'scarf') {
        drawRoundedBox(ctx, -38, BODY_TOP - 2, 38, BODY_TOP + 22, '#5F7F99', lwMid, 8, autoInk('#5F7F99'));
        drawRoundedBox(ctx, 10, BODY_TOP + 14, 28, BODY_TOP + 82, '#5F7F99', lwMid, 6, autoInk('#5F7F99'));
      } else {
        const tw = (spec.id === 'thiory' ? 10 : 0) + wind * 24 + yawV * 6;
        const tieInk = autoInk(spec.tie);
        makePoly(ctx, [
          [-6 + lapelShift * 0.4, BODY_TOP + 25],
          [6 + lapelShift * 0.4, BODY_TOP + 25],
          [11 + tw, BODY_TOP + 80],
          [tw * 1.1, BODY_TOP + 96],
          [-11 + tw, BODY_TOP + 80],
        ]);
        ctx.fillStyle = spec.tie;
        ctx.fill();
        ctx.strokeStyle = tieInk;
        ctx.lineWidth = lwMid;
        ctx.stroke();

        makePoly(ctx, [
          [-7.5 + lapelShift * 0.4, BODY_TOP + 14],
          [7.5 + lapelShift * 0.4, BODY_TOP + 14],
          [5.5 + lapelShift * 0.4, BODY_TOP + 26],
          [-5.5 + lapelShift * 0.4, BODY_TOP + 26],
        ]);
        ctx.fillStyle = spec.tie;
        ctx.fill();
        ctx.strokeStyle = tieInk;
        ctx.lineWidth = lwMid * 0.9;
        ctx.stroke();
      }

      for (const sx of [-1, 1]) {
        const lxOff = lapelShift * 0.45;
        ctx.beginPath();
        ctx.moveTo(sx * 31 + lxOff, BODY_TOP - 4);
        ctx.lineTo(sx * 45 + lxOff, BODY_TOP + 34);
        ctx.lineTo(sx * 29 + lxOff, BODY_TOP + 42);
        ctx.lineTo(sx * 39 + lxOff, BODY_TOP + 52);
        ctx.lineTo(sx * 2 + lxOff, BODY_TOP + 96);
        ctx.strokeStyle = suitInk;
        ctx.lineWidth = lwMid;
        ctx.stroke();
        drawLine(ctx, sx * 24, WAIST_Y + 14, sx * 48, WAIST_Y + 16, lwMid * 0.85, suitInk);
      }
      drawLine(ctx, lapelShift * 0.35, BODY_TOP + 96, 0, WAIST_Y + 24, lwMid, suitInk);
      drawCircle(ctx, lapelShift * 0.25 + 6, BODY_TOP + 114, 3.6, '#343742', lwThin, suitInk);
      drawCircle(ctx, lapelShift * 0.15 + 5.5, WAIST_Y - 12, 3.6, '#343742', lwThin, suitInk);
      if (spec.chalkDust) {
        for (const [cx, cy, cr] of [
          [-44, BODY_TOP + 58, 3.5],
          [-30, BODY_TOP + 72, 2.6],
          [40, BODY_TOP + 92, 4.2],
          [52, BODY_TOP + 62, 2.8],
          [-22, WAIST_Y - 14, 3.1],
        ]) {
          drawCircle(ctx, cx, cy, cr, 'rgba(248,246,240,0.62)');
        }
      }
    }
  }
  ctx.restore();

  traceTorsoPath(ctx, metrics, backView, isFemale);
  ctx.strokeStyle = suitInk;
  ctx.lineWidth = lwOuter;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Visible neck + chin cast shadow
  const neckW = metrics.neckW;
  const nxC = yawV * 3.5;
  const neckTop = HEAD_CY + 60;
  const neckBot = BODY_TOP + 16;
  ctx.beginPath();
  ctx.moveTo(-neckW * 0.9 + nxC, neckTop);
  ctx.lineTo(neckW * 0.9 + nxC, neckTop);
  ctx.lineTo(neckW * 1.08 + nxC, neckBot);
  ctx.quadraticCurveTo(nxC, neckBot + 9, -neckW * 1.08 + nxC, neckBot);
  ctx.closePath();
  ctx.fillStyle = spec.skin;
  ctx.fill();
  ctx.save();
  ctx.clip();
  makePoly(ctx, [
    [-neckW - 6 + nxC, neckTop - 4],
    [neckW + 6 + nxC, neckTop - 4],
    [neckW + 6 + nxC, BODY_TOP - 6],
    [nxC + 2, BODY_TOP + 4],
    [-neckW - 6 + nxC, BODY_TOP - 10],
  ]);
  ctx.fillStyle = spec.skinD;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = skinInk;
  ctx.lineWidth = lwMid * 1.15;
  ctx.stroke();

  // Head transform
  ctx.save();
  ctx.translate(0, HEAD_CY + pitchPx);
  ctx.rotate((tilt * Math.PI) / 180);

  if (backView) {
    drawHairBackLayer(ctx, spec, lwOuter, light, rim, rimW, wind);
    traceHeadPath(ctx, R, spec, 0);
    ctx.fillStyle = spec.hairCol;
    ctx.fill();
    ctx.strokeStyle = autoInk(spec.hairCol);
    ctx.lineWidth = lwOuter;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }

  // 1) Back hair layer
  ctx.save();
  ctx.translate(-yawV * 10, -pitchPx * 0.5);
  drawHairBackLayer(ctx, spec, lwOuter, light, rim, rimW, wind);
  ctx.restore();

  // 2) Ears
  for (const sx of [-1, 1]) {
    const isNear = (yawV >= 0 && sx < 0) || (yawV < 0 && sx > 0);
    const scW = isNear ? 1 + 0.14 * Math.abs(yawV) : Math.max(0.38, 1 - 0.44 * Math.abs(yawV));
    const ex = sx * (rx - 3.5);
    const ey = 5;
    ctx.beginPath();
    ctx.moveTo(ex, ey - 13);
    ctx.bezierCurveTo(ex + sx * 13 * scW, ey - 13, ex + sx * 12 * scW, ey + 8, ex + sx * 2.5 * scW, ey + 14.5);
    ctx.lineTo(ex - sx * 2, ey + 9);
    ctx.closePath();
    ctx.fillStyle = spec.skin;
    ctx.fill();
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = lwOuter * 0.84;
    ctx.stroke();
    drawLine(ctx, ex + sx * 3 * scW, ey - 4, ex + sx * 6.5 * scW, ey + 4, lwThin, skinInk);
  }

  // 3) Head fill + hard 2-tone cel shading + +6px bang cast shadow + sunlit rim sliver
  traceHeadPath(ctx, R, spec, yawV);
  ctx.fillStyle = spec.skin;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Cheek cel shadow
  ctx.fillStyle = spec.skinD;
  if (light < 0) ctx.fillRect(rx * 0.48 + yawV * 6, -R, rx, R * 2.2);
  else ctx.fillRect(-rx * 1.48 + yawV * 6, -R, rx, R * 2.2);

  // +6px downward bang cast shadow
  ctx.save();
  ctx.translate(yawV * 7.5, 6 + pitchPx);
  traceFrontHairPath(ctx, spec, R, yawV * 0.72, wind);
  ctx.fillStyle = rgba(spec.skinD, 0.7);
  ctx.fill();
  ctx.restore();

  // Sunlit rim sliver along light-facing edge
  ctx.fillStyle = resolveRimColor(spec.skin, rim, 0.72, 0.88);
  if (light < 0) ctx.fillRect(-rx, -R, Math.min(rimW, 7.5), R * 2.1);
  else ctx.fillRect(rx - Math.min(rimW, 7.5), -R, Math.min(rimW, 7.5), R * 2.1);

  // Dread gloom eye shadow band
  if (dread > 0.02) {
    const bandBot = 14 + pitchPx * 0.85;
    ctx.fillStyle = `rgba(18,16,44,${0.54 * dread})`;
    ctx.fillRect(-R - 8, -R - 8, R * 2 + 16, bandBot + R);
    drawDreadLines(ctx, -R + 12, -R + 8, R - 12, bandBot + 16, dread * 0.9, 12);
  }
  ctx.restore();

  traceHeadPath(ctx, R, spec, yawV);
  ctx.strokeStyle = skinInk;
  ctx.lineWidth = lwOuter;
  ctx.stroke();

  // Optional freckles
  const fx = yawV * 22;
  const eyy = -5 + pitchPx * 0.75;
  if (spec.freckles) {
    for (const [dx, dy] of [
      [-32, 18],
      [-26, 22],
      [26, 22],
      [32, 18],
    ]) {
      drawCircle(ctx, fx + dx, eyy + dy, 2.2, rgba(spec.skinD, 0.9));
    }
  }

  // 4) Eyes & Brows
  const irisCol = spec.eyeCol;
  for (const ex0 of [-25.5, 25.5]) {
    const ex = ex0 + fx;
    const far = (yawV > 0 && ex0 > 0) || (yawV < 0 && ex0 < 0);
    const sq = far ? Math.cos(Math.abs(yawV) * 0.65) : 1;
    const pxOff = pupil * 4.8;
    const pyOff = pupilY * 4.0;
    const inner = ex0 < 0 ? 1 : -1;

    if (eyes === 'stressed_shut') {
      drawLine(ctx, ex - 11.5 * sq, eyy + 1.5, ex + 11.5 * sq, eyy - 1.5 * inner, lwMid * 1.2, INK);
      drawLine(ctx, ex - 8 * sq, eyy + 7.5, ex + 8 * sq, eyy + 6.5, lwThin, '#9A7452');
    } else if (eyes === 'closed') {
      ctx.beginPath();
      ctx.moveTo(ex - 10 * sq, eyy);
      ctx.quadraticCurveTo(ex, eyy + 6.5, ex + 10 * sq, eyy);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lwMid * 1.18;
      ctx.lineCap = 'round';
      ctx.stroke();
    } else if (eyes === 'deadpan') {
      drawOval(ctx, ex - 10.5 * sq, eyy - 6, ex + 10.5 * sq, eyy + 6, '#FBFBF7', lwMid * 0.92);
      drawCircle(ctx, ex + pxOff * 0.4, eyy, 2.6, INK);
    } else if (eyes === 'wide' || eyes === 'shock') {
      drawOval(ctx, ex - 14 * sq, eyy - 13, ex + 14 * sq, eyy + 12, '#FBFBF7', lwMid * 1.05);
      drawCircle(ctx, ex + pxOff, eyy + pyOff, eyes === 'shock' ? 3.8 : 5.2, irisCol);
      drawCircle(ctx, ex - 2 * sq + pxOff * 0.5, eyy - 2.4, 1.9, '#FFFFFF');
      drawLine(ctx, ex - 14.5 * sq, eyy - 10, ex + 14.5 * sq, eyy - 10, lwMid * 1.2, INK);
    } else if (eyes === 'sparkle') {
      drawOval(ctx, ex - 13 * sq, eyy - 12, ex + 13 * sq, eyy + 12, '#FBFBF7', lwMid * 1.05);
      drawCircle(ctx, ex + pxOff * 0.5, eyy, 7 * sq, irisCol);
      drawCircle(ctx, ex - 1.8, eyy - 3, 3.1, '#FFFFFF');
      drawCircle(ctx, ex + 2.4, eyy + 2.2, 1.7, '#FFFFFF');
    } else if (eyes === 'half' || eyes === 'squint' || eyes === 'glare') {
      const topOff = eyes === 'half' ? -3.2 : -4.8;
      ctx.beginPath();
      ctx.moveTo(ex - 12.5 * sq, eyy + topOff);
      ctx.lineTo(ex + 12.5 * sq, eyy + topOff);
      ctx.quadraticCurveTo(ex + 10 * sq, eyy + 7.5, ex, eyy + 7.5);
      ctx.quadraticCurveTo(ex - 10 * sq, eyy + 7.5, ex - 12.5 * sq, eyy + topOff);
      ctx.closePath();
      ctx.fillStyle = '#FBFBF7';
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawOval(ctx, ex - 5.2 * sq + pxOff * 0.5, eyy - 5.5, ex + 5.2 * sq + pxOff * 0.5, eyy + 6.5, irisCol);
      drawCircle(ctx, ex + pxOff * 0.5, eyy + 1, 2.3 * sq, INK);
      drawCircle(ctx, ex - 1.6 * sq + pxOff * 0.4, eyy - 1.2, 1.6, '#FFFFFF');
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lwThin * 1.1;
      ctx.stroke();
      drawLine(ctx, ex - 13.5 * sq, eyy + topOff, ex + 13.5 * sq, eyy + topOff, lwMid * 1.4, INK);
    } else {
      // Natural realistic dark eye with subtle female lash flick
      ctx.beginPath();
      ctx.moveTo(ex - 11.2 * sq, eyy - 4.2);
      ctx.quadraticCurveTo(ex, eyy - 9.2, ex + 11.2 * sq, eyy - 4.2);
      ctx.quadraticCurveTo(ex + 9 * sq, eyy + 7.2, ex, eyy + 7.2);
      ctx.quadraticCurveTo(ex - 9 * sq, eyy + 7.2, ex - 11.2 * sq, eyy - 4.2);
      ctx.closePath();
      ctx.fillStyle = '#FBFBF7';
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawOval(ctx, ex - 4.9 * sq + pxOff * 0.5, eyy - 5.8 + pyOff * 0.4, ex + 4.9 * sq + pxOff * 0.5, eyy + 6.2 + pyOff * 0.4, irisCol);
      drawCircle(ctx, ex + pxOff * 0.5, eyy + 0.4 + pyOff * 0.3, 2.3 * sq, INK);
      drawCircle(ctx, ex - 1.4 * sq + pxOff * 0.4, eyy - 2.0, 1.5, '#FFFFFF');
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lwThin * 1.05;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex - 11.8 * sq, eyy - 4.0);
      ctx.quadraticCurveTo(ex, eyy - 9.5, ex + 11.8 * sq, eyy - 4.0);
      if (isFemale) {
        const lashSide = ex0 < 0 ? -1 : 1;
        ctx.moveTo(ex + lashSide * 10.5 * sq, eyy - 4.2);
        ctx.lineTo(ex + lashSide * 14.5 * sq, eyy - 6.8);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = lwMid * (isFemale ? 1.45 : 1.25);
      ctx.stroke();
    }

    // Brows
    const by = eyy - 21.5 - brow * 7.5;
    if (eyes === 'deadpan') {
      drawLine(ctx, ex - 8 * sq, by + 3.5, ex + 8 * sq, by + 3.5, lwMid * 0.85, INK);
    } else {
      const yL = by + (inner < 0 ? browTilt * 6.8 : -browTilt * 6.8);
      const yR = by + (inner > 0 ? browTilt * 6.8 : -browTilt * 6.8);
      drawLine(ctx, ex - 12 * sq, yL, ex + 12 * sq, yR, lwMid * 1.22, autoInk(spec.hairCol));
    }
  }

  // Glasses (tortoiseshell round for Mr. Joj Sir, rectangular for students)
  if (spec.glasses === 'tortoise') {
    for (const ex0 of [-25.5, 25.5]) {
      const ex = ex0 + fx;
      const far = (yawV > 0 && ex0 > 0) || (yawV < 0 && ex0 < 0);
      const sq = far ? Math.cos(Math.abs(yawV) * 0.65) : 1;
      drawOval(ctx, ex - 18 * sq, eyy - 15, ex + 18 * sq, eyy + 15, 'rgba(225,240,255,0.22)', lwMid * 1.15, '#593A22');
      drawLine(ctx, ex - 11 * sq, eyy - 7, ex - 4 * sq, eyy + 6, lwThin, 'rgba(255,255,255,0.75)');
    }
    drawLine(ctx, fx - 7.5, eyy - 2, fx + 7.5, eyy - 2, lwMid, '#593A22');
  } else if (spec.glasses === 'rect') {
    for (const ex0 of [-25.5, 25.5]) {
      const ex = ex0 + fx;
      const far = (yawV > 0 && ex0 > 0) || (yawV < 0 && ex0 < 0);
      const sq = far ? Math.cos(Math.abs(yawV) * 0.65) : 1;
      drawRoundedBox(ctx, ex - 19 * sq, eyy - 12, ex + 19 * sq, eyy + 12, 'rgba(225,240,255,0.24)', lwMid, 3, '#222838');
      drawLine(ctx, ex - 12 * sq, eyy - 7, ex - 3 * sq, eyy + 7, lwThin, 'rgba(255,255,255,0.72)');
    }
    drawLine(ctx, fx - 7, eyy - 2, fx + 7, eyy - 2, lwMid, '#222838');
  }

  // Minimal angled anime nose shadow
  const mx = yawV * 28;
  const my = 39 + pitchPx;
  const nyNose = 12 + pitchPx * 0.9;
  const ndir = yawV >= 0 ? 1 : -1;
  makePoly(ctx, [
    [mx + ndir * 0.5, nyNose - 8],
    [mx + ndir * (4 + Math.abs(yawV) * 4), nyNose + 5],
    [mx - ndir * 2, nyNose + 6.5],
  ]);
  ctx.fillStyle = spec.skinD;
  ctx.fill();
  drawLine(ctx, mx + ndir * 1.6, nyNose - 5.5, mx + ndir * (3.9 + Math.abs(yawV) * 3.6), nyNose + 4.8, lwThin, skinInk);

  // 5) Mouth
  const code = mouthShape?.toUpperCase() || null;
  if (code && ['B', 'C', 'D', 'E', 'F'].includes(code)) {
    const isAngry = mouthMood === 'angry' || mouthMood === 'scolding';
    const mw = code === 'D' ? 20 : code === 'C' ? 16 : code === 'E' || code === 'F' ? 9.5 : 13;
    const mh = code === 'D' ? 20 : code === 'C' ? 14 : code === 'E' || code === 'F' ? 9 : 8.5;
    drawRoundedBox(ctx, mx - mw, my - (isAngry ? 4 : 3), mx + mw, my + mh, '#52141A', lwMid, Math.min(mw, 9), skinInk);
    ctx.save();
    roundRectPath(ctx, mx - mw, my - (isAngry ? 4 : 3), mx + mw, my + mh, Math.min(mw, 9));
    ctx.clip();
    ctx.fillStyle = '#FAFAF4';
    ctx.fillRect(mx - mw, my - 6, mw * 2, 7.5);
    drawOval(ctx, mx - mw * 0.55, my + mh * 0.42, mx + mw * 0.55, my + mh + 5, '#D05860');
    ctx.restore();
    drawRoundedBox(ctx, mx - mw, my - (isAngry ? 4 : 3), mx + mw, my + mh, null, lwMid, Math.min(mw, 9), skinInk);
  } else if (mouth === 'smile') {
    ctx.beginPath();
    ctx.moveTo(mx - 14.5, my - 1);
    ctx.quadraticCurveTo(mx, my + 10, mx + 14.5, my - 1);
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = lwMid * 1.12;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (mouth === 'smirk') {
    const d = yawV >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(mx - 13 * d, my + 2.5);
    ctx.quadraticCurveTo(mx + 3.5 * d, my + 9, mx + 19 * d, my - 6.5);
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = lwMid * 1.18;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (mouth === 'frown' || mouth === 'scowl') {
    ctx.beginPath();
    ctx.moveTo(mx - 15, my + 7);
    ctx.quadraticCurveTo(mx, my - 6, mx + 15, my + 7);
    ctx.strokeStyle = skinInk;
    ctx.lineWidth = lwMid * 1.18;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (mouth === 'grit') {
    drawRoundedBox(ctx, mx - 16, my - 4.5, mx + 16, my + 8.5, '#FAFAF4', lwMid, 4, skinInk);
    drawLine(ctx, mx - 14, my + 2, mx + 14, my + 2, lwThin * 1.1, skinInk);
    for (const tx of [-7, 0, 7]) drawLine(ctx, mx + tx, my - 3.5, mx + tx, my + 7.5, lwThin, skinInk);
  } else {
    drawLine(ctx, mx - 12.5, my + 2, mx + 12.5, my + 2, lwMid * 1.12, skinInk);
  }

  // 6) Front hair with cel shadow, jagged specular ribbon & sunlit rim stripe
  ctx.save();
  ctx.translate(yawV * 7.5, pitchPx * 1.1);
  traceFrontHairPath(ctx, spec, R, yawV * 0.72, wind);
  ctx.fillStyle = spec.hairCol;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Hard dark cel shadow half
  ctx.fillStyle = rgba(spec.hairD, 0.88);
  if (light < 0) ctx.fillRect(rx * 0.25, -R - 60, rx, R * 2.2);
  else ctx.fillRect(-rx * 1.25, -R - 60, rx, R * 2.2);

  // Graphic sunlit rim stripe
  ctx.fillStyle = resolveRimColor(spec.hairCol, rim, 0.72, 0.88);
  if (light < 0) ctx.fillRect(-rx - 4, -R - 30, Math.min(rimW, 7.5), R * 1.6);
  else ctx.fillRect(rx - Math.min(rimW, 7.5) + 4, -R - 30, Math.min(rimW, 7.5), R * 1.6);

  // Jagged anime hair specular ribbon
  const shX = -light * 7;
  const by = -R * 0.56;
  makePoly(ctx, [
    [-rx * 0.72 + shX, by + 9],
    [-rx * 0.42 + shX, by - 4],
    [-rx * 0.3 + shX, by + 5.5],
    [-rx * 0.06 + shX, by - 7.5],
    [rx * 0.14 + shX, by + 3.5],
    [rx * 0.44 + shX, by - 4.5],
    [rx * 0.68 + shX, by + 8.5],
    [rx * 0.62 + shX, by + 18],
    [rx * 0.38 + shX, by + 7.5],
    [rx * 0.14 + shX, by + 14.5],
    [-rx * 0.08 + shX, by + 5.5],
    [-rx * 0.3 + shX, by + 16],
    [-rx * 0.46 + shX, by + 8],
    [-rx * 0.69 + shX, by + 18],
  ]);
  ctx.fillStyle = rgba(spec.hairHi, 0.65);
  ctx.fill();

  // Mr. Joj Sir silver temple streaks
  if (spec.hairFront === 'joj_gentleman') {
    makePoly(ctx, [
      [-rx + 4, -22],
      [-rx + 18, -56],
      [-rx + 28, -52],
      [-rx + 14, -14],
    ]);
    ctx.fillStyle = '#E6EAF2';
    ctx.fill();
    makePoly(ctx, [
      [rx - 4, -22],
      [rx - 18, -56],
      [rx - 28, -52],
      [rx - 14, -14],
    ]);
    ctx.fillStyle = '#CBD2DF';
    ctx.fill();
  }
  ctx.restore();

  traceFrontHairPath(ctx, spec, R, yawV * 0.72, wind);
  ctx.strokeStyle = autoInk(spec.hairCol);
  ctx.lineWidth = lwOuter;
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (spec.accessory === 'pencil') {
    ctx.save();
    ctx.translate(rx - 6, -12);
    ctx.rotate(0.55);
    drawRoundedBox(ctx, -4, -36, 4, 24, PALETTE.GOLD, lwThin * 1.2, 1.5, autoInk(PALETTE.GOLD));
    ctx.restore();
  }
  ctx.restore();

  // 7) Comedy & Dramatic Overlays (sparkle, anger vein, sweatdrop)
  if (sparkle > 0) {
    const k = pop(Math.min(sparkle, 1));
    const sx = mx + 24 * (yawV >= 0 ? 1 : -1);
    const sy = my - 8;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 8; i++) {
      const r = (i % 2 === 0 ? 18 : 4.5) * k;
      const a = (i * Math.PI) / 4;
      pts.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
    }
    makePoly(ctx, pts);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }
  if (vein > 0) {
    const vDir = veinSide ?? (yawV > 0 ? -1 : 1);
    drawAngerVein(ctx, vDir * 38, -40, 0.95, vein, lwMid);
  }
  if (sweat >= 0) {
    const sd = yawV > 0 ? -1 : 1;
    drawSweatdrop(ctx, sd * 54, -48, 0.95, sweat, lwMid);
  }

  ctx.restore(); // end head

  // Front arms
  for (const [idx, side] of frontArms) {
    drawSingleArm(idx, side, true);
  }

  ctx.restore(); // end char
}

// ---------------------------------------------------------------------------
// Classroom Props & Procedural Cel-Shaded Backdrops (Exact `scenes_2fd5eaba.py`)
// ---------------------------------------------------------------------------
export function drawFloorShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  s = 1,
  rx = 135,
  ry = 20,
  alpha = 0.33,
) {
  drawOval(ctx, x - rx * s, feetY - ry * 0.5 * s, x + rx * s, feetY + ry * 1.1 * s, `rgba(25, 16, 8, ${alpha})`);
}

export function drawChairBack(ctx: CanvasRenderingContext2D, x: number, feetY: number, s = 1) {
  const lw = clamp(3.6 * Math.min(s, 1.15), 2.2, 4.2);
  const cw = 98 * s;
  const seatY = feetY - 122 * s;
  const backTop = feetY - 315 * s;
  const backBot = feetY - 210 * s;
  const woodInk = autoInk('#B88452');

  for (const sx of [-1, 1]) {
    const px = x + sx * (cw - 14 * s);
    drawLine(ctx, px, backTop + 14 * s, px, feetY + 2 * s, lw * 1.1, '#4E5462');
  }
  drawRoundedBox(ctx, x - cw, seatY, x + cw, seatY + 22 * s, '#9E6D40', lw * 0.85, 6 * s, woodInk);
  drawRoundedBox(ctx, x - cw - 6 * s, backTop, x + cw + 6 * s, backBot, '#B88452', lw, 12 * s, woodInk);
  drawRoundedBox(ctx, x - cw + 4 * s, backBot - 22 * s, x + cw - 4 * s, backBot - 4 * s, '#96663A', 0, 4 * s);
  drawLine(ctx, x - cw + 14 * s, backTop + 22 * s, x + cw - 14 * s, backTop + 22 * s, lw * 0.42, '#D29F6C');
}

export function drawDesk(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  s = 1,
  opts: { notebook?: boolean; cracked?: boolean } = {},
) {
  const topY = feetY - 190 * s;
  const halfW = 132 * s;
  const lw = clamp(3.6 * Math.min(s, 1.15), 2.2, 4.2);
  const woodInk = autoInk('#C2925A');
  const legTop = topY + 42 * s;

  for (const sx of [-1, 1]) {
    const lx = x + sx * (halfW - 18 * s);
    drawLine(ctx, lx, legTop, lx, feetY + 6 * s, lw * 1.15, '#505664');
  }
  drawRoundedBox(ctx, x - halfW + 12 * s, topY + 20 * s, x + halfW - 12 * s, topY + 56 * s, '#9E7142', lw * 0.72, 0, woodInk);
  drawRoundedBox(ctx, x - halfW + 12 * s, topY + 20 * s, x + halfW - 12 * s, topY + 34 * s, '#7D562E', 0, 0);
  drawRoundedBox(ctx, x - halfW, topY, x + halfW, topY + 24 * s, '#DAB07A', lw, 5 * s, woodInk);
  drawRoundedBox(ctx, x - halfW + 2 * s, topY + 15 * s, x + halfW - 2 * s, topY + 23 * s, '#BD8E56', 0, 0);
  drawLine(ctx, x - halfW + 18 * s, topY + 8 * s, x + halfW - 24 * s, topY + 8 * s, lw * 0.32, 'rgba(166,118,66,0.65)');
  if (opts.notebook) {
    drawRoundedBox(ctx, x - 52 * s, topY - 8 * s, x + 48 * s, topY + 4 * s, '#F8F5EC', lw * 0.62, 2, autoInk('#F8F5EC'));
    drawLine(ctx, x - 2 * s, topY - 8 * s, x - 2 * s, topY + 4 * s, lw * 0.42, '#9BA8BD');
  }
  if (opts.cracked) {
    makePoly(
      ctx,
      [
        [x - 10 * s, topY + 4 * s],
        [x - 42 * s, topY + 16 * s],
        [x - 74 * s, topY + 2 * s],
      ],
      false,
    );
    ctx.strokeStyle = woodInk;
    ctx.lineWidth = lw * 0.68;
    ctx.stroke();
  }
}

export function drawPodium(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  s = 1,
  opts: { briefcase?: boolean; coffee?: boolean; chalkBounce?: number; ruler?: boolean } = {},
) {
  const lw = clamp(3.8 * Math.min(s, 1.15), 2.6, 4.4);
  const pw = 158 * s;
  const ph = 310 * s;
  const topY = baseY - ph;
  const woodInk = autoInk('#8A5A32');

  drawFloorShadow(ctx, x, baseY + 4 * s, s, pw * 1.05, 22, 0.28);
  drawRoundedBox(ctx, x - pw * 0.78, topY + 28 * s, x + pw * 0.78, baseY, '#82542E', lw, 0, woodInk);
  drawRoundedBox(ctx, x - pw * 0.78, topY + 28 * s, x + pw * 0.78, topY + 52 * s, '#5E3A1C', 0, 0);
  drawRoundedBox(ctx, x - pw * 0.62, topY + 56 * s, x + pw * 0.62, baseY - 32 * s, '#966439', lw * 0.65, 0, woodInk);
  drawRoundedBox(ctx, x + pw * 0.14, topY + 56 * s, x + pw * 0.62, baseY - 32 * s, '#7A4F2B', 0, 0);
  drawRoundedBox(ctx, x - pw, topY, x + pw, topY + 34 * s, '#BC8654', lw, 6 * s, woodInk);
  drawRoundedBox(ctx, x - pw + 4 * s, topY + 22 * s, x + pw - 4 * s, topY + 33 * s, '#966438', 0, 0);
  drawLine(ctx, x - pw + 18 * s, topY + 12 * s, x + pw - 18 * s, topY + 12 * s, lw * 0.35, 'rgba(214,162,112,0.75)');

  const by = opts.chalkBounce && opts.chalkBounce > 0 ? -Math.abs(Math.sin(opts.chalkBounce * Math.PI * 2.5)) * 42 * s : 0;
  drawRoundedBox(ctx, x - 95 * s, topY - 10 * s + by, x - 52 * s, topY + by, '#FAF8F2', lw * 0.45, 2, autoInk('#FAF8F2'));
  drawRoundedBox(ctx, x - 44 * s, topY - 10 * s + by * 0.7, x - 12 * s, topY + by * 0.7, '#FFE87A', lw * 0.45, 2, autoInk('#FFE87A'));

  if (opts.ruler) {
    drawRoundedBox(ctx, x + 12 * s, topY - 14 * s + by * 0.5, x + 122 * s, topY + by * 0.5, '#D8B178', lw * 0.6, 2, autoInk('#D8B178'));
  }
  if (opts.briefcase) {
    const bInk = autoInk('#4A3224');
    drawRoundedBox(ctx, x - 26 * s, topY - 76 * s, x + 110 * s, topY, '#4A3224', lw * 0.85, 8 * s, bInk);
    drawRoundedBox(ctx, x + 16 * s, topY - 94 * s, x + 68 * s, topY - 76 * s, '#322218', lw * 0.75, 4 * s, bInk);
    drawRoundedBox(ctx, x + 30 * s, topY - 52 * s, x + 54 * s, topY - 34 * s, PALETTE.GOLD, lw * 0.55, 2 * s, autoInk(PALETTE.GOLD));
  }
  if (opts.coffee) {
    const cxC = x - 114 * s;
    const cyC = topY - 22 * s;
    drawRoundedBox(ctx, cxC - 15 * s, cyC - 22 * s, cxC + 15 * s, topY + 1 * s, '#C8A068', lw * 0.65, 4 * s, autoInk('#C8A068'));
    drawRoundedBox(ctx, cxC - 15 * s, cyC - 9 * s, cxC + 15 * s, cyC + 7 * s, '#3B2820', 0, 0);
  }
}

export function drawPlasterWall(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  topHex = '#F4ECDA',
  botHex = '#DFD1B2',
) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, topHex);
  g.addColorStop(1, botHex);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = 'rgba(202, 184, 146, 0.14)';
  for (let i = 0; i < 18; i++) {
    const px = x0 + ((i * 197) % Math.max(x1 - x0, 1));
    const py = y0 + ((i * 143) % Math.max(y1 - y0, 1));
    ctx.beginPath();
    ctx.ellipse(px, py, 75 + (i % 4) * 24, 24 + (i % 3) * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawWainscoting(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  lw = LW,
) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#CFA472');
  g.addColorStop(1, '#9C6E3E');
  drawRoundedBox(ctx, x0, y0, x1, y1, g, lw, 0, INK);
  drawLine(ctx, x0, y0 + 12, x1, y0 + 12, lw * 0.55, 'rgba(229,189,140,0.75)');
  for (let px = x0 + 70; px < x1; px += 95) {
    drawLine(ctx, px, y0 + 14, px, y1 - 6, 2.4, 'rgba(124,84,44,0.55)');
  }
}

export function drawWoodFloor(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#D4AC7A');
  g.addColorStop(1, '#966C40');
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  drawLine(ctx, x0, y0, x1, y0, LW, INK);
  let py = y0 + 55;
  let step = 62;
  let idx = 0;
  while (py < y1) {
    drawLine(ctx, x0, py, x1, py, 2.6, 'rgba(133,96,56,0.55)');
    for (let jx = x0 + (idx % 3) * 140; jx < x1; jx += 320) {
      drawLine(ctx, jx, py - step * 0.8, jx - 28, py, 2, 'rgba(124,88,50,0.38)');
    }
    py += step;
    step *= 1.18;
    idx++;
  }
}

export function drawChalkboardDetailed(
  ctx: CanvasRenderingContext2D,
  bx0: number,
  by0: number,
  bx1: number,
  by1: number,
  chalkLines: string[] = [],
) {
  const fg = ctx.createLinearGradient(0, by0 - 20, 0, by1 + 26);
  fg.addColorStop(0, '#8C5C34');
  fg.addColorStop(1, '#5E3B1E');
  drawRoundedBox(ctx, bx0 - 20, by0 - 20, bx1 + 20, by1 + 26, fg, LW, 8, INK);

  const bg = ctx.createLinearGradient(bx0, by0, bx1, by1);
  bg.addColorStop(0, '#2E614B');
  bg.addColorStop(0.55, '#1F4636');
  bg.addColorStop(1, '#285541');
  drawRoundedBox(ctx, bx0, by0, bx1, by1, bg, LW, 0, INK);

  // Subtle chalk smudge ovals
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx0, by0, bx1 - bx0, by1 - by0);
  ctx.clip();
  for (const [cx, cy, rx, ry, a] of [
    [bx0 + 210, by0 + 180, 170, 85, 0.08],
    [bx0 + 480, by0 + 290, 230, 110, 0.09],
    [bx1 - 220, by0 + 210, 160, 75, 0.07],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fill();
  }
  for (let gx = bx0 + 120; gx < bx1; gx += 160) {
    drawLine(ctx, gx, by0, gx, by1, 1.5, 'rgba(23,54,41,0.35)');
  }
  chalkLines.forEach((txt, i) => {
    drawLabel(ctx, txt, bx0 + 62, by0 + 120 + i * 94, i === 0 ? 54 : 42, 'rgba(246, 244, 234, 0.88)', {
      font: '"Caveat Brush", "Kalam", cursive',
      skew: -0.05,
    });
  });
  ctx.restore();

  drawRoundedBox(ctx, bx0 - 12, by1 + 2, bx1 + 12, by1 + 26, '#96663D', LW * 0.8, 0, INK);
  drawRoundedBox(ctx, bx0 + 92, by1 - 14, bx0 + 177, by1 + 4, '#3A3A46', LW * 0.6, 0, INK);
  drawRoundedBox(ctx, bx0 + 92, by1 - 24, bx0 + 177, by1 - 12, '#D8893E', LW * 0.5, 0, INK);
}

export function drawScorchCrater(ctx: CanvasRenderingContext2D, hx: number, hy: number, hr: number) {
  const outer: Array<[number, number]> = [];
  const inner: Array<[number, number]> = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const jag = 1 + (i % 2 === 0 ? 0.24 : -0.16) + 0.1 * Math.sin(i * 3.1);
    outer.push([hx + Math.cos(ang) * hr * 1.32 * jag, hy + Math.sin(ang) * hr * 0.66 * jag]);
    inner.push([hx + Math.cos(ang) * hr * 0.88 * jag, hy + Math.sin(ang) * hr * 0.42 * jag]);
  }
  makePoly(ctx, outer);
  ctx.fillStyle = '#8C857A';
  ctx.fill();
  ctx.strokeStyle = autoInk('#8C857A');
  ctx.lineWidth = LW * 0.8;
  ctx.stroke();
  makePoly(ctx, inner);
  ctx.fillStyle = '#1C1B24';
  ctx.fill();
}

export function drawBgCorridor(ctx: CanvasRenderingContext2D) {
  drawPlasterWall(ctx, -200, -200, STAGE_W + 200, STAGE_H + 200, '#EFE6D0', '#D6C7A7');
  drawRoundedBox(ctx, -150, -100, STAGE_W + 150, 390, '#D9D0BA', LW, 0, INK);
  drawRoundedBox(ctx, -80, 390, 220, 1280, '#C7BDA9', LW, 0, INK);
  for (const wy of [440, 740, 1020]) {
    const wg = ctx.createLinearGradient(0, wy, 0, wy + 250);
    wg.addColorStop(0, '#FFF8DC');
    wg.addColorStop(1, '#FCE2A6');
    drawRoundedBox(ctx, -40, wy, 175, wy + 250, wg, LW * 0.8, 0, INK);
    drawLine(ctx, 65, wy, 65, wy + 250, 4.5, '#6D543B');
  }
  drawWainscoting(ctx, 220, 1060, STAGE_W + 200, 1340, LW);
  ctx.fillStyle = '#B8A88A';
  ctx.fillRect(-200, 1340, STAGE_W + 400, STAGE_H - 1140);
  drawLine(ctx, -200, 1340, STAGE_W + 200, 1340, LW, INK);
  for (let i = -2; i < 10; i++) {
    drawLine(ctx, 540 + i * 110, 1340, 540 + i * 260, STAGE_H + 120, 3, '#96856A');
  }
  drawRoundedBox(ctx, 450, 500, 985, 1340, '#6A472A', LW, 0, INK);
  drawRoundedBox(ctx, 585, 418, 850, 496, '#F7F3E6', LW * 0.85, 8, INK);
  drawLabel(ctx, 'ROOM 204', 718, 472, 42, INK_HEX, {
    font: '"Permanent Marker", sans-serif',
    align: 'center',
    skew: 0,
  });
  drawSunbeams(ctx, 40, 420, 2, 0.16);
}

export function drawBgFront(ctx: CanvasRenderingContext2D, chalkLines: string[] = ['F = m · a', '∑τ = 0', 'v² = u² + 2as']) {
  const fy = 1320;
  drawPlasterWall(ctx, -260, -240, STAGE_W + 260, fy, '#F4ECDA', '#DFD1B2');
  drawWainscoting(ctx, -260, 1110, STAGE_W + 260, fy, LW);
  drawRoundedBox(ctx, -260, -240, STAGE_W + 260, 300, '#DBD3BE', LW, 0, INK);
  drawScorchCrater(ctx, 290, 185, 52);
  drawScorchCrater(ctx, 790, 165, 44);
  drawWoodFloor(ctx, -260, fy, STAGE_W + 260, STAGE_H + 260);
  drawChalkboardDetailed(ctx, 118, 470, 962, 1040, chalkLines);
  drawCircle(ctx, STAGE_W / 2, 378, 52, '#FAF7EE', LW * 0.9, INK);
  drawLine(ctx, STAGE_W / 2, 378, STAGE_W / 2, 344, 4.5, INK);
  drawLine(ctx, STAGE_W / 2, 378, STAGE_W / 2 + 28, 388, 4.5, INK);
  drawRoundedBox(ctx, 134, 344, 355, 412, '#F7F3E6', LW * 0.75, 6, INK);
  drawLabel(ctx, 'ROOM 204', 245, 392, 36, INK_HEX, {
    font: '"Permanent Marker", sans-serif',
    align: 'center',
    skew: 0,
  });
  const wg = ctx.createLinearGradient(-180, 430, 74, 1110);
  wg.addColorStop(0, '#FFF6D2');
  wg.addColorStop(1, '#F7DA94');
  drawRoundedBox(ctx, -180, 430, 74, 1110, wg, LW, 0, INK);
  drawLine(ctx, -180, 770, 74, 770, LW, INK);
  drawSunbeams(ctx, -20, 420, 2, 0.14);
}

export function drawBgFrontOpen(ctx: CanvasRenderingContext2D, chalkLines: string[] = ['F = m · a', 'QUIET!']) {
  const fy = 1320;
  drawPlasterWall(ctx, -220, -220, STAGE_W + 220, fy, '#F4ECDA', '#DFD1B2');
  drawRoundedBox(ctx, -220, -220, STAGE_W + 220, 300, '#DBD3BE', LW, 0, INK);
  drawWainscoting(ctx, -220, 1110, 815, fy, LW);
  drawChalkboardDetailed(ctx, -20, 490, 740, 1025, chalkLines);
  drawRoundedBox(ctx, 18, 346, 228, 412, '#F7F3E6', LW * 0.75, 6, INK);
  drawLabel(ctx, 'ROOM 204', 123, 392, 35, INK_HEX, {
    font: '"Permanent Marker", sans-serif',
    align: 'center',
    skew: 0,
  });
  drawCircle(ctx, 380, 380, 50, '#FAF7EE', LW * 0.85, INK);
  drawLine(ctx, 380, 380, 380, 344, 4.5, INK);
  drawLine(ctx, 380, 380, 406, 390, 4.5, INK);
  drawRoundedBox(ctx, 815, 465, 1120, fy, '#6A472A', LW, 0, INK);
  const dg = ctx.createLinearGradient(0, 485, 0, fy);
  dg.addColorStop(0, '#FFF8DC');
  dg.addColorStop(1, '#E5D8BA');
  ctx.fillStyle = dg;
  ctx.fillRect(835, 485, 255, fy - 485);
  drawRoundedBox(ctx, 815, 480, 868, fy, '#9E6D43', LW * 0.85, 0, INK);
  drawWoodFloor(ctx, -220, fy, STAGE_W + 220, STAGE_H + 240);
  drawSunbeams(ctx, 880, -440, 2, 0.22);
}

export function drawBgSideWin(ctx: CanvasRenderingContext2D) {
  const fy = 1240;
  drawPlasterWall(ctx, -300, -240, STAGE_W + 300, fy, '#F4ECDA', '#DFD1B2');
  drawRoundedBox(ctx, -300, -240, STAGE_W + 300, 290, '#DBD3BE', LW, 0, INK);
  for (const wx of [60, 410, 760]) {
    const sg = ctx.createLinearGradient(0, 375, 0, 990);
    sg.addColorStop(0, '#8DC2F2');
    sg.addColorStop(1, '#FFE2A6');
    drawRoundedBox(ctx, wx, 375, wx + 290, 990, sg, LW, 0, '#6E4A2C');
    drawCircle(ctx, wx + 95, 545, 52, 'rgba(255,248,232,0.72)');
    drawCircle(ctx, wx + 150, 525, 66, 'rgba(255,248,232,0.72)');
    drawCircle(ctx, wx + 210, 550, 48, 'rgba(255,248,232,0.72)');
    drawLine(ctx, wx + 145, 375, wx + 145, 990, LW * 0.8, '#6E4A2C');
    drawLine(ctx, wx, 685, wx + 290, 685, LW * 0.8, '#6E4A2C');
  }
  drawRoundedBox(ctx, -300, 990, STAGE_W + 300, 1022, '#B88958', LW, 0, INK);
  drawWainscoting(ctx, -300, 1022, STAGE_W + 300, fy, LW);
  drawWoodFloor(ctx, -300, fy, STAGE_W + 300, STAGE_H + 280);
  drawSunbeams(ctx, 160, 180, 3, 0.16);
}

export function drawBgCenterSouth(ctx: CanvasRenderingContext2D) {
  const fy = 1220;
  drawPlasterWall(ctx, -280, -240, STAGE_W + 280, fy, '#F4ECDA', '#DFD1B2');
  drawRoundedBox(ctx, -280, -240, STAGE_W + 280, 285, '#DBD3BE', LW, 0, INK);
  drawRoundedBox(ctx, -280, 990, STAGE_W + 280, fy, '#A6784B', LW, 0, INK);
  for (let kx = 60; kx < 960; kx += 130) {
    drawRoundedBox(ctx, kx, 1018, kx + 112, fy - 24, '#8A5E36', LW * 0.65, 0, INK);
  }
  drawRoundedBox(ctx, 190, 470, 890, 860, '#8C5C34', LW, 6, INK);
  drawRoundedBox(ctx, 210, 490, 870, 840, '#C99B63', LW * 0.75, 0, INK);
  for (const [px, py, cp] of [
    [260, 530, '#FAF6EA'],
    [455, 560, '#FFF2C2'],
    [650, 525, '#E8F4FA'],
    [360, 680, '#FAF6EA'],
  ] as Array<[number, number, string]>) {
    drawRoundedBox(ctx, px, py, px + 135, py + 105, cp, LW * 0.55, 0, INK);
  }
  drawWoodFloor(ctx, -280, fy, STAGE_W + 280, STAGE_H + 280);
  drawSunbeams(ctx, 940, -460, 2, 0.14);
}
