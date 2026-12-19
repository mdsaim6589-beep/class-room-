import type { CameraPreset } from './classroomCoords';

export type QualityMode = 'preview' | 'studio';
export type AspectFrameMode = 'full' | '16:9' | '9:16';
export type ExportResolutionId = '1080p-16:9' | '1080x1920-9:16';
export type ExportFps = 24 | 30 | 60;

export interface ExportResolutionSpec {
  id: ExportResolutionId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  aspectMode: AspectFrameMode;
}

export const EXPORT_RESOLUTIONS: Record<ExportResolutionId, ExportResolutionSpec> = {
  '1080p-16:9': {
    id: '1080p-16:9',
    label: '1080p · 16:9 (YouTube)',
    shortLabel: '1080p 16:9',
    width: 1920,
    height: 1080,
    aspectMode: '16:9',
  },
  '1080x1920-9:16': {
    id: '1080x1920-9:16',
    label: '1080×1920 · 9:16 (Shorts/Reels)',
    shortLabel: '1080×1920 9:16',
    width: 1080,
    height: 1920,
    aspectMode: '9:16',
  },
};

export type DirectorShotTarget =
  | { kind: 'preset'; presetId: CameraPreset['id'] }
  | { kind: 'faculty'; facultyId: 'thiory' | 'joj' }
  | { kind: 'student'; studentId: string };

export interface DirectorShot {
  id: string;
  label: string;
  target: DirectorShotTarget;
  durationSec: number;
}

export interface CameraPosePair {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface EvaluatedDirectorFrame {
  shotIndex: number;
  shot: DirectorShot;
  shotElapsedSec: number;
  shotProgress: number;
  totalDurationSec: number;
  totalProgress: number;
  completed: boolean;
  pos: [number, number, number];
  target: [number, number, number];
}

export const DEFAULT_DIRECTOR_SHOTS: DirectorShot[] = [
  {
    id: 'shot-1',
    label: 'Overview',
    target: { kind: 'preset', presetId: 'overview' },
    durationSec: 3,
  },
  {
    id: 'shot-2',
    label: 'Mr. Thiory',
    target: { kind: 'faculty', facultyId: 'thiory' },
    durationSec: 4,
  },
  {
    id: 'shot-3',
    label: 'Kofi Mensah',
    target: { kind: 'student', studentId: 'stu-21' },
    durationSec: 3,
  },
];

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function getSequenceTotalDuration(shots: readonly DirectorShot[]): number {
  let sum = 0;
  for (const s of shots) {
    sum += Math.max(0.5, s.durationSec);
  }
  return Number(sum.toFixed(2));
}

/**
 * Evaluates a camera shot sequence at `seqTimeSec` with smooth cubic easing between
 * consecutive shots and live target resolution (so walking teachers stay framed!).
 */
export function evaluateDirectorSequence(
  shots: readonly DirectorShot[],
  seqTimeSec: number,
  resolveTarget: (target: DirectorShotTarget, timeSec: number) => CameraPosePair,
): EvaluatedDirectorFrame | null {
  if (shots.length === 0) return null;

  const totalDurationSec = getSequenceTotalDuration(shots);
  const clampedTime = Math.max(0, Math.min(seqTimeSec, totalDurationSec));
  const completed = seqTimeSec >= totalDurationSec;

  let cursor = 0;
  let shotIndex = shots.length - 1;
  let shotElapsedSec = 0;

  for (let i = 0; i < shots.length; i++) {
    const dur = Math.max(0.5, shots[i].durationSec);
    if (clampedTime < cursor + dur || i === shots.length - 1) {
      shotIndex = i;
      shotElapsedSec = Math.min(dur, Math.max(0, clampedTime - cursor));
      break;
    }
    cursor += dur;
  }

  const shot = shots[shotIndex];
  const shotDur = Math.max(0.5, shot.durationSec);
  const currentPose = resolveTarget(shot.target, clampedTime);

  let pos = currentPose.pos;
  let target = currentPose.target;

  // Smoothly ease from the previous shot into the current shot during the opening transition window
  if (shotIndex > 0) {
    const transitionDur = Math.min(1.2, shotDur * 0.38);
    if (shotElapsedSec < transitionDur) {
      const prevPose = resolveTarget(shots[shotIndex - 1].target, clampedTime);
      const u = easeInOutCubic(shotElapsedSec / Math.max(0.001, transitionDur));
      pos = lerpVec3(prevPose.pos, currentPose.pos, u);
      target = lerpVec3(prevPose.target, currentPose.target, u);
    }
  }

  return {
    shotIndex,
    shot,
    shotElapsedSec,
    shotProgress: Math.min(1, shotElapsedSec / shotDur),
    totalDurationSec,
    totalProgress: totalDurationSec > 0 ? Math.min(1, clampedTime / totalDurationSec) : 1,
    completed,
    pos,
    target,
  };
}

/**
 * Computes the exact centered letterbox/pillarbox canvas dimensions inside a viewport container.
 */
export function computeAspectFrameDimensions(
  containerW: number,
  containerH: number,
  mode: AspectFrameMode,
): { width: number; height: number; aspect: number } {
  const safeW = Math.max(320, Math.floor(containerW));
  const safeH = Math.max(240, Math.floor(containerH));

  if (mode === 'full') {
    return { width: safeW, height: safeH, aspect: safeW / safeH };
  }

  const targetAspect = mode === '16:9' ? 16 / 9 : 9 / 16;
  const containerAspect = safeW / safeH;

  if (containerAspect > targetAspect) {
    // Pillarbox (height-constrained)
    const height = safeH;
    const width = Math.max(180, Math.round(height * targetAspect));
    return { width, height, aspect: targetAspect };
  }

  // Letterbox (width-constrained)
  const width = safeW;
  const height = Math.max(180, Math.round(width / targetAspect));
  return { width, height, aspect: targetAspect };
}

export function computeExportFrameCount(durationSec: number, fps: ExportFps): number {
  const clampedDur = Math.max(1, Math.min(60, durationSec));
  return Math.max(1, Math.round(clampedDur * fps));
}

export interface CharacterTickPlanInput {
  isPlaying: boolean;
  hasBuiltOnce: boolean;
  envChanged: boolean;
  qualityChanged: boolean;
  forceRebuildAll: boolean;
  qualityMode: QualityMode;
  elapsed: number;
  lastTeacherRebuildElapsed: number;
  studentCount: number;
  staggerCursor: number;
  lastStudentRebuildElapsed: readonly number[];
}

export interface CharacterTickPlan {
  skipAllRebuilds: boolean;
  rebuildTeachers: boolean;
  studentIndicesToRebuild: number[];
  nextStaggerCursor: number;
}

export const LIVE_60FPS_INTERVAL = 1 / 60; // Smooth 60 FPS continuous motion
export const PREVIEW_CARTOON_INTERVAL = LIVE_60FPS_INTERVAL;
export const STUDIO_LIVE_INTERVAL = LIVE_60FPS_INTERVAL;
export const PREVIEW_STAGGER_BATCH = 24; // All students update smoothly every 60 FPS frame

/**
 * Pure scheduler for character mesh rebuilds:
 * - Paused + unchanged state -> skips ALL rebuilds (smooth 60 FPS orbiting).
 * - First frame / env switch / quality switch / deterministic export -> rebuilds all characters immediately.
 * - Live playback (Preview & Studio) -> updates teachers and all students smoothly at 60 FPS!
 */
export function computeCharacterTickPlan(input: CharacterTickPlanInput): CharacterTickPlan {
  const mustRebuildAll =
    !input.hasBuiltOnce ||
    input.envChanged ||
    input.qualityChanged ||
    input.forceRebuildAll;

  if (mustRebuildAll) {
    const allIndices = Array.from({ length: input.studentCount }, (_, i) => i);
    return {
      skipAllRebuilds: false,
      rebuildTeachers: true,
      studentIndicesToRebuild: allIndices,
      nextStaggerCursor: 0,
    };
  }

  if (!input.isPlaying) {
    return {
      skipAllRebuilds: true,
      rebuildTeachers: false,
      studentIndicesToRebuild: [],
      nextStaggerCursor: input.staggerCursor,
    };
  }

  // Smooth 60 FPS live motion for both Preview (Fast) and Studio (Max) modes
  // 2.5ms vsync jitter tolerance ensures 60Hz displays never drop a tick while capping 120Hz+ displays cleanly at 60 FPS
  const due = input.elapsed - input.lastTeacherRebuildElapsed >= LIVE_60FPS_INTERVAL - 0.0025;
  if (!due) {
    return {
      skipAllRebuilds: true,
      rebuildTeachers: false,
      studentIndicesToRebuild: [],
      nextStaggerCursor: input.staggerCursor,
    };
  }

  const allIndices = Array.from({ length: input.studentCount }, (_, i) => i);
  return {
    skipAllRebuilds: false,
    rebuildTeachers: true,
    studentIndicesToRebuild: allIndices,
    nextStaggerCursor: 0,
  };
}
