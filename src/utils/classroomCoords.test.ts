import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_STUDENTS } from '../data/characters';
import {
  BENCH_COORDS,
  CAMERA_PRESETS,
  CAMERA_SAFE_BOUNDS,
  ROOM_BOUNDS,
  clampCameraInsideRoom,
  computeCameraVisibility,
  getFacultyCoord,
  getFocusCameraForActor,
  getStudentCoord,
} from './classroomCoords';

test('all 12 benches and 24 students have unique grounded coordinates strictly inside Room 204', () => {
  assert.equal(BENCH_COORDS.length, 12);
  const seen = new Set<string>();

  for (const student of INITIAL_STUDENTS) {
    const c = getStudentCoord(student);
    assert.ok(c.x > ROOM_BOUNDS.minX && c.x < ROOM_BOUNDS.maxX, `${student.name} X out of bounds`);
    assert.ok(c.y > ROOM_BOUNDS.minY && c.y < ROOM_BOUNDS.maxY, `${student.name} Y out of bounds`);
    assert.ok(c.seatY !== undefined && c.deskY !== undefined && c.seatY > c.deskY, `${student.name} must sit behind desk`);

    const key = `${c.x.toFixed(2)},${c.y.toFixed(2)}`;
    assert.ok(!seen.has(key), `Duplicate seat coordinate at ${key}`);
    seen.add(key);
  }
  assert.equal(seen.size, 24);
});

test('all camera presets stay strictly inside room walls and beneath roof ceiling', () => {
  for (const preset of CAMERA_PRESETS) {
    const [x, h, y] = preset.pos;
    assert.ok(x >= CAMERA_SAFE_BOUNDS.minX && x <= CAMERA_SAFE_BOUNDS.maxX, `${preset.id} X outside safe room bounds`);
    assert.ok(h >= CAMERA_SAFE_BOUNDS.minH && h <= CAMERA_SAFE_BOUNDS.maxH, `${preset.id} height clips roof or floor`);
    assert.ok(y >= CAMERA_SAFE_BOUNDS.minY && y <= CAMERA_SAFE_BOUNDS.maxY, `${preset.id} Y outside safe room bounds`);
    assert.ok(h < ROOM_BOUNDS.roofH, `${preset.id} must be below roof`);
  }

  const clamped = clampCameraInsideRoom([12, 9, 25]);
  assert.deepEqual(clamped, [
    CAMERA_SAFE_BOUNDS.maxX,
    CAMERA_SAFE_BOUNDS.maxH,
    CAMERA_SAFE_BOUNDS.maxY,
  ]);
});

test('computeCameraVisibility accurately identifies students inside vs behind camera FOV', () => {
  const studentActors = INITIAL_STUDENTS.map(getStudentCoord);
  const thiory = getFacultyCoord('thiory', 'thiory', 0);
  const actors = thiory ? [...studentActors, thiory] : studentActors;

  // Teacher POV looks from front (Y=1.18) toward back (Y=6.45) — should see many students, NOT Mr. Thiory right behind camera
  const teacherPreset = CAMERA_PRESETS.find((p) => p.id === 'teacher')!;
  const teacherVis = computeCameraVisibility(
    { pos: teacherPreset.pos, target: teacherPreset.target, fovDeg: 54, aspect: 1.5 },
    actors,
  );
  assert.ok(teacherVis.visibleIds.length >= 16, `Teacher POV should see majority of students, saw ${teacherVis.visibleIds.length}`);
  assert.ok(teacherVis.visibleIds.includes('stu-03'), 'Front-center student Arjun should be visible from Teacher POV');
  assert.ok(teacherVis.conePolygon.length >= 4, 'FOV cone polygon must have vertices');

  // Middle Aisle camera looks forward toward the chalkboard (Y=2.45) from Y=6.75 — should NOT see back-row students (Y=8.85) behind it
  const middlePreset = CAMERA_PRESETS.find((p) => p.id === 'middle')!;
  const middleVis = computeCameraVisibility(
    { pos: middlePreset.pos, target: middlePreset.target, fovDeg: 52, aspect: 1.5 },
    actors,
  );
  assert.ok(!middleVis.visibleIds.includes('stu-21'), 'Back-row Kofi behind camera must NOT be marked visible');
  assert.ok(!middleVis.visibleIds.includes('stu-24'), 'Back-row Isaac behind camera must NOT be marked visible');
  assert.ok(middleVis.visibleIds.includes('thiory'), 'Mr. Thiory in front of camera should be visible');
});

test('getFocusCameraForActor frames the chosen student inside the camera FOV', () => {
  const elena = getStudentCoord(INITIAL_STUDENTS[0]);
  const focus = getFocusCameraForActor(elena);
  const vis = computeCameraVisibility(
    { pos: focus.pos, target: focus.target, fovDeg: 52, aspect: 1.45 },
    [elena],
  );
  assert.ok(vis.visibleIds.includes(elena.id), 'Focused student must be inside camera visibility cone');
});
