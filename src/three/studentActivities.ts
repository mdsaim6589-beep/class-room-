import { EnvironmentMode, Student } from '../types/classroom';
import { hash, idle, periodicHit } from './ricksAnim';

export type PuppetFace =
  | 'calm'
  | 'thinking'
  | 'talking'
  | 'grin'
  | 'laugh'
  | 'sleeping'
  | 'angry'
  | 'shock'
  | 'smug';

export type StudentActivityKind =
  | 'sleeping'
  | 'talking_friend'
  | 'thinking'
  | 'writing'
  | 'raising_hand'
  | 'debating'
  | 'sketching'
  | 'nudging_sleeper'
  | 'listening';

export interface TeacherAwareness {
  x: number;
  z: number;
  headingRad: number;
  isWritingBoard: boolean;
}

/**
 * Real-classroom teacher line-of-sight awareness:
 * Returns `true` when the active teacher is facing the class and watching/approaching this bench
 * (so chatty students stay quiet and pretend to study).
 * Returns `false` when the teacher's back is turned writing on the chalkboard OR the teacher has
 * walked past their row in the aisle (so chatty students immediately lean in and start chatting!).
 */
export function isTeacherWatchingStudent(
  studentX: number,
  studentZ: number,
  teacher: TeacherAwareness | null | undefined,
): boolean {
  if (!teacher) return false;
  // Teacher's back is turned to the class while writing on the board -> students start chatting!
  if (teacher.isWritingBoard) return false;
  // Teacher has walked past this student's row -> student is behind teacher's back -> starts chatting!
  if (teacher.z > studentZ - 0.15) return false;

  const dx = studentX - teacher.x;
  const dz = studentZ - teacher.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return true;

  // Teacher's facing unit vector in world (X, Z)
  const fwdX = Math.sin(teacher.headingRad);
  const fwdZ = Math.cos(teacher.headingRad);
  const dot = (dx * fwdX + dz * fwdZ) / dist;

  // Teacher is facing toward this student's bench
  return dot > 0.25;
}

export type StudentSubGesture =
  | 'default'
  | 'whisper_palm'
  | 'point_explain'
  | 'laugh_bounce'
  | 'chin_prop'
  | 'window_gaze'
  | 'desk_stretch'
  | 'eager_wave'
  | 'friendly_wave'
  | 'startled_write'
  | 'nudge_poke'
  | 'sleep_stir'
  | 'notebook_tap';

export interface StudentGestureFrame {
  activity: StudentActivityKind;
  subGesture: StudentSubGesture;
  label: string;
  face: PuppetFace;
  /** Torso forward/back lean (radians; positive = leaning forward toward desk). */
  lean: number;
  /** Torso Y rotation in local student space (positive = turn left, negative = turn right). */
  torsoYaw: number;
  /** Sideways torso tilt (radians). */
  sideTilt: number;
  /** Squash & stretch vertical scale (1 = rest). */
  sy: number;
  /** Natural world-space head yaw in local student space (NEVER camera-billboarded!). */
  headYaw: number;
  /** Head pitch (positive = looking down toward notebook/table; negative = looking up). */
  headPitch: number;
  /** Head roll tilt Z (radians). */
  headTilt: number;
  /** True when sleeping head lays directly onto folded forearms resting on wooden table. */
  headOnTable: boolean;
  /** Blink factor 0..1 (1 = eyelids closed). */
  blink: number;
  /** Left arm [shoulderPitch, shoulderOut, elbowPitch, elbowIn] in radians. */
  armL: [number, number, number, number];
  /** Right arm [shoulderPitch, shoulderOut, elbowPitch, elbowIn] in radians. */
  armR: [number, number, number, number];
  /** Optional subtle floating comic cue (always 'none' per clean classroom preference). */
  cue: 'zzz' | 'think' | 'laugh' | 'none';
}

/**
 * Individualized default activity assignment for every student in Room 204.
 * - 2 backbenchers sleeping with head laid directly onto table (Kofi 11A & Felix 10B)
 * - Side-talking / debating bench pairs who FACE EACH OTHER, whisper, talk calmly, and laugh
 * - Deep thinkers looking toward the window, propping chin, or stretching gently
 * - Attentive writers, sketchers, hand-raiser, and sleeper-nudger
 */
const BASE_STUDENT_ACTIVITY: Record<string, StudentActivityKind> = {
  // Row 1 (Front)
  'stu-01': 'writing',
  'stu-02': 'raising_hand',
  'stu-03': 'debating',
  'stu-04': 'debating',
  'stu-05': 'writing',
  'stu-06': 'sketching',

  // Row 2
  'stu-07': 'thinking',
  'stu-08': 'thinking',
  'stu-09': 'talking_friend',
  'stu-10': 'talking_friend',
  'stu-11': 'thinking',
  'stu-12': 'talking_friend',

  // Row 3
  'stu-13': 'listening',
  'stu-14': 'thinking',
  'stu-15': 'talking_friend',
  'stu-16': 'talking_friend',
  'stu-17': 'debating',
  'stu-18': 'debating',

  // Row 4 (Backbenchers)
  'stu-19': 'thinking',
  'stu-20': 'sleeping',
  'stu-21': 'sleeping',
  'stu-22': 'nudging_sleeper',
  'stu-23': 'talking_friend',
  'stu-24': 'talking_friend',
};

export function getStudentActivity(
  student: Pick<Student, 'id' | 'archetype' | 'benchNumber' | 'rollNumber'>,
  env: EnvironmentMode,
  teacherWatching = false,
): StudentActivityKind {
  const base = BASE_STUDENT_ACTIVITY[student.id] ?? 'listening';

  if (env === 'free') {
    if (student.id === 'stu-01' || student.id === 'stu-02') return 'talking_friend';
    if (student.id === 'stu-05') return 'talking_friend';
    return base;
  }

  // Real-classroom behavior: chatty / debating students ONLY chat when the teacher has passed them
  // or turned their back to write on the board! When the teacher is facing/watching them, they act studious.
  if (teacherWatching && (base === 'talking_friend' || base === 'debating')) {
    return student.rollNumber % 2 === 0 ? 'writing' : 'listening';
  }

  if (env === 'joj') {
    if (student.id === 'stu-21') return 'sleeping'; // 1 sleepy backbencher still napping on desk
    if (student.id === 'stu-22') return 'nudging_sleeper';
    if (student.id === 'stu-05') return 'raising_hand'; // Eager Q&A during Mr. Joj Sir's warm visit!
    if (base === 'thinking') return 'thinking';
    if (base === 'talking_friend' || base === 'debating') {
      // Even during Mr. Joj Sir's visit, quiet whispers happen once he passes or turns to the board!
      return teacherWatching ? 'listening' : 'talking_friend';
    }
    if (base === 'writing' || base === 'sketching') return 'writing';
    return 'listening';
  }

  return base;
}

export function getActivityLabel(activity: StudentActivityKind): string {
  switch (activity) {
    case 'sleeping':
      return 'Sleeping on desk';
    case 'talking_friend':
      return 'Chatting & laughing with friend';
    case 'thinking':
      return 'Deep in thought';
    case 'writing':
      return 'Writing notes';
    case 'raising_hand':
      return 'Raising hand';
    case 'debating':
      return 'Debating benchmate';
    case 'sketching':
      return 'Quietly sketching';
    case 'nudging_sleeper':
      return 'Nudging sleepy friend';
    case 'listening':
      return 'Listening to teacher';
  }
}

/**
 * Computes natural eye blink (0 open, 1 closed) every ~3.5-5 seconds deterministically.
 */
function naturalBlink(tSec: number, seed: number): number {
  const period = 3.8 + hash(seed * 9.1) * 1.9;
  const phase = (tSec + hash(seed * 3.7) * period) % period;
  if (phase < 0.14) {
    return Math.sin((phase / 0.14) * Math.PI);
  }
  return 0;
}

/**
 * Evaluates a student's complete, collision-safe 3D pose in natural local space.
 *
 * Local Student Coordinate Convention:
 * - Student root is rotated by Math.PI around Y, so local +Z faces the CHALKBOARD (-Z world).
 * - Local +X is student's LEFT (world -X). Local -X is student's RIGHT (world +X).
 * - Seat A turns toward Seat B (local -X) => `towardMateYaw = -1`.
 * - Seat B turns toward Seat A (local +X) => `towardMateYaw = +1`.
 */
export function evaluateStudentGesture(
  student: Pick<Student, 'id' | 'rollNumber' | 'seat' | 'archetype' | 'benchNumber'>,
  env: EnvironmentMode,
  tSec: number,
  teacherLocalYaw = 0,
  teacherWatching = false,
): StudentGestureFrame {
  const f = tSec * 30;
  const seed = student.rollNumber * 1.37;
  const phaseFrames = Math.floor(hash(student.rollNumber * 17) * 90);
  const base = BASE_STUDENT_ACTIVITY[student.id] ?? 'listening';
  const activity = getStudentActivity(student, env, teacherWatching);
  const wasCaughtChatting =
    teacherWatching && env !== 'free' && (base === 'talking_friend' || base === 'debating');
  // Seat A turns negative-Y (toward local -X = Seat B); Seat B turns positive-Y (toward local +X = Seat A)
  const towardMateYaw = student.seat === 'A' ? -1 : 1;
  const gentleIdle = idle(f, seed, 1);
  const blink = naturalBlink(tSec, seed);

  switch (activity) {
    case 'sleeping': {
      // Backbencher folds arms flat into a desk pillow and rests cheek peacefully DOWN onto forearms.
      // Kofi (stu-21) reacts with a tiny sleepy stir synced to Toby's (stu-22) nudge cycle!
      const snore = Math.sin(tSec * 1.15 + seed) * 0.5 + 0.5;
      const tobyNudge = student.id === 'stu-21' ? periodicHit(f, 84, 14, 12) : 0;
      const headTurnSide = student.id === 'stu-21' ? 1.10 : -1.06;
      return {
        activity,
        subGesture: tobyNudge > 0.25 ? 'sleep_stir' : 'default',
        label: getActivityLabel(activity),
        face: 'sleeping',
        lean: 0.70 + snore * 0.022 - tobyNudge * 0.03,
        torsoYaw: towardMateYaw * (0.06 + 0.05 * tobyNudge),
        sideTilt: -headTurnSide * 0.04,
        sy: 0.99 + snore * 0.024 + tobyNudge * 0.015,
        headYaw: headTurnSide - tobyNudge * 0.14,
        headPitch: 0.56 - tobyNudge * 0.05,
        headTilt: headTurnSide * 0.24,
        headOnTable: true,
        blink: 1,
        armL: [-0.95, 0.24, -0.58, 0.95],
        armR: [-0.95, -0.24, -0.58, -0.95],
        cue: 'none',
      };
    }

    case 'talking_friend': {
      // Rich 12-second interactive classroom conversation cycle:
      // 0.0..2.2s: Seat A whispers behind cupped palm (or waves cheerfully in free mode)
      // 2.2..5.2s: Seat A speaks & gestures expressively to Seat B
      // 5.2..7.8s: Seat B whispers / replies animatedly to Seat A
      // 7.8..9.6s: Shared laugh beat! Both squint-laugh & bounce shoulders
      // 9.6..12.0s: Brief front check / calm settle
      const cycleSec = 12.0;
      const benchPhase = hash(student.benchNumber * 31.7) * cycleSec;
      const localT = (tSec + benchPhase) % cycleSec;

      const isLaughing = localT >= 7.8 && localT < 9.6;
      const isWhisperA = student.seat === 'A' && localT >= 0.3 && localT < 2.3 && env !== 'free';
      const isWhisperB = student.seat === 'B' && localT >= 5.2 && localT < 6.6 && env !== 'free';
      const isWhispering = isWhisperA || isWhisperB;
      const isFriendlyWave = env === 'free' && student.benchNumber <= 3 && localT >= 0.4 && localT < 2.6;
      const isMyTurn =
        (student.seat === 'A' && localT >= 0.3 && localT < 5.2) ||
        (student.seat === 'B' && localT >= 5.2 && localT < 7.8);
      const isQuietCheck = localT >= 9.6;

      const laughBounce = isLaughing ? Math.abs(Math.sin(tSec * 11.5 + seed)) : 0;
      const talkMouthOpen = isMyTurn && Math.sin(tSec * 9.0 + seed) > 0.12;

      const face: PuppetFace = isLaughing
        ? 'laugh'
        : isWhispering
          ? talkMouthOpen
            ? 'talking'
            : 'smug'
          : isMyTurn
            ? talkMouthOpen
              ? 'talking'
              : 'grin'
            : isQuietCheck
              ? 'calm'
              : 'grin';

      const subGesture: StudentSubGesture = isLaughing
        ? 'laugh_bounce'
        : isFriendlyWave
          ? 'friendly_wave'
          : isWhispering
            ? 'whisper_palm'
            : isMyTurn
              ? 'point_explain'
              : 'default';

      // Face each other directly! Seat A turns right (-Y), Seat B turns left (+Y)
      const engage = isQuietCheck ? 0.48 : 1.0;
      const torsoYaw = towardMateYaw * (0.28 + 0.12 * engage);
      const headYaw = towardMateYaw * (0.52 + 0.36 * engage);

      return {
        activity,
        subGesture,
        label: getActivityLabel(activity),
        face,
        lean: 0.08 + (isLaughing ? -0.05 * laughBounce : isWhispering ? 0.06 : 0.03 * engage),
        torsoYaw,
        sideTilt: towardMateYaw * (isWhispering ? 0.08 : 0.05 * engage),
        sy: 1 + 0.03 * laughBounce,
        headYaw,
        headPitch: isLaughing ? -0.14 - 0.06 * laughBounce : isWhispering ? 0.08 : 0.04,
        headTilt: isLaughing ? -towardMateYaw * 0.10 : towardMateYaw * 0.05,
        headOnTable: false,
        blink: isLaughing ? 0.85 : blink,
        armL:
          towardMateYaw > 0
            ? [-1.10 - (isMyTurn ? 0.14 * Math.sin(tSec * 5) : 0), 0.18, -0.84, 0.36]
            : [-1.04, 0.12, -0.82, 0.30],
        armR:
          towardMateYaw < 0
            ? [-1.10 - (isMyTurn ? 0.14 * Math.sin(tSec * 5) : 0), -0.18, -0.84, -0.36]
            : [-1.04, -0.12, -0.82, -0.30],
        cue: 'none',
      };
    }

    case 'debating': {
      // Focused academic discussion facing benchmate, alternating points, notebook citations & wry chuckles
      const cycleSec = 9.6;
      const benchPhase = hash(student.benchNumber * 19.3) * cycleSec;
      const localT = (tSec + benchPhase) % cycleSec;
      const isLaughing = localT >= 8.2 && localT < 9.3;
      const myTurn =
        (student.seat === 'A' && localT >= 1.8 && localT < 4.9) ||
        (student.seat === 'B' && localT >= 4.9 && localT < 8.0);
      const citingNotebook = myTurn && ((localT % 3.1) > 1.8);
      const jab = myTurn ? Math.max(0, Math.sin(tSec * 6.5 + seed)) : 0;
      const laughBounce = isLaughing ? Math.abs(Math.sin(tSec * 10.5)) : 0;

      const face: PuppetFace = isLaughing
        ? 'laugh'
        : myTurn
          ? Math.sin(tSec * 8.5) > 0.18
            ? 'talking'
            : 'angry'
          : localT < 1.8
            ? 'thinking'
            : 'smug';

      const subGesture: StudentSubGesture = isLaughing
        ? 'laugh_bounce'
        : citingNotebook
          ? 'notebook_tap'
          : myTurn
            ? 'point_explain'
            : 'chin_prop';

      return {
        activity,
        subGesture,
        label: getActivityLabel(activity),
        face,
        lean: 0.12 + 0.04 * jab,
        torsoYaw: towardMateYaw * 0.38,
        sideTilt: towardMateYaw * 0.05,
        sy: 1 + 0.025 * (jab + laughBounce),
        headYaw: towardMateYaw * 0.86,
        headPitch: isLaughing ? -0.12 : citingNotebook ? 0.18 : 0.05,
        headTilt: towardMateYaw * 0.04,
        headOnTable: false,
        blink: isLaughing ? 0.85 : blink,
        armL:
          towardMateYaw > 0
            ? [-1.05 - 0.22 * jab, 0.22, -0.68, 0.35]
            : [-0.76, 0.10, -0.62, 0.35],
        armR:
          towardMateYaw < 0
            ? [-1.05 - 0.22 * jab, -0.22, -0.68, -0.35]
            : [-0.76, -0.10, -0.62, -0.35],
        cue: 'none',
      };
    }

    case 'thinking': {
      // Expressive variety across thinkers: chin-prop contemplation, window gazing, notebook tapping & occasional stretch!
      const muse = periodicHit(f, 120, phaseFrames, 40);
      const stretchCycle = (tSec + hash(student.rollNumber * 7.3) * 18) % 18;
      const isStretching =
        (env === 'free' || student.id === 'stu-07' || student.id === 'stu-19') &&
        stretchCycle > 14.8 &&
        stretchCycle < 17.0;
      const isWindowSide = student.benchNumber === 4 || student.benchNumber === 10;
      const lookWindow = isWindowSide ? 0.42 : -0.22;
      const subGesture: StudentSubGesture = isStretching
        ? 'desk_stretch'
        : isWindowSide
          ? stretchCycle < 10.5
            ? 'window_gaze'
            : 'chin_prop'
          : student.benchNumber % 2 === 0
            ? 'chin_prop'
            : 'notebook_tap';

      return {
        activity,
        subGesture,
        label: getActivityLabel(activity),
        face: isStretching ? 'calm' : 'thinking',
        lean: isStretching ? -0.02 : 0.08 + 0.02 * muse,
        torsoYaw: isStretching ? 0 : lookWindow * 0.35,
        sideTilt: isStretching ? 0.03 * Math.sin(tSec * 2) : -0.04 * muse,
        sy: 1 + (isStretching ? 0.028 : 0.012 * gentleIdle),
        headYaw: isStretching ? 0.08 : lookWindow + Math.sin(tSec * 0.45 + seed) * 0.12,
        headPitch: isStretching ? -0.14 : -0.08 - 0.06 * muse,
        headTilt: isStretching ? 0.08 : -0.11 - 0.04 * muse,
        headOnTable: false,
        blink,
        armL: [-0.70, 0.12, -0.62, 0.45],
        armR: [-1.22 - 0.05 * muse, -0.18, -1.25, -0.52],
        cue: 'none',
      };
    }

    case 'raising_hand': {
      // Looks straight at the teacher/board and raises right gloved hand eagerly with polite finger wave
      const handUp = periodicHit(f, 130, phaseFrames, 54);
      return {
        activity,
        subGesture: handUp > 0.35 ? 'eager_wave' : 'default',
        label: getActivityLabel(activity),
        face: handUp > 0.35 ? 'grin' : 'calm',
        lean: 0.05 - 0.03 * handUp,
        torsoYaw: teacherLocalYaw * 0.25,
        sideTilt: -0.04 * handUp,
        sy: 1 + 0.028 * handUp,
        headYaw: teacherLocalYaw * 0.58,
        headPitch: -0.07,
        headTilt: 0.04 * handUp,
        headOnTable: false,
        blink,
        armL: [-0.74, 0.12, -0.62, 0.44],
        armR: [-0.80 - 1.72 * handUp, -0.14 - 0.08 * handUp, -0.68 + 0.52 * handUp, -0.25 + 0.2 * handUp],
        cue: 'none',
      };
    }

    case 'nudging_sleeper': {
      // Toby Grant (11B): watches teacher nervously, then leans sideways to nudge sleeping Kofi (11A)!
      const nudge = periodicHit(f, 84, 14, 12);
      const lookAtKofi = nudge > 0.16 || Math.sin(tSec * 0.85) < -0.15;
      return {
        activity,
        subGesture: nudge > 0.2 ? 'nudge_poke' : 'default',
        label: getActivityLabel(activity),
        face: lookAtKofi ? 'smug' : 'shock',
        lean: 0.09,
        torsoYaw: lookAtKofi ? towardMateYaw * 0.34 : teacherLocalYaw * 0.2,
        sideTilt: lookAtKofi ? towardMateYaw * 0.08 : 0,
        sy: 1 + 0.02 * nudge,
        headYaw: lookAtKofi ? towardMateYaw * 0.78 : teacherLocalYaw * 0.5,
        headPitch: lookAtKofi ? 0.24 : -0.05,
        headTilt: lookAtKofi ? towardMateYaw * 0.08 : -0.03,
        headOnTable: false,
        blink,
        armL: [-0.84, 0.22 + 0.22 * nudge, -0.58, 0.35],
        armR: [-0.74, -0.12, -0.60, -0.35],
        cue: 'none',
      };
    }

    case 'writing':
    case 'sketching': {
      // Looks DOWN at open notebook while writing realistic lines, occasionally glancing up at the chalkboard
      const scribble = Math.sin(tSec * 5.8 + seed);
      const lookBoard = Math.sin(tSec * 0.55 + seed) > 0.58;
      return {
        activity,
        subGesture: wasCaughtChatting ? 'startled_write' : 'default',
        label: getActivityLabel(activity),
        face: wasCaughtChatting && lookBoard ? 'shock' : 'calm',
        lean: lookBoard ? 0.05 : 0.17,
        torsoYaw: lookBoard ? teacherLocalYaw * 0.2 : 0.03 * gentleIdle,
        sideTilt: 0.02 * scribble,
        sy: 1 + 0.01 * gentleIdle,
        headYaw: lookBoard ? teacherLocalYaw * 0.5 : 0.04 * gentleIdle,
        headPitch: lookBoard ? -0.05 : 0.36,
        headTilt: lookBoard ? -0.03 : 0.05,
        headOnTable: false,
        blink,
        armL: [-1.34, 0.16, -0.78, 0.45],
        armR: [-1.36 + scribble * 0.05, -0.16 + scribble * 0.05, -0.80, -0.45],
        cue: 'none',
      };
    }

    case 'listening':
    default: {
      // Looks naturally forward at chalkboard / walking teacher with periodic nods
      const nod = periodicHit(f, 125, phaseFrames, 10);
      return {
        activity,
        subGesture: wasCaughtChatting ? 'startled_write' : 'default',
        label: getActivityLabel(activity),
        face: env === 'joj' ? 'grin' : 'calm',
        lean: 0.04 + 0.025 * nod,
        torsoYaw: teacherLocalYaw * 0.24,
        sideTilt: 0,
        sy: 1 + 0.012 * gentleIdle,
        headYaw: teacherLocalYaw * 0.62 + 0.05 * gentleIdle,
        headPitch: -0.04 + 0.09 * nod,
        headTilt: 0.025 * gentleIdle,
        headOnTable: false,
        blink,
        armL: [-0.76, 0.14, -0.66, 0.44],
        armR: [-0.76, -0.14, -0.66, -0.44],
        cue: 'none',
      };
    }
  }
}
