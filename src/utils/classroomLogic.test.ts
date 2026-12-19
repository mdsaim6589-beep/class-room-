import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STUDENTS, FACULTY } from '../data/characters';
import {
  computeBenchChemistry,
  computeClassroomMetrics,
  filterStudents,
  getArchetypeCounts,
  getBenchStudents,
  getInteractionMatrix,
  pickNextMoment,
  swapStudents,
} from './classroomLogic';

test('cast has exact requested counts: 24 students, 12 benches, 2 per bench, 4/8/4/8 split', () => {
  assert.equal(INITIAL_STUDENTS.length, 24);
  assert.equal(FACULTY.joj.name, 'Mr. Joj Sir');
  assert.equal(FACULTY.thiory.name, 'Mr. Thiory');

  const counts = getArchetypeCounts(INITIAL_STUDENTS);
  assert.equal(counts.good, 4);
  assert.equal(counts.funny, 8);
  assert.equal(counts.quiet, 4);
  assert.equal(counts.brilliant, 8);

  const uniqueIds = new Set(INITIAL_STUDENTS.map((s) => s.id));
  assert.equal(uniqueIds.size, 24);

  const uniqueSeats = new Set(INITIAL_STUDENTS.map((s) => `${s.benchNumber}-${s.seat}`));
  assert.equal(uniqueSeats.size, 24);

  for (let bench = 1; bench <= 12; bench++) {
    const pair = getBenchStudents(INITIAL_STUDENTS, bench);
    assert.equal(pair.length, 2, `Bench ${bench} should seat exactly 2 students`);
    assert.equal(pair[0].seat, 'A');
    assert.equal(pair[1].seat, 'B');
  }
});

test('environment sharply shifts classroom tension, noise, and harmony', () => {
  const thioryMetrics = computeClassroomMetrics(INITIAL_STUDENTS, 'thiory');
  const jojMetrics = computeClassroomMetrics(INITIAL_STUDENTS, 'joj');
  const freeMetrics = computeClassroomMetrics(INITIAL_STUDENTS, 'free');

  assert.ok(jojMetrics.tension < thioryMetrics.tension, 'Mr. Joj Sir should lower tension vs Mr. Thiory');
  assert.ok(jojMetrics.harmony > thioryMetrics.harmony, 'Mr. Joj Sir should raise harmony vs Mr. Thiory');
  assert.ok(jojMetrics.noise < freeMetrics.noise, 'Mr. Joj Sir should be quieter than free period');
  assert.ok(freeMetrics.noise > thioryMetrics.noise, 'Free period should be louder than Mr. Thiory class');
});

test('bench chemistry accurately classifies pairs and responds to environment', () => {
  const [arjun, nadia] = getBenchStudents(INITIAL_STUDENTS, 2); // brilliant + brilliant
  const [leo, samir] = getBenchStudents(INITIAL_STUDENTS, 5); // funny + funny
  const [elena, maya] = getBenchStudents(INITIAL_STUDENTS, 1); // good + good

  const rivalryFree = computeBenchChemistry(arjun, nadia, 'free');
  const rivalryJoj = computeBenchChemistry(arjun, nadia, 'joj');
  assert.equal(rivalryFree.level, 'quarrel');
  assert.equal(rivalryJoj.level, 'calm');
  assert.ok(rivalryFree.quarrelScore > rivalryJoj.quarrelScore);

  const comedyThiory = computeBenchChemistry(leo, samir, 'thiory');
  const goodThiory = computeBenchChemistry(elena, maya, 'thiory');
  assert.ok(comedyThiory.punishmentRisk > goodThiory.punishmentRisk);
});

test('swapStudents immutably swaps seats without losing or duplicating students', () => {
  const first = INITIAL_STUDENTS[0]; // Bench 1A
  const last = INITIAL_STUDENTS[23]; // Bench 12B

  const swapped = swapStudents(INITIAL_STUDENTS, first.id, last.id);
  assert.equal(swapped.length, 24);
  assert.notEqual(swapped, INITIAL_STUDENTS);

  const newFirst = swapped.find((s) => s.id === first.id)!;
  const newLast = swapped.find((s) => s.id === last.id)!;
  assert.equal(newFirst.benchNumber, last.benchNumber);
  assert.equal(newFirst.seat, last.seat);
  assert.equal(newLast.benchNumber, first.benchNumber);
  assert.equal(newLast.seat, first.seat);

  // Original remains intact
  assert.equal(INITIAL_STUDENTS[0].benchNumber, 1);
  assert.equal(INITIAL_STUDENTS[23].benchNumber, 12);
});

test('filterStudents returns exact archetype counts and handles search queries', () => {
  assert.equal(filterStudents(INITIAL_STUDENTS, 'all', '').length, 24);
  assert.equal(filterStudents(INITIAL_STUDENTS, 'good', '').length, 4);
  assert.equal(filterStudents(INITIAL_STUDENTS, 'funny', '').length, 8);
  assert.equal(filterStudents(INITIAL_STUDENTS, 'quiet', '').length, 4);
  assert.equal(filterStudents(INITIAL_STUDENTS, 'brilliant', '').length, 8);

  const arjunSearch = filterStudents(INITIAL_STUDENTS, 'all', 'arjun mehta');
  assert.equal(arjunSearch.length, 1);
  assert.equal(arjunSearch[0].name, 'Arjun Mehta');

  const arjunRivalSearch = filterStudents(INITIAL_STUDENTS, 'all', 'arjun');
  assert.ok(arjunRivalSearch.length >= 1);
  assert.equal(arjunRivalSearch[0].name, 'Arjun Mehta');

  const benchFive = filterStudents(INITIAL_STUDENTS, 'all', 'bench 5');
  assert.equal(benchFive.length, 2);
});

test('pickNextMoment returns a valid seated moment and alternates benches', () => {
  const m1 = pickNextMoment(INITIAL_STUDENTS, 'thiory', 0);
  const m2 = pickNextMoment(INITIAL_STUDENTS, 'thiory', 1, m1.benchNumber);
  assert.ok(m1.line.length > 0);
  assert.ok(m1.benchNumber >= 1 && m1.benchNumber <= 12);
  assert.notEqual(m1.benchNumber, m2.benchNumber);
});

test('getInteractionMatrix covers all 16 archetype combinations in every environment', () => {
  for (const env of ['thiory', 'joj', 'free'] as const) {
    const matrix = getInteractionMatrix(env);
    assert.equal(matrix.length, 4);
    for (const row of matrix) {
      assert.equal(row.cells.length, 4);
      for (const cell of row.cells) {
        assert.ok(cell.title.length > 0);
        assert.ok(['calm', 'lively', 'tense', 'quarrel'].includes(cell.level));
      }
    }
  }

  // Explicitly verify swapping a Good student beside a Funny student works
  const swapped = swapStudents(INITIAL_STUDENTS, 'stu-01', 'stu-09');
  const [goodMate, funnyMate] = getBenchStudents(swapped, 5);
  const chem = computeBenchChemistry(goodMate, funnyMate, 'thiory');
  assert.equal(chem.title, 'Balanced Duo');
});
