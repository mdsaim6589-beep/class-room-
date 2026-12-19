import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STUDENTS } from '../data/characters';
import { getFacultyWalkPose } from '../utils/classroomCoords';
import { getStudentBodyProfile } from './characterProfiles';
import { auditClassroomCollisions } from './collisionGuard';
import { evaluateStudentGesture } from './studentActivities';

test('zero character-environment or benchmate collisions across all modes and animation frames', () => {
  const result = auditClassroomCollisions(INITIAL_STUDENTS);
  assert.equal(result.checkedFrames, 36);

  if (result.issues.length > 0) {
    const sample = result.issues
      .slice(0, 10)
      .map(
        (i) =>
          `[${i.env} t=${i.tSec}s] ${i.actor}.${i.part} -> ${i.obstacle} (${i.penetrationCm}cm): ${i.detail}`,
      )
      .join('\n');
    assert.fail(`Found ${result.issues.length} 3D collision(s):\n${sample}`);
  }
});

test('requested character gestures are active: 1-2 sleeping backbenchers, thinkers, and side-talking friends', () => {
  const result = auditClassroomCollisions(INITIAL_STUDENTS, ['thiory', 'joj', 'free'], [1.0]);

  assert.equal(result.activitySummary.thiory.sleeping, 2);
  assert.ok(result.activitySummary.thiory.thinking >= 4);
  assert.ok(result.activitySummary.thiory.talking >= 6);

  assert.equal(result.activitySummary.free.sleeping, 2);
  assert.ok(result.activitySummary.free.thinking >= 4);
  assert.ok(result.activitySummary.free.talking >= 8);

  assert.equal(result.activitySummary.joj.sleeping, 1);
  assert.ok(result.activitySummary.joj.thinking >= 4);
});

test('students have realistic body and face shape diversity (chubby, tall, slim, stocky)', () => {
  const builds = new Set(INITIAL_STUDENTS.map((s) => getStudentBodyProfile(s).build));
  const faces = new Set(INITIAL_STUDENTS.map((s) => getStudentBodyProfile(s).faceShape));
  assert.ok(builds.has('chubby'), 'expected chubby build');
  assert.ok(builds.has('tall'), 'expected tall build');
  assert.ok(builds.has('slim'), 'expected slim build');
  assert.ok(builds.has('stocky'), 'expected stocky build');
  assert.ok(faces.size >= 4, 'expected at least 4 distinct face shapes');
});

test('talking benchmates face each other and share occasional laughing beats', () => {
  // Bench 5: stu-09 (Seat A) and stu-10 (Seat B) talk during Mr. Thiory class
  const stuA = INITIAL_STUDENTS.find((s) => s.id === 'stu-09')!;
  const stuB = INITIAL_STUDENTS.find((s) => s.id === 'stu-10')!;

  const poseA = evaluateStudentGesture(stuA, 'thiory', 3.5);
  const poseB = evaluateStudentGesture(stuB, 'thiory', 3.5);
  assert.equal(poseA.activity, 'talking_friend');
  assert.equal(poseB.activity, 'talking_friend');
  // Seat A turns negative Y toward Seat B; Seat B turns positive Y toward Seat A
  assert.ok(poseA.headYaw < -0.35, `Expected Seat A to face Seat B (headYaw=${poseA.headYaw})`);
  assert.ok(poseB.headYaw > 0.35, `Expected Seat B to face Seat A (headYaw=${poseB.headYaw})`);

  // Check that laughing occurs at some point in the 10-second conversation cycle
  let sawLaugh = false;
  for (let t = 0; t < 12; t += 0.25) {
    if (
      evaluateStudentGesture(stuA, 'thiory', t).face === 'laugh' ||
      evaluateStudentGesture(stuB, 'thiory', t).face === 'laugh'
    ) {
      sawLaugh = true;
      break;
    }
  }
  assert.ok(sawLaugh, 'Expected talking benchmates to occasionally laugh');
});

test('sleeping backbenchers lay their heads down onto the table', () => {
  const kofi = INITIAL_STUDENTS.find((s) => s.id === 'stu-21')!;
  const felix = INITIAL_STUDENTS.find((s) => s.id === 'stu-20')!;
  assert.equal(evaluateStudentGesture(kofi, 'thiory', 2.0).headOnTable, true);
  assert.equal(evaluateStudentGesture(felix, 'thiory', 2.0).headOnTable, true);
});

test('teachers patrol smoothly with proper walking phases down the open aisle', () => {
  let sawThioryWalking = false;
  let maxThioryZ = 0;
  let sawJojWalking = false;
  for (let t = 0; t < 28; t += 0.5) {
    const tp = getFacultyWalkPose('thiory', 'thiory', t);
    if (tp?.isWalking) sawThioryWalking = true;
    if (tp && tp.z > maxThioryZ) maxThioryZ = tp.z;
    const jp = getFacultyWalkPose('joj', 'joj', t);
    if (jp?.isWalking) sawJojWalking = true;
  }
  assert.ok(sawThioryWalking, 'Expected Mr. Thiory to walk during lecture');
  assert.ok(maxThioryZ > 3.5, `Expected Mr. Thiory to patrol down the aisle (maxZ=${maxThioryZ})`);
  assert.ok(sawJojWalking, 'Expected Mr. Joj Sir to walk during inspection');
});

test('all 24 students and 2 teachers use Cartoon Shorts Kit specs with gloves, varied builds, and distinct hairstyles', async () => {
  const { getRoomFacultySpec, getRoomStudentSpec } = await import('./classroomKitCast');
  const hairStyles = new Set<string>();
  let chubbyCount = 0;
  let tallCount = 0;
  let petiteCount = 0;

  for (const stu of INITIAL_STUDENTS) {
    const spec = getRoomStudentSpec(stu);
    assert.ok(spec.style.glove, `Expected ${stu.name} to wear tailored gloves`);
    assert.ok(spec.style.legColor, `Expected ${stu.name} to wear tailored pants/stockings`);
    if (spec.style.hair?.style) {
      hairStyles.add(spec.style.hair.style);
      assert.ok(
        (spec.style.hair.vol ?? 0) <= 0.04,
        `Expected ${stu.name} hair.vol <= 0.04, got ${spec.style.hair.vol}`,
      );
      assert.ok(
        spec.style.hair.theta >= 0.85 && spec.style.hair.theta <= 1.25,
        `Expected ${stu.name} hair.theta in [0.85, 1.25], got ${spec.style.hair.theta}`,
      );
    }
    if ((spec.style.width ?? 1) >= 1.24 && (spec.style.belly ?? 0) >= 0.2) chubbyCount++;
    if ((spec.style.size ?? 1) >= 1.05) tallCount++;
    if ((spec.style.size ?? 1) <= 0.95) petiteCount++;
  }

  assert.ok(hairStyles.size >= 7, `Expected >=7 kit hair styles, got ${hairStyles.size}`);
  assert.ok(chubbyCount >= 4, `Expected >=4 chubby students, got ${chubbyCount}`);
  assert.ok(tallCount >= 5, `Expected >=5 tall students, got ${tallCount}`);
  assert.ok(petiteCount >= 4, `Expected >=4 petite students, got ${petiteCount}`);

  for (const fid of ['thiory', 'joj'] as const) {
    const fSpec = getRoomFacultySpec(fid);
    assert.ok(fSpec.style.glove, `Expected ${fid} to wear gloves`);
    assert.ok(fSpec.style.coatTail, `Expected ${fid} to wear physics coatTail`);
    assert.ok(fSpec.style.swingTie, `Expected ${fid} to wear swinging tie`);
  }
});

test('no floating head dialogue cues are emitted for any student across all modes', () => {
  for (const env of ['thiory', 'joj', 'free'] as const) {
    for (const stu of INITIAL_STUDENTS) {
      for (const watching of [false, true]) {
        const g = evaluateStudentGesture(stu, env, 2.5, 0, watching);
        assert.equal(
          g.cue,
          'none',
          `Expected cue === "none" for ${stu.name} in ${env} (watching=${watching}), got ${g.cue}`,
        );
      }
    }
  }
});

test('teachers hold chalk and write live equations progressively on the chalkboard', async () => {
  const { buildClassroomTeacherPose } = await import('./classroomKitCast');
  const { BLACKBOARD_WORLD } = await import('./blackboardLesson');

  let sawThioryWriting = false;
  let sawJojWriting = false;
  let minProg = 1;
  let maxProg = 0;

  for (let t = 0.2; t < 90; t += 0.5) {
    const tp = buildClassroomTeacherPose('thiory', 'thiory', t);
    if (tp.isWritingBoard) {
      sawThioryWriting = true;
      assert.equal(tp.pose.heldProp?.kind, 'chalk', 'Expected Mr. Thiory to hold chalk while writing');
      assert.equal(tp.pose.heldProp?.hand, 'R', 'Expected Mr. Thiory to hold chalk in right hand');
      assert.ok(tp.chalkState, 'Expected chalkState while writing');
      assert.ok(
        tp.chalkState.worldX >= BLACKBOARD_WORLD.centerX - BLACKBOARD_WORLD.width / 2 &&
          tp.chalkState.worldX <= BLACKBOARD_WORLD.centerX + BLACKBOARD_WORLD.width / 2,
        `Chalk worldX ${tp.chalkState.worldX} outside blackboard`,
      );
      assert.ok(
        tp.chalkState.worldY >= BLACKBOARD_WORLD.centerY - BLACKBOARD_WORLD.height / 2 &&
          tp.chalkState.worldY <= BLACKBOARD_WORLD.centerY + BLACKBOARD_WORLD.height / 2,
        `Chalk worldY ${tp.chalkState.worldY} outside blackboard`,
      );
      minProg = Math.min(minProg, tp.chalkState.progress);
      maxProg = Math.max(maxProg, tp.chalkState.progress);
    }

    const jp = buildClassroomTeacherPose('joj', 'joj', t);
    if (jp.isWritingBoard) {
      sawJojWriting = true;
      assert.equal(jp.pose.heldProp?.kind, 'chalk', 'Expected Mr. Joj Sir to hold chalk while writing');
      assert.equal(jp.pose.heldProp?.hand, 'R', 'Expected Mr. Joj Sir to hold chalk in right hand');
    }
  }

  assert.ok(sawThioryWriting, 'Expected Mr. Thiory to actively write on the chalkboard');
  assert.ok(sawJojWriting, 'Expected Mr. Joj Sir to actively write on the chalkboard');
  assert.ok(maxProg - minProg > 0.4, `Expected chalk writing progress to advance smoothly (delta=${maxProg - minProg})`);
});

test('teachers move slowly and smoothly without ever teleporting across 180 seconds of board writing and patrol', () => {
  const dt = 0.05;
  for (const [id, env] of [
    ['thiory', 'thiory'],
    ['joj', 'joj'],
  ] as const) {
    let prev = getFacultyWalkPose(id, env, 0)!;
    let maxSpeed = 0;
    let maxHeadingStep = 0;

    for (let t = dt; t <= 180; t += dt) {
      const cur = getFacultyWalkPose(id, env, t)!;
      const dist = Math.hypot(cur.x - prev.x, cur.z - prev.z);
      const speed = dist / dt;
      if (speed > maxSpeed) maxSpeed = speed;

      let dHeading = ((cur.headingRad - prev.headingRad + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (dHeading < -Math.PI) dHeading += Math.PI * 2;
      const absH = Math.abs(dHeading);
      if (absH > maxHeadingStep) maxHeadingStep = absH;

      assert.ok(
        dist <= 0.09,
        `Teleport detected for ${id} at t=${t.toFixed(2)}s: jumped ${dist.toFixed(3)}m (${speed.toFixed(2)} m/s) from (${prev.x.toFixed(2)},${prev.z.toFixed(2)}) to (${cur.x.toFixed(2)},${cur.z.toFixed(2)})`,
      );
      assert.ok(
        absH <= 0.28,
        `Heading snap detected for ${id} at t=${t.toFixed(2)}s: delta=${absH.toFixed(3)} rad`,
      );
      prev = cur;
    }

    assert.ok(
      maxSpeed <= 1.75,
      `Expected calm max speed <= 1.75 m/s for ${id}, got ${maxSpeed.toFixed(2)} m/s`,
    );
    assert.ok(
      maxHeadingStep <= 0.28,
      `Expected smooth max heading step <= 0.28 rad for ${id}, got ${maxHeadingStep.toFixed(3)} rad`,
    );
  }
});

test('students only chat when teacher is writing at the board or has walked past their row', async () => {
  const { isTeacherWatchingStudent } = await import('./studentActivities');
  const { getStudentCoord } = await import('../utils/classroomCoords');

  // Bench 5: stu-09 is a chatty benchmate at z ≈ 5.64
  const stu9 = INITIAL_STUDENTS.find((s) => s.id === 'stu-09')!;
  const coord = getStudentCoord(stu9);

  // 1. Teacher standing at front facing class (headingRad = 0 -> +Z) watches stu-09 -> stops chatting
  const teacherFacingFront = { x: 0.2, z: 1.5, headingRad: 0, isWritingBoard: false };
  assert.equal(isTeacherWatchingStudent(coord.x, coord.y, teacherFacingFront), true);
  assert.notEqual(
    evaluateStudentGesture(stu9, 'thiory', 3.0, 0, true).activity,
    'talking_friend',
    'Student should act studious when teacher is watching',
  );

  // 2. Teacher turned around writing on the chalkboard -> students chat freely
  const teacherWriting = { x: -0.4, z: 0.7, headingRad: Math.PI, isWritingBoard: true };
  assert.equal(isTeacherWatchingStudent(coord.x, coord.y, teacherWriting), false);
  assert.equal(
    evaluateStudentGesture(stu9, 'thiory', 3.0, 0, false).activity,
    'talking_friend',
    'Student should chat when teacher faces the board',
  );

  // 3. Teacher has walked past Bench 5 down the aisle (z > coord.y + 0.35, heading +Z) -> students chat behind teacher's back
  const teacherPassedRow = { x: 1.4, z: coord.y + 1.1, headingRad: 0, isWritingBoard: false };
  assert.equal(isTeacherWatchingStudent(coord.x, coord.y, teacherPassedRow), false);
});

test('torsoOuterRadiusAt strictly encloses chubby torso belly geometry across all heights and angles', async () => {
  const { beanQAtS, torsoOuterRadiusAt } = await import('../kit/build');
  const { DIM } = await import('../kit/skeleton');

  for (const belly of [0, 0.14, 0.26]) {
    for (const bodyW of [0.92, 1.0, 1.32]) {
      for (let s = 0.05; s <= DIM.spineLen - 0.05; s += 0.08) {
        const q = beanQAtS(s);
        const bellyBand =
          belly > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (q - 0.04) / 0.78))), 1.15) : 0;
        const frontR = torsoOuterRadiusAt(s, 1, bodyW, belly);
        const sideR = torsoOuterRadiusAt(s, 0, bodyW, belly);
        const backR = torsoOuterRadiusAt(s, -1, bodyW, belly);
        const slimFrontR = torsoOuterRadiusAt(s, 1, bodyW, 0);

        assert.ok(frontR > 0 && sideR > 0 && backR > 0, `Expected positive torso radii at s=${s.toFixed(2)}`);
        assert.ok(
          frontR >= backR - 1e-6,
          `Expected front belly envelope (${frontR.toFixed(4)}) >= back (${backR.toFixed(4)})`,
        );
        if (belly > 0 && bellyBand > 0.05) {
          assert.ok(
            frontR > slimFrontR,
            `Expected chubby belly=${belly} front radius (${frontR.toFixed(4)}) > slim (${slimFrontR.toFixed(4)}) at s=${s.toFixed(2)}`,
          );
        }
      }
    }
  }
});

test('seated students receive seatSurfaceD cleanly above benchSeatH and express expanded sub-gestures', async () => {
  const {
    buildClassroomStudentPose,
    buildClassroomTeacherPose,
    getRoomStudentSpec,
    KIT_D_SCALE,
  } = await import('./classroomKitCast');
  const { ROOM_BOUNDS } = await import('../utils/classroomCoords');

  const seenSubGestures = new Set<string>();
  for (const env of ['thiory', 'joj', 'free'] as const) {
    for (const stu of INITIAL_STUDENTS) {
      const evaluated = buildClassroomStudentPose(stu, env, 3.2, null);
      const k = getRoomStudentSpec(stu).style.size ?? 1;
      const seatWorldY = evaluated.seatSurfaceD * KIT_D_SCALE * k;
      assert.ok(
        seatWorldY > ROOM_BOUNDS.benchSeatH && seatWorldY < ROOM_BOUNDS.benchSeatH + 0.04,
        `Expected seatSurfaceD world Y just above benchSeatH (${ROOM_BOUNDS.benchSeatH}), got ${seatWorldY.toFixed(4)}`,
      );
      for (let t = 0; t < 24; t += 1.0) {
        const g = evaluateStudentGesture(stu, env, t, 0, false);
        if (g.subGesture) seenSubGestures.add(g.subGesture);
      }
    }
  }

  for (const expected of [
    'whisper_palm',
    'point_explain',
    'laugh_bounce',
    'chin_prop',
    'window_gaze',
    'desk_stretch',
    'eager_wave',
    'friendly_wave',
    'nudge_poke',
    'sleep_stir',
    'notebook_tap',
  ]) {
    assert.ok(
      seenSubGestures.has(expected),
      `Expected expanded student sub-gesture "${expected}" to occur, saw: ${[...seenSubGestures].join(', ')}`,
    );
  }

  // Verify startled_write triggers when a chatty student is watched by teacher
  const chatty = INITIAL_STUDENTS.find((s) => s.id === 'stu-09')!;
  assert.equal(evaluateStudentGesture(chatty, 'thiory', 3.0, 0, true).subGesture, 'startled_write');

  // Verify teachers display varied lecture & explanation gestures
  const thioryPats = new Set<string>();
  const jojPats = new Set<string>();
  for (let t = 0; t < 60; t += 1.5) {
    const tp = buildClassroomTeacherPose('thiory', 'thiory', t);
    thioryPats.add(`${tp.pose.handL ?? 'none'}:${tp.pose.handR ?? 'none'}:${tp.isWritingBoard}`);
    const jp = buildClassroomTeacherPose('joj', 'joj', t);
    jojPats.add(`${jp.pose.handL ?? 'none'}:${jp.pose.handR ?? 'none'}:${jp.isWritingBoard}`);
  }
  assert.ok(thioryPats.size >= 4, `Expected >=4 distinct Mr. Thiory gesture combos, got ${thioryPats.size}`);
  assert.ok(jojPats.size >= 4, `Expected >=4 distinct Mr. Joj Sir gesture combos, got ${jojPats.size}`);
});




