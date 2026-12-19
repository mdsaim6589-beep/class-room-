export type Archetype = 'good' | 'funny' | 'quiet' | 'brilliant';

export type EnvironmentMode = 'thiory' | 'joj' | 'free';

export type AppView =
  | 'story'
  | 'room3d'
  | 'classroom'
  | 'students'
  | 'chat'
  | 'faculty'
  | 'dynamics';

export type SeatPosition = 'A' | 'B';

export type Gender = 'female' | 'male';

export type HairStyle =
  | 'short'
  | 'parted'
  | 'bob'
  | 'curly'
  | 'ponytail'
  | 'wavy'
  | 'spiky'
  | 'bun'
  | 'long'
  | 'buzz';

export interface AvatarConfig {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  glasses?: boolean;
  freckles?: boolean;
  tieColor: string;
  accessory?: 'ribbon' | 'scarf' | 'pencil' | 'none';
}

export interface FacultyMember {
  id: 'joj' | 'thiory';
  name: string;
  title: string;
  subject: string;
  portraitUrl: string;
  temperament: string;
  appearance: string;
  summary: string;
  strengths: string[];
  flaws: string[];
  signatureQuote: string;
  classroomEffect: string;
  studentResponse: Record<Archetype, string>;
}

export interface Student {
  id: string;
  rollNumber: number;
  name: string;
  archetype: Archetype;
  benchNumber: number;
  seat: SeatPosition;
  avatar: AvatarConfig;
  tagline: string;
  traits: string[];
  strength: string;
  flaw: string;
  signatureQuote: string;
  punishmentCount: number;
  behaviors: Record<EnvironmentMode, string>;
  dialogues: Record<EnvironmentMode, string>;
}

export type ChemistryLevel = 'calm' | 'lively' | 'tense' | 'quarrel';

export interface BenchChemistry {
  benchNumber: number;
  title: string;
  level: ChemistryLevel;
  description: string;
  noiseScore: number;
  quarrelScore: number;
  harmonyScore: number;
  punishmentRisk: number;
}

export interface ClassroomMetrics {
  tension: number;
  harmony: number;
  focus: number;
  noise: number;
  quarrelBenches: number;
  comedyBenches: number;
  quietBenches: number;
  harmoniousBenches: number;
  moodLabel: string;
  moodSummary: string;
}

export interface ClassroomMoment {
  id: number;
  benchNumber: number;
  speakerId: string;
  speakerName: string;
  line: string;
  replyName?: string;
  replyLine?: string;
  teacherReaction: string;
  tag: 'Humor' | 'Quarrel' | 'Quiet Grace' | 'Discipline' | 'Observation';
}

export type SelectionTarget =
  | { kind: 'student'; id: string }
  | { kind: 'faculty'; id: 'joj' | 'thiory' };
