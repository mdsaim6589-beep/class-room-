import {
  Archetype,
  BenchChemistry,
  ChemistryLevel,
  ClassroomMetrics,
  ClassroomMoment,
  EnvironmentMode,
  Student,
} from '../types/classroom';

export const ARCHETYPE_ORDER: Archetype[] = ['good', 'funny', 'quiet', 'brilliant'];

export const ARCHETYPE_META: Record<
  Archetype,
  {
    label: string;
    shortLabel: string;
    color: string;
    softBg: string;
    borderColor: string;
    expectedCount: number;
    summary: string;
  }
> = {
  good: {
    label: 'Good & Polite',
    shortLabel: 'Good',
    color: '#1F6E54',
    softBg: '#E7F3EE',
    borderColor: '#BBDACD',
    expectedCount: 4,
    summary: 'Respectful, disciplined, and steady students who help keep the classroom calm.',
  },
  funny: {
    label: 'Funny & Jokers',
    shortLabel: 'Funny',
    color: '#A9600E',
    softBg: '#FBF1E3',
    borderColor: '#EBD1AD',
    expectedCount: 8,
    summary: 'Playful pranksters always cracking jokes and teasing friends behind notebooks.',
  },
  quiet: {
    label: 'Quiet & Silent',
    shortLabel: 'Quiet',
    color: '#3A5B7A',
    softBg: '#EAF0F6',
    borderColor: '#C2D2E1',
    expectedCount: 4,
    summary: 'Deeply silent classmates who barely speak and prefer reading or window watching.',
  },
  brilliant: {
    label: 'Brilliant & Quarrelsome',
    shortLabel: 'Brilliant',
    color: '#A1322E',
    softBg: '#F9EAE9',
    borderColor: '#E5BFBC',
    expectedCount: 8,
    summary: 'Exceptionally sharp minds whose tempers spark constant arguments with peers.',
  },
};

export const ENVIRONMENT_META: Record<
  EnvironmentMode,
  {
    id: EnvironmentMode;
    label: string;
    shortLabel: string;
    boardHeading: string;
    boardLines: string[];
    ambientTone: string;
    atmosphereNote: string;
    overlayClass: string;
    boardTint: string;
  }
> = {
  thiory: {
    id: 'thiory',
    label: "Mr. Thiory's Physics Class",
    shortLabel: 'Mr. Thiory',
    boardHeading: 'Mechanics — Test Friday',
    boardLines: ['F = m · a   (NO TALKING)', 'v² = u² + 2as', 'Rule: Back wall for whispers'],
    ambientTone: 'Tense & Strict',
    atmosphereNote: 'Angry tone and ruler taps keep tension high; funny students sneak jokes while brilliant peers bristle.',
    overlayClass: 'bg-[#2C2017]/22',
    boardTint: 'bg-[#1C2F28]',
  },
  joj: {
    id: 'joj',
    label: "Mr. Joj Sir's Quiet Visit",
    shortLabel: 'Mr. Joj Sir',
    boardHeading: 'A Quiet Morning Note',
    boardLines: ['"Listen gently, think clearly."', 'Respect grows in stillness.', 'Welcome to Room 204'],
    ambientTone: 'Calm & Respectful',
    atmosphereNote: 'Soft sunlight and quiet grace settle the hall. Arguments stop instantly and shy students relax.',
    overlayClass: 'bg-[#F5E8C8]/18',
    boardTint: 'bg-[#223B32]',
  },
  free: {
    id: 'free',
    label: 'Free Period (No Teacher)',
    shortLabel: 'Free Period',
    boardHeading: 'Unattended — Period 4',
    boardLines: ['Next: Optics Lab (11:15)', 'Back row joke count: rising', 'Please settle before bell'],
    ambientTone: 'Lively & Unfiltered',
    atmosphereNote: 'With nobody at the podium, jokes echo loudly, rivalries erupt, and quiet corners stay hushed.',
    overlayClass: 'bg-[#E9DFC9]/14',
    boardTint: 'bg-[#253D34]',
  },
};

export function getBenchStudents(students: Student[], benchNumber: number): Student[] {
  return students
    .filter((s) => s.benchNumber === benchNumber)
    .sort((a, b) => a.seat.localeCompare(b.seat));
}

function pairKey(a: Archetype, b: Archetype): string {
  return [a, b].sort().join('+');
}

interface PairProfile {
  title: string;
  level: ChemistryLevel;
  baseNoise: number;
  baseQuarrel: number;
  baseHarmony: number;
  baseRisk: number;
  description: Record<EnvironmentMode, string>;
}

const PAIR_PROFILES: Record<string, PairProfile> = {
  'good+good': {
    title: 'Model Bench',
    level: 'calm',
    baseNoise: 10,
    baseQuarrel: 5,
    baseHarmony: 95,
    baseRisk: 5,
    description: {
      thiory: 'Neat notes, upright posture, completely safe from Mr. Thiory’s ruler.',
      joj: 'Warm respectful smiles that make Mr. Joj Sir quietly proud.',
      free: 'Peaceful catch-up study and helping classmates organize sheets.',
    },
  },
  'good+quiet': {
    title: 'Gentle Sanctuary',
    level: 'calm',
    baseNoise: 8,
    baseQuarrel: 5,
    baseHarmony: 90,
    baseRisk: 5,
    description: {
      thiory: 'Good student quietly shields the silent partner from sudden questions.',
      joj: 'Calmest corner of the hall; comfortable shared stillness.',
      free: 'Soft companionship with zero pressure to speak aloud.',
    },
  },
  'funny+good': {
    title: 'Balanced Duo',
    level: 'lively',
    baseNoise: 42,
    baseQuarrel: 12,
    baseHarmony: 72,
    baseRisk: 38,
    description: {
      thiory: 'Good student keeps nudging the joker to stop smirking before getting caught.',
      joj: 'Gentle restraint turns jokes into quiet polite grins.',
      free: 'Lighthearted laughter tempered by calm reminders.',
    },
  },
  'brilliant+good': {
    title: 'Mediated Tension',
    level: 'tense',
    baseNoise: 28,
    baseQuarrel: 35,
    baseHarmony: 68,
    baseRisk: 28,
    description: {
      thiory: 'Patient benchmate softens sharp muttering before Mr. Thiory overhears.',
      joj: 'Balanced focus — the brilliant mind listens carefully under Mr. Joj Sir.',
      free: 'Calm advice keeps sharp academic pride from boiling into a fight.',
    },
  },
  'quiet+quiet': {
    title: 'Silent Corner',
    level: 'calm',
    baseNoise: 3,
    baseQuarrel: 2,
    baseHarmony: 84,
    baseRisk: 8,
    description: {
      thiory: 'Absolute hush; both avoid eye contact and turn pages silently.',
      joj: 'Serene comfort near the window light — pure stillness.',
      free: 'A quiet pocket of reading and sketching untouched by class chaos.',
    },
  },
  'funny+quiet': {
    title: 'Odd Couple',
    level: 'lively',
    baseNoise: 36,
    baseQuarrel: 10,
    baseHarmony: 58,
    baseRisk: 35,
    description: {
      thiory: 'Joker whispers goofy faces behind a book while the quiet partner says nothing.',
      joj: 'The jokes pause naturally, giving the quiet student an easy breath.',
      free: 'One keeps inventing punchlines hoping for a single rare smile.',
    },
  },
  'funny+funny': {
    title: 'Comedy Zone',
    level: 'tense',
    baseNoise: 82,
    baseQuarrel: 18,
    baseHarmony: 76,
    baseRisk: 88,
    description: {
      thiory: 'Whispered impressions and muffled giggles — prime target for punishment.',
      joj: 'Forced straight faces and quiet respect until the headmaster passes.',
      free: 'Unstoppable jokes, sound effects, and laughter bouncing across aisles.',
    },
  },
  'brilliant+funny': {
    title: 'Wit & Sarcasm',
    level: 'lively',
    baseNoise: 58,
    baseQuarrel: 48,
    baseHarmony: 52,
    baseRisk: 62,
    description: {
      thiory: 'Sharp eye-rolls meet whispered teasing — risky under an angry teacher.',
      joj: 'Both tone it down smoothly when calm leadership watches the room.',
      free: 'Hilarious commentary fuels fiery bragging and witty comebacks.',
    },
  },
  'brilliant+quiet': {
    title: 'Cold Distance',
    level: 'tense',
    baseNoise: 18,
    baseQuarrel: 40,
    baseHarmony: 36,
    baseRisk: 32,
    description: {
      thiory: 'Quiet student shrinks away while sharp frustration simmers next door.',
      joj: 'Noticeably softer; both stay respectful and composed.',
      free: 'Silent partner stays quiet to avoid triggering an abrupt argument.',
    },
  },
  'brilliant+brilliant': {
    title: 'Rivalry Spark',
    level: 'quarrel',
    baseNoise: 66,
    baseQuarrel: 90,
    baseHarmony: 22,
    baseRisk: 78,
    description: {
      thiory: 'Fierce whispered quarrels over formulas right beneath an impatient gaze.',
      joj: 'Temporary truce — pride yields to respect for Mr. Joj Sir’s quiet tone.',
      free: 'Loud debates, red pens crossing out proofs, and colliding egos.',
    },
  },
};

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function computeBenchChemistry(
  studentA: Student,
  studentB: Student,
  env: EnvironmentMode,
): BenchChemistry {
  const profile = PAIR_PROFILES[pairKey(studentA.archetype, studentB.archetype)];

  const envMultipliers = {
    thiory: { noise: 0.78, quarrel: 0.95, harmony: 0.72, risk: 1.12 },
    joj: { noise: 0.34, quarrel: 0.28, harmony: 1.25, risk: 0.14 },
    free: { noise: 1.18, quarrel: 1.18, harmony: 0.92, risk: 0.08 },
  }[env];

  const effectiveLevel: ChemistryLevel =
    env === 'joj' && profile.level === 'quarrel'
      ? 'calm'
      : env === 'joj' && profile.level === 'tense'
        ? 'calm'
        : env === 'free' && profile.level === 'tense'
          ? 'lively'
          : profile.level;

  const effectiveTitle =
    env === 'joj' && profile.level === 'quarrel'
      ? 'Rivalry Paused'
      : env === 'joj' && profile.level === 'tense'
        ? `${profile.title} · Calm`
        : profile.title;

  return {
    benchNumber: studentA.benchNumber,
    title: effectiveTitle,
    level: effectiveLevel,
    description: profile.description[env],
    noiseScore: clamp(profile.baseNoise * envMultipliers.noise),
    quarrelScore: clamp(profile.baseQuarrel * envMultipliers.quarrel),
    harmonyScore: clamp(profile.baseHarmony * envMultipliers.harmony),
    punishmentRisk: clamp(profile.baseRisk * envMultipliers.risk),
  };
}

export function computeClassroomMetrics(
  students: Student[],
  env: EnvironmentMode,
): ClassroomMetrics {
  let noiseSum = 0;
  let quarrelSum = 0;
  let harmonySum = 0;
  let riskSum = 0;
  let quarrelBenches = 0;
  let comedyBenches = 0;
  let quietBenches = 0;
  let harmoniousBenches = 0;

  for (let b = 1; b <= 12; b++) {
    const pair = getBenchStudents(students, b);
    if (pair.length < 2) continue;
    const chem = computeBenchChemistry(pair[0], pair[1], env);
    noiseSum += chem.noiseScore;
    quarrelSum += chem.quarrelScore;
    harmonySum += chem.harmonyScore;
    riskSum += chem.punishmentRisk;

    if (chem.quarrelScore >= 60) quarrelBenches++;
    if (pair.some((s) => s.archetype === 'funny') && chem.noiseScore >= 30) comedyBenches++;
    if (pair.every((s) => s.archetype === 'quiet') || chem.noiseScore <= 12) quietBenches++;
    if (chem.harmonyScore >= 75) harmoniousBenches++;
  }

  const avgNoise = clamp(noiseSum / 12);
  const avgQuarrel = clamp(quarrelSum / 12);
  const avgHarmony = clamp(harmonySum / 12);
  const avgRisk = clamp(riskSum / 12);

  const tension =
    env === 'thiory'
      ? clamp(avgRisk * 0.65 + avgQuarrel * 0.42 + 12)
      : env === 'joj'
        ? clamp(avgQuarrel * 0.35 + avgNoise * 0.2)
        : clamp(avgQuarrel * 0.55 + avgNoise * 0.35);

  const focus =
    env === 'joj'
      ? clamp(72 + avgHarmony * 0.24 - avgNoise * 0.2)
      : env === 'thiory'
        ? clamp(54 + avgHarmony * 0.22 - avgRisk * 0.25)
        : clamp(32 + avgHarmony * 0.3 - avgNoise * 0.35);

  const moodLabel =
    env === 'joj'
      ? 'Composed & Respectful'
      : env === 'thiory'
        ? tension >= 55
          ? 'High Tension & Restless'
          : 'Watchful & Guarded'
        : avgNoise >= 55
          ? 'Loud Jokes & Quarrels'
          : 'Animated & Relaxed';

  const moodSummary =
    env === 'joj'
      ? 'Mr. Joj Sir’s quiet presence settles every quarrel and softens the entire hall.'
      : env === 'thiory'
        ? 'Harsh rules keep eyes forward, while jokes and rivalries simmer underneath the desks.'
        : 'With no teacher at the podium, personalities collide freely across all 12 benches.';

  return {
    tension,
    harmony: avgHarmony,
    focus,
    noise: avgNoise,
    quarrelBenches,
    comedyBenches,
    quietBenches,
    harmoniousBenches,
    moodLabel,
    moodSummary,
  };
}

export function swapStudents(students: Student[], idA: string, idB: string): Student[] {
  if (idA === idB) return students;
  const studentA = students.find((s) => s.id === idA);
  const studentB = students.find((s) => s.id === idB);
  if (!studentA || !studentB) return students;

  return students.map((student) => {
    if (student.id === idA) {
      return { ...student, benchNumber: studentB.benchNumber, seat: studentB.seat };
    }
    if (student.id === idB) {
      return { ...student, benchNumber: studentA.benchNumber, seat: studentA.seat };
    }
    return student;
  });
}

export function filterStudents(
  students: Student[],
  archetypeFilter: Archetype | 'all',
  query: string,
): Student[] {
  const normalized = query.trim().toLowerCase();
  return students
    .filter((s) => (archetypeFilter === 'all' ? true : s.archetype === archetypeFilter))
    .filter((s) => {
      if (!normalized) return true;
      const hay = [
        s.name,
        s.archetype,
        `bench ${s.benchNumber}`,
        s.tagline,
        ...s.traits,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalized);
    })
    .sort((a, b) => a.rollNumber - b.rollNumber);
}

export function getArchetypeCounts(students: Student[]): Record<Archetype, number> {
  return students.reduce(
    (acc, student) => {
      acc[student.archetype] += 1;
      return acc;
    },
    { good: 0, funny: 0, quiet: 0, brilliant: 0 },
  );
}

export function pickNextMoment(
  students: Student[],
  env: EnvironmentMode,
  stepIndex: number,
  previousBench?: number,
): ClassroomMoment {
  const preferredBenches = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const rotated = preferredBenches
    .map((b) => {
      const pair = getBenchStudents(students, b);
      const chem = pair.length === 2 ? computeBenchChemistry(pair[0], pair[1], env) : null;
      return { bench: b, pair, chem };
    })
    .filter((entry) => entry.pair.length === 2 && entry.chem !== null);

  // Order lively/interesting benches to surface variety across modes
  const sorted = [...rotated].sort((a, b) => {
    if (env === 'thiory') {
      return (b.chem!.punishmentRisk + b.chem!.quarrelScore) - (a.chem!.punishmentRisk + a.chem!.quarrelScore);
    }
    if (env === 'joj') {
      return b.chem!.harmonyScore - a.chem!.harmonyScore;
    }
    return (b.chem!.noiseScore + b.chem!.quarrelScore) - (a.chem!.noiseScore + a.chem!.quarrelScore);
  });

  // Cycle across all benches, skipping previousBench when possible
  const candidatePool = sorted.length > 1 && previousBench
    ? sorted.filter((entry) => entry.bench !== previousBench)
    : sorted;
  const pick = candidatePool[stepIndex % candidatePool.length];
  const [first, second] = pick.pair;
  const speaker = stepIndex % 2 === 0 ? first : second;
  const listener = speaker.id === first.id ? second : first;

  const teacherReaction =
    env === 'thiory'
      ? speaker.archetype === 'funny'
        ? 'Mr. Thiory slaps the wooden ruler sharply against the podium and glares at the bench.'
        : speaker.archetype === 'brilliant'
          ? 'Mr. Thiory snaps, "Keep your attitude out of my physics lesson!"'
          : speaker.archetype === 'quiet'
            ? 'Mr. Thiory barely glances over, tapping chalk loudly against the board.'
            : 'Mr. Thiory grumbles faintly and moves on to the next equation.'
      : env === 'joj'
        ? speaker.archetype === 'quiet'
          ? 'Mr. Joj Sir offers a calm, reassuring nod from the doorway without breaking the silence.'
          : speaker.archetype === 'brilliant'
            ? 'Mr. Joj Sir raises one quiet hand, and the argument ends with sincere respect.'
            : 'Mr. Joj Sir smiles gently; the room stays warm, dignified, and still.'
        : 'With no teacher at the podium, the surrounding benches turn to watch the reaction.';

  const tag: ClassroomMoment['tag'] =
    env === 'joj' && speaker.archetype === 'quiet'
      ? 'Quiet Grace'
      : speaker.archetype === 'brilliant'
        ? env === 'joj'
          ? 'Observation'
          : 'Quarrel'
        : speaker.archetype === 'funny'
          ? 'Humor'
          : speaker.archetype === 'good'
            ? 'Discipline'
            : 'Quiet Grace';

  return {
    id: stepIndex + 1,
    benchNumber: pick.bench,
    speakerId: speaker.id,
    speakerName: speaker.name,
    line: speaker.dialogues[env],
    replyName: listener.name,
    replyLine: listener.dialogues[env],
    teacherReaction,
    tag,
  };
}

export function getInteractionMatrix(env: EnvironmentMode): Array<{
  row: Archetype;
  cells: Array<{ col: Archetype; title: string; level: ChemistryLevel; shortNote: string }>;
}> {
  return ARCHETYPE_ORDER.map((row) => ({
    row,
    cells: ARCHETYPE_ORDER.map((col) => {
      const profile = PAIR_PROFILES[pairKey(row, col)];
      const effectiveLevel: ChemistryLevel =
        env === 'joj' && (profile.level === 'quarrel' || profile.level === 'tense')
          ? 'calm'
          : env === 'free' && profile.level === 'tense'
            ? 'lively'
            : profile.level;
      return {
        col,
        title: profile.title,
        level: effectiveLevel,
        shortNote:
          env === 'joj'
            ? effectiveLevel === 'calm'
              ? 'Calm under Mr. Joj Sir'
              : 'Gentle quiet smiles'
            : env === 'thiory'
              ? profile.baseRisk >= 60
                ? 'High punishment risk'
                : effectiveLevel === 'quarrel'
                  ? 'Simmering rivalry'
                  : 'Stays cautious'
              : effectiveLevel === 'quarrel'
                ? 'Loud debates erupt'
                : profile.baseNoise >= 60
                  ? 'Jokes across aisles'
                  : 'Relaxed energy',
      };
    }),
  }));
}
