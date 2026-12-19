import assert from 'node:assert/strict';
import test from 'node:test';
import { autoInk } from './animeKit';
import { buildStudentAnimeSpec, FACULTY_ANIME, getAnimeExpressionForEnv } from './oakridgeCast';
import {
  getShotAtTime,
  getShotStartTime,
  getSubtitleAtTime,
  getTotalStoryDuration,
  STORY_SHOTS,
} from './oakridgeStory';
import { INITIAL_STUDENTS } from '../data/characters';

test('autoInk computes deterministic Irotore colored ink', () => {
  assert.equal(autoInk('#18161B'), 'rgb(20, 24, 40)');
  assert.equal(autoInk('#F4ECDA'), 'rgb(34, 40, 56)');
  const goldInk = autoInk('#F2C14E');
  assert.match(goldInk, /^rgb\(\d+, \d+, \d+\)$/);
  assert.equal(goldInk, autoInk('#f2c14e'));
});

test('faculty anime specs match Mr. Joj Sir and Mr. Thiory', () => {
  assert.equal(FACULTY_ANIME.joj.name, 'Mr. Joj Sir');
  assert.equal(FACULTY_ANIME.joj.glasses, 'tortoise');
  assert.equal(FACULTY_ANIME.joj.hairFront, 'joj_gentleman');
  assert.equal(FACULTY_ANIME.thiory.name, 'Mr. Thiory');
  assert.equal(FACULTY_ANIME.thiory.outfit, 'waistcoat');
  assert.equal(FACULTY_ANIME.thiory.chalkDust, true);
});

test('all 24 students map to anime specs with exact 4/8/4/8 split across 12 benches', () => {
  assert.equal(INITIAL_STUDENTS.length, 24);
  const counts = { good: 0, funny: 0, quiet: 0, brilliant: 0 };
  const benches = new Map<number, number>();
  for (const s of INITIAL_STUDENTS) {
    counts[s.archetype]++;
    benches.set(s.benchNumber, (benches.get(s.benchNumber) ?? 0) + 1);
    const spec = buildStudentAnimeSpec(s);
    assert.equal(spec.id, s.id);
    assert.equal(spec.name, s.name);
    const expr = getAnimeExpressionForEnv('student', s.archetype, 'thiory', s.rollNumber);
    assert.ok(expr.eyes);
  }
  assert.deepEqual(counts, { good: 4, funny: 8, quiet: 4, brilliant: 8 });
  assert.equal(benches.size, 12);
  for (const cnt of benches.values()) assert.equal(cnt, 2);
});

test('story shots cover a continuous positive timeline with valid subtitles', () => {
  assert.equal(STORY_SHOTS.length, 14);
  const total = getTotalStoryDuration();
  assert.ok(total > 35 && total < 60);

  for (let i = 0; i < STORY_SHOTS.length; i++) {
    const shot = STORY_SHOTS[i];
    assert.equal(shot.index, i + 1);
    assert.ok(shot.duration > 0);
    assert.ok(shot.words.length > 0);
    const start = getShotStartTime(shot.id);
    const hit = getShotAtTime(start + 0.1);
    assert.equal(hit.shot.id, shot.id);
    assert.ok(getSubtitleAtTime(shot, 0) === 0);
    assert.ok(getSubtitleAtTime(shot, shot.duration) === shot.words.length - 1);
  }

  // Wrap-around check
  assert.equal(getShotAtTime(total + 0.1).shot.id, STORY_SHOTS[0].id);
});
