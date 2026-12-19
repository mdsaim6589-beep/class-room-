import { EnvironmentMode } from '../types/classroom';

/**
 * Exact world-space geometry of the Room 204 front chalkboard (matches `bangladeshiRoom.ts`).
 */
export const BLACKBOARD_WORLD = {
  centerX: -0.2,
  centerY: 1.9,
  faceZ: 0.078,
  width: 4.65,
  height: 1.78,
  canvasWidth: 1024,
  canvasHeight: 440,
} as const;

export interface ChalkTextLine {
  kind: 'text';
  text: string;
  x: number; // canvas px
  y: number; // canvas px (baseline)
  font: string;
  color: string;
  charWidthPx: number;
  weight: number; // relative duration weight
}

export interface ChalkSegmentStroke {
  kind: 'polyline';
  points: Array<[number, number]>; // canvas px
  color: string;
  lineWidth: number;
  weight: number;
}

export type ChalkElement = ChalkTextLine | ChalkSegmentStroke;

export interface ChalkWritingState {
  /** Normalized drawn chalk completion across the lesson strokes [0..1] (for painting board canvas). */
  progress: number;
  /** Normalized continuous position along the write+move lesson timeline [0..1). */
  timelineProgress: number;
  /** True while the chalk tip is actively touching and drawing on the slate (false while stepping to next line). */
  isDrawing: boolean;
  /** Current chalk tip in canvas pixels. */
  canvasX: number;
  canvasY: number;
  /** Current chalk tip in 3D world meters (right on the chalkboard surface). */
  worldX: number;
  worldY: number;
  worldZ: number;
  /** Smooth continuous teacher standing X so their right hand reaches the chalk naturally with zero teleports. */
  standX: number;
  /** Instantaneous horizontal sidestep speed along the board in m/s (for gentle foot stepping). */
  standSpeedMps: number;
}

export const THIORY_CHALK_ELEMENTS: readonly ChalkElement[] = [
  {
    kind: 'text',
    text: 'CHAPTER 3: LAWS OF MOTION',
    x: 46,
    y: 126,
    font: 'bold 27px monospace',
    color: '#FFF9E8',
    charWidthPx: 16.4,
    weight: 1.4,
  },
  {
    kind: 'text',
    text: '1.  F = m · a',
    x: 48,
    y: 178,
    font: '25px monospace',
    color: 'rgba(248, 251, 245, 0.96)',
    charWidthPx: 15.0,
    weight: 0.9,
  },
  {
    kind: 'text',
    text: '2.  v = u + a·t',
    x: 48,
    y: 220,
    font: '25px monospace',
    color: 'rgba(248, 251, 245, 0.96)',
    charWidthPx: 15.0,
    weight: 1.0,
  },
  {
    kind: 'text',
    text: '3.  s = u·t + ½·a·t²',
    x: 48,
    y: 262,
    font: '25px monospace',
    color: 'rgba(248, 251, 245, 0.96)',
    charWidthPx: 15.0,
    weight: 1.25,
  },
  {
    kind: 'text',
    text: '4.  f_k = μ_k · N',
    x: 48,
    y: 306,
    font: '25px monospace',
    color: '#FFE8A8',
    charWidthPx: 15.0,
    weight: 1.1,
  },
  // Inclined plane triangle
  {
    kind: 'polyline',
    points: [
      [620, 326],
      [938, 326],
      [938, 162],
      [620, 326],
    ],
    color: 'rgba(248, 250, 244, 0.94)',
    lineWidth: 3.4,
    weight: 1.1,
  },
  // Block resting on inclined plane
  {
    kind: 'polyline',
    points: [
      [778, 244],
      [826, 219],
      [809, 187],
      [761, 212],
      [778, 244],
    ],
    color: '#FFE499',
    lineWidth: 3.2,
    weight: 0.85,
  },
  // Gravity force vector (mg) downward
  {
    kind: 'polyline',
    points: [
      [795, 216],
      [795, 298],
      [786, 286],
      [795, 298],
      [804, 286],
    ],
    color: '#9ADBF5',
    lineWidth: 3.0,
    weight: 0.65,
  },
  {
    kind: 'text',
    text: 'mg',
    x: 806,
    y: 298,
    font: 'bold 21px monospace',
    color: '#9ADBF5',
    charWidthPx: 13.0,
    weight: 0.3,
  },
  {
    kind: 'text',
    text: 'θ',
    x: 676,
    y: 316,
    font: 'bold 22px monospace',
    color: '#FFE499',
    charWidthPx: 13.0,
    weight: 0.25,
  },
  {
    kind: 'text',
    text: 'Homework: Ex 3.1 – 3.5',
    x: 48,
    y: 366,
    font: 'bold 22px sans-serif',
    color: '#FFBFA8',
    charWidthPx: 12.6,
    weight: 0.9,
  },
];

export const JOJ_CHALK_ELEMENTS: readonly ChalkElement[] = [
  {
    kind: 'text',
    text: 'Chapter 4: Work, Power & Energy',
    x: 48,
    y: 136,
    font: 'italic bold 31px Georgia, serif',
    color: '#FFE8B0',
    charWidthPx: 16.5,
    weight: 1.5,
  },
  {
    kind: 'text',
    text: 'W = F · s · cos(θ)',
    x: 52,
    y: 196,
    font: '26px monospace',
    color: 'rgba(246, 250, 244, 0.96)',
    charWidthPx: 15.6,
    weight: 1.1,
  },
  {
    kind: 'text',
    text: 'P = W / t    (Watt)',
    x: 52,
    y: 244,
    font: '26px monospace',
    color: 'rgba(246, 250, 244, 0.96)',
    charWidthPx: 15.6,
    weight: 1.1,
  },
  {
    kind: 'text',
    text: 'KE = ½·m·v²   |   PE = m·g·h',
    x: 52,
    y: 294,
    font: '24px monospace',
    color: '#B8E4C8',
    charWidthPx: 14.5,
    weight: 1.35,
  },
  // Energy conservation box diagram
  {
    kind: 'polyline',
    points: [
      [700, 352],
      [948, 352],
      [948, 146],
      [700, 146],
      [700, 352],
    ],
    color: '#FFE8B0',
    lineWidth: 3.0,
    weight: 0.95,
  },
  {
    kind: 'polyline',
    points: [
      [736, 352],
      [736, 206],
      [796, 206],
      [796, 352],
    ],
    color: '#FFE8B0',
    lineWidth: 3.2,
    weight: 0.7,
  },
  {
    kind: 'polyline',
    points: [
      [836, 352],
      [836, 248],
      [896, 248],
      [896, 352],
    ],
    color: '#9ADBF5',
    lineWidth: 3.2,
    weight: 0.65,
  },
  {
    kind: 'text',
    text: 'PE + KE = Const',
    x: 726,
    y: 178,
    font: 'bold 19px monospace',
    color: '#FFE8B0',
    charWidthPx: 11.8,
    weight: 0.8,
  },
  {
    kind: 'text',
    text: '"Wisdom needs calm focus."',
    x: 52,
    y: 362,
    font: 'italic 23px Georgia, serif',
    color: '#E8F3E8',
    charWidthPx: 12.2,
    weight: 1.1,
  },
];

export function getChalkElementsForEnv(env: EnvironmentMode): readonly ChalkElement[] {
  return env === 'joj' ? JOJ_CHALK_ELEMENTS : THIORY_CHALK_ELEMENTS;
}

/**
 * Converts a blackboard canvas pixel (cx, cy) into exact 3D world meters on the chalkboard face.
 */
export function boardCanvasToWorld(cx: number, cy: number): [number, number, number] {
  const u = cx / BLACKBOARD_WORLD.canvasWidth;
  const v = cy / BLACKBOARD_WORLD.canvasHeight;
  const worldX = BLACKBOARD_WORLD.centerX + (u - 0.5) * BLACKBOARD_WORLD.width;
  const worldY = BLACKBOARD_WORLD.centerY + (0.5 - v) * BLACKBOARD_WORLD.height;
  const worldZ = BLACKBOARD_WORLD.faceZ + 0.014;
  return [worldX, worldY, worldZ];
}

function samplePolyline(
  points: Array<[number, number]>,
  u: number,
): [number, number] {
  if (points.length === 0) return [512, 220];
  if (points.length === 1 || u <= 0) return points[0];
  if (u >= 1) return points[points.length - 1];

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segLens.push(d);
    totalLen += d;
  }
  if (totalLen <= 1e-4) return points[0];

  let target = u * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const f = segLens[i] > 1e-4 ? Math.max(0, Math.min(1, target / segLens[i])) : 1;
      return [
        points[i][0] + (points[i + 1][0] - points[i][0]) * f,
        points[i][1] + (points[i + 1][1] - points[i][1]) * f,
      ];
    }
    target -= segLens[i];
  }
  return points[points.length - 1];
}

function easeInOutCubic(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInOutCubicDeriv(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t < 0.5 ? 12 * t * t : 12 * (1 - t) * (1 - t);
}

function elementStartCanvas(el: ChalkElement): [number, number] {
  if (el.kind === 'text') return [el.x, el.y - 9];
  return el.points[0] ?? [512, 220];
}

function elementEndCanvas(el: ChalkElement): [number, number] {
  if (el.kind === 'text') return [el.x + el.text.length * el.charWidthPx, el.y - 9];
  return el.points[el.points.length - 1] ?? [512, 220];
}

function canvasXToStandX(canvasX: number): number {
  const [worldX] = boardCanvasToWorld(canvasX, 200);
  // Teacher stands slightly to the left of their right chalk hand so their arm reaches naturally
  return Math.max(-2.15, Math.min(1.55, worldX - 0.34));
}

interface TimelineSegment {
  kind: 'write' | 'move';
  weight: number;
  elementIndex: number;
  drawWeightStart: number;
  drawWeightEnd: number;
  fromCanvas: [number, number];
  toCanvas: [number, number];
  fromStandX: number;
  toStandX: number;
}

const timelineCache = new Map<EnvironmentMode, {
  segments: TimelineSegment[];
  totalTimelineWeight: number;
  totalDrawWeight: number;
}>();

function getLessonTimeline(env: EnvironmentMode) {
  const cached = timelineCache.get(env);
  if (cached) return cached;

  const elements = getChalkElementsForEnv(env);
  const totalDrawWeight = elements.reduce((acc, el) => acc + el.weight, 0);
  const segments: TimelineSegment[] = [];
  let drawAccum = 0;

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const nextEl = elements[(i + 1) % elements.length];
    const startPt = elementStartCanvas(el);
    const endPt = elementEndCanvas(el);
    const nextStartPt = elementStartCanvas(nextEl);

    const startStandX = canvasXToStandX(startPt[0]);
    const endStandX = canvasXToStandX(endPt[0]);
    const nextStandX = canvasXToStandX(nextStartPt[0]);

    // 1. Slow, continuous writing segment for this line / stroke
    segments.push({
      kind: 'write',
      weight: el.weight,
      elementIndex: i,
      drawWeightStart: drawAccum,
      drawWeightEnd: drawAccum + el.weight,
      fromCanvas: startPt,
      toCanvas: endPt,
      fromStandX: startStandX,
      toStandX: endStandX,
    });
    drawAccum += el.weight;

    // 2. Smooth eased walk/carriage-return transition to the next line or diagram (including wrap N-1 -> 0!)
    const standDist = Math.abs(nextStandX - endStandX);
    // Proportional weight ensures walking speed along the board stays slow & calm (<= 0.55 m/s)
    const moveWeight = Math.max(0.28, standDist * 0.85);
    segments.push({
      kind: 'move',
      weight: moveWeight,
      elementIndex: i,
      drawWeightStart: drawAccum,
      drawWeightEnd: drawAccum,
      fromCanvas: endPt,
      toCanvas: nextStartPt,
      fromStandX: endStandX,
      toStandX: nextStandX,
    });
  }

  const totalTimelineWeight = segments.reduce((acc, s) => acc + s.weight, 0);
  const built = { segments, totalTimelineWeight, totalDrawWeight };
  timelineCache.set(env, built);
  return built;
}

export const FULL_BOARD_DURATION_SEC = 38.0;

/**
 * Computes exact live chalk tip position in both canvas px and 3D world meters
 * for a given normalized timeline position `timelineProgress ∈ [0, 1)`.
 * Includes smooth eased move transitions between lines & diagrams so the teacher NEVER teleports!
 */
export function evaluateChalkTip(
  env: EnvironmentMode,
  timelineProgress: number,
  isBoardActive: boolean,
  tSec = 0,
): ChalkWritingState {
  const elements = getChalkElementsForEnv(env);
  const { segments, totalTimelineWeight, totalDrawWeight } = getLessonTimeline(env);
  const wrapped = ((timelineProgress % 1) + 1) % 1;
  let targetW = wrapped * totalTimelineWeight;

  let canvasX = 120;
  let canvasY = 180;
  let standX = -1.4;
  let standSpeedMps = 0;
  let drawProgress = 0;
  let isDrawingNow = false;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (targetW <= seg.weight || i === segments.length - 1) {
      const localU = seg.weight > 0 ? Math.max(0, Math.min(1, targetW / seg.weight)) : 1;
      const segDurationSec = (seg.weight / totalTimelineWeight) * FULL_BOARD_DURATION_SEC;

      if (seg.kind === 'write') {
        const el = elements[seg.elementIndex];
        isDrawingNow = isBoardActive;
        const drawW = seg.drawWeightStart + (seg.drawWeightEnd - seg.drawWeightStart) * localU;
        drawProgress = Math.max(0.06, Math.min(1, drawW / Math.max(1e-4, totalDrawWeight)));

        if (el.kind === 'text') {
          const lineWidth = el.text.length * el.charWidthPx;
          canvasX = el.x + lineWidth * localU;
          const scribbleY = isDrawingNow ? Math.sin(tSec * 16) * 4.5 : 0;
          canvasY = el.y - 9 + scribbleY;
          standX = canvasXToStandX(canvasX);
          standSpeedMps = isBoardActive
            ? (seg.toStandX - seg.fromStandX) / Math.max(0.2, segDurationSec)
            : 0;
        } else {
          const [px, py] = samplePolyline(el.points, localU);
          canvasX = px;
          canvasY = py;
          // Smoothly track diagram horizontally without jerky back-and-forth
          const eased = easeInOutCubic(localU);
          standX = seg.fromStandX + (seg.toStandX - seg.fromStandX) * eased;
          standSpeedMps = isBoardActive
            ? ((seg.toStandX - seg.fromStandX) * easeInOutCubicDeriv(localU)) /
              Math.max(0.2, segDurationSec)
            : 0;
        }
      } else {
        // Smooth eased walk / hand lift between lines or over to diagram (ZERO teleport!)
        isDrawingNow = false;
        const eased = easeInOutCubic(localU);
        canvasX = seg.fromCanvas[0] + (seg.toCanvas[0] - seg.fromCanvas[0]) * eased;
        canvasY = seg.fromCanvas[1] + (seg.toCanvas[1] - seg.fromCanvas[1]) * eased;
        standX = seg.fromStandX + (seg.toStandX - seg.fromStandX) * eased;
        standSpeedMps = isBoardActive
          ? ((seg.toStandX - seg.fromStandX) * easeInOutCubicDeriv(localU)) /
            Math.max(0.2, segDurationSec)
          : 0;
        // During the wrap-around move after the final element, gently clear board only near end of move
        const isWrapMove = i === segments.length - 1;
        drawProgress = isWrapMove && localU > 0.85
          ? 0.06
          : Math.max(0.06, Math.min(1, seg.drawWeightStart / Math.max(1e-4, totalDrawWeight)));
      }
      break;
    }
    targetW -= seg.weight;
  }

  const [rawWorldX, rawWorldY, worldZ] = boardCanvasToWorld(canvasX, canvasY);
  // Clamp Y gently to natural ergonomic teacher reach height on the dais (1.20..2.14 m)
  const worldY = Math.max(1.20, Math.min(2.14, rawWorldY));

  return {
    progress: drawProgress,
    timelineProgress: wrapped,
    isDrawing: isDrawingNow,
    canvasX,
    canvasY,
    worldX: rawWorldX,
    worldY,
    worldZ,
    standX,
    standSpeedMps,
  };
}

/**
 * Computes calm, unhurried timeline position `0..1` over time during a repeating classroom lesson.
 * A full board takes ~38 seconds of active chalk-writing time, so each board visit writes 1-2 lines slowly.
 */
export function computeLessonProgress(
  env: EnvironmentMode,
  totalBoardWriteSecSoFar: number,
  fullBoardDurationSec = FULL_BOARD_DURATION_SEC,
): number {
  if (env === 'free') return 1;
  // Start slightly into the heading (+1.2s) so chapter title is already emerging cleanly on load
  const shifted = totalBoardWriteSecSoFar + 1.2;
  const cycle = ((shifted % fullBoardDurationSec) + fullBoardDurationSec) % fullBoardDurationSec;
  return cycle / fullBoardDurationSec;
}
