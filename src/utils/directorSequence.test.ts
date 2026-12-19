import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAspectFrameDimensions,
  computeCharacterTickPlan,
  computeExportFrameCount,
  DEFAULT_DIRECTOR_SHOTS,
  easeInOutCubic,
  evaluateDirectorSequence,
  getSequenceTotalDuration,
  PREVIEW_CARTOON_INTERVAL,
  PREVIEW_STAGGER_BATCH,
  STUDIO_LIVE_INTERVAL,
} from './directorSequence';

test('easeInOutCubic satisfies boundary and midpoint properties', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25);
  assert.ok(easeInOutCubic(0.75) > 0.75);
});

test('evaluateDirectorSequence smoothly transitions between shots and reports completion', () => {
  const total = getSequenceTotalDuration(DEFAULT_DIRECTOR_SHOTS);
  assert.equal(total, 10);

  const mockResolve = (target: (typeof DEFAULT_DIRECTOR_SHOTS)[number]['target']) => {
    if (target.kind === 'preset') {
      return { pos: [0, 2, 0] as [number, number, number], target: [0, 1, 5] as [number, number, number] };
    }
    if (target.kind === 'faculty') {
      return { pos: [2, 2, 4] as [number, number, number], target: [0, 1.3, 1.5] as [number, number, number] };
    }
    return { pos: [3, 1.6, 7] as [number, number, number], target: [0, 1, 8.8] as [number, number, number] };
  };

  // Start of Shot 1
  const s0 = evaluateDirectorSequence(DEFAULT_DIRECTOR_SHOTS, 0, mockResolve)!;
  assert.equal(s0.shotIndex, 0);
  assert.equal(s0.completed, false);
  assert.deepEqual(s0.pos, [0, 2, 0]);

  // Halfway through transition into Shot 2 (transition window = min(1.2, 4 * 0.38) = 1.2s, so at 3.6s u=0.5)
  const sMid = evaluateDirectorSequence(DEFAULT_DIRECTOR_SHOTS, 3.6, mockResolve)!;
  assert.equal(sMid.shotIndex, 1);
  assert.ok(Math.abs(sMid.pos[0] - 1) < 1e-6);
  assert.ok(Math.abs(sMid.pos[2] - 2) < 1e-6);

  // Settled on Shot 2 after transition window
  const sSettled = evaluateDirectorSequence(DEFAULT_DIRECTOR_SHOTS, 5.5, mockResolve)!;
  assert.equal(sSettled.shotIndex, 1);
  assert.deepEqual(sSettled.pos, [2, 2, 4]);

  // Completed at total duration
  const sEnd = evaluateDirectorSequence(DEFAULT_DIRECTOR_SHOTS, 10.2, mockResolve)!;
  assert.equal(sEnd.shotIndex, 2);
  assert.equal(sEnd.completed, true);
  assert.equal(sEnd.totalProgress, 1);
});

test('computeAspectFrameDimensions handles full, 16:9 letterbox/pillarbox, and 9:16 vertical', () => {
  const full = computeAspectFrameDimensions(1440, 900, 'full');
  assert.equal(full.width, 1440);
  assert.equal(full.height, 900);

  // 1440x900 is 1.6:1 (narrower than 16:9 = 1.777), so 16:9 letterboxes to 1440x810
  const wide = computeAspectFrameDimensions(1440, 900, '16:9');
  assert.equal(wide.width, 1440);
  assert.equal(wide.height, 810);

  // 9:16 inside 1440x900 pillarboxes to 506x900
  const tall = computeAspectFrameDimensions(1440, 900, '9:16');
  assert.equal(tall.height, 900);
  assert.equal(tall.width, 506);
});

test('computeExportFrameCount computes deterministic frame count including 60 fps', () => {
  assert.equal(computeExportFrameCount(5, 24), 120);
  assert.equal(computeExportFrameCount(10, 30), 300);
  assert.equal(computeExportFrameCount(5, 60), 300);
});

test('computeCharacterTickPlan skips ALL rebuilds when paused and unchanged', () => {
  const plan = computeCharacterTickPlan({
    isPlaying: false,
    hasBuiltOnce: true,
    envChanged: false,
    qualityChanged: false,
    forceRebuildAll: false,
    qualityMode: 'preview',
    elapsed: 5.0,
    lastTeacherRebuildElapsed: 4.5,
    studentCount: 24,
    staggerCursor: 0,
    lastStudentRebuildElapsed: new Array(24).fill(4.5),
  });
  assert.equal(plan.skipAllRebuilds, true);
  assert.equal(plan.rebuildTeachers, false);
  assert.equal(plan.studentIndicesToRebuild.length, 0);
});

test('computeCharacterTickPlan rebuilds all immediately on env change even while paused', () => {
  const plan = computeCharacterTickPlan({
    isPlaying: false,
    hasBuiltOnce: true,
    envChanged: true,
    qualityChanged: false,
    forceRebuildAll: false,
    qualityMode: 'preview',
    elapsed: 5.0,
    lastTeacherRebuildElapsed: 5.0,
    studentCount: 24,
    staggerCursor: 0,
    lastStudentRebuildElapsed: new Array(24).fill(5.0),
  });
  assert.equal(plan.skipAllRebuilds, false);
  assert.equal(plan.rebuildTeachers, true);
  assert.equal(plan.studentIndicesToRebuild.length, 24);
});

test('computeCharacterTickPlan updates teachers and all 24 students smoothly at 60 FPS in preview mode', () => {
  const lastTimes = new Array(24).fill(0);
  // Before 1/60s elapses -> skip redundant sub-frame rebuild
  const tooEarly = computeCharacterTickPlan({
    isPlaying: true,
    hasBuiltOnce: true,
    envChanged: false,
    qualityChanged: false,
    forceRebuildAll: false,
    qualityMode: 'preview',
    elapsed: PREVIEW_CARTOON_INTERVAL * 0.4,
    lastTeacherRebuildElapsed: 0,
    studentCount: 24,
    staggerCursor: 0,
    lastStudentRebuildElapsed: lastTimes,
  });
  assert.equal(tooEarly.skipAllRebuilds, true);

  // At 1/60s -> rebuilds teachers + all 24 students smoothly
  const frame60 = computeCharacterTickPlan({
    isPlaying: true,
    hasBuiltOnce: true,
    envChanged: false,
    qualityChanged: false,
    forceRebuildAll: false,
    qualityMode: 'preview',
    elapsed: PREVIEW_CARTOON_INTERVAL,
    lastTeacherRebuildElapsed: 0,
    studentCount: 24,
    staggerCursor: 0,
    lastStudentRebuildElapsed: lastTimes,
  });
  assert.equal(frame60.skipAllRebuilds, false);
  assert.equal(frame60.rebuildTeachers, true);
  assert.equal(frame60.studentIndicesToRebuild.length, 24);
  assert.equal(PREVIEW_STAGGER_BATCH, 24);
});

test('computeCharacterTickPlan updates all 24 students at 60 FPS in studio mode', () => {
  const plan = computeCharacterTickPlan({
    isPlaying: true,
    hasBuiltOnce: true,
    envChanged: false,
    qualityChanged: false,
    forceRebuildAll: false,
    qualityMode: 'studio',
    elapsed: STUDIO_LIVE_INTERVAL,
    lastTeacherRebuildElapsed: 0,
    studentCount: 24,
    staggerCursor: 0,
    lastStudentRebuildElapsed: new Array(24).fill(0),
  });
  assert.equal(plan.skipAllRebuilds, false);
  assert.equal(plan.rebuildTeachers, true);
  assert.equal(plan.studentIndicesToRebuild.length, 24);
});
