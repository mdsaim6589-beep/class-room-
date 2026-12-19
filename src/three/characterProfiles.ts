import { Gender, HairStyle, Student } from '../types/classroom';
import { getStudentGender } from '../anime/oakridgeCast';

export type FaceShape = 'oval' | 'round' | 'square' | 'long' | 'heart';
export type NoseStyle = 'button' | 'straight' | 'wide' | 'prominent';
export type BuildArchetype = 'slim' | 'average' | 'tall' | 'stocky' | 'chubby';

export interface CharacterBodyProfile {
  build: BuildArchetype;
  /** Vertical proportion multiplier (0.89 short .. 1.13 tall). */
  heightScale: number;
  /** Horizontal torso/shoulder width multiplier (0.88 slim .. 1.24 chubby). */
  widthScale: number;
  /** Front-to-back belly/chest fullness multiplier (0.90 slim .. 1.32 chubby). */
  depthScale: number;
  /** Limb thickness multiplier (0.90 slim .. 1.22 chubby). */
  limbScale: number;
  /** Face width/height/cheek profile. */
  faceShape: FaceShape;
  headWidthScale: number;
  headHeightScale: number;
  cheekFullness: number;
  noseStyle: NoseStyle;
  browThickness: number;
  /** Tailored trouser/pant fabric tone. */
  pantColor: string;
  /** Belt leather tone. */
  beltColor: string;
  /** Glove fabric & trim tones. */
  gloveColor: string;
  gloveCuffColor: string;
  /** Rich premium 3D sculpted hairstyle variant. */
  hairVariant: HairStyle;
}

const PROFILES_BY_ID: Record<
  string,
  {
    build: BuildArchetype;
    faceShape: FaceShape;
    noseStyle: NoseStyle;
    browThickness: number;
    pantColor: string;
  }
> = {
  // Row 1
  'stu-01': { build: 'slim', faceShape: 'heart', noseStyle: 'button', browThickness: 0.9, pantColor: '#1E2C44' },
  'stu-02': { build: 'average', faceShape: 'oval', noseStyle: 'button', browThickness: 0.95, pantColor: '#22314A' },
  'stu-03': { build: 'tall', faceShape: 'long', noseStyle: 'straight', browThickness: 1.25, pantColor: '#1B283D' },
  'stu-04': { build: 'slim', faceShape: 'oval', noseStyle: 'straight', browThickness: 0.9, pantColor: '#24334C' },
  'stu-05': { build: 'stocky', faceShape: 'square', noseStyle: 'wide', browThickness: 1.3, pantColor: '#1E2A40' },
  'stu-06': { build: 'slim', faceShape: 'heart', noseStyle: 'button', browThickness: 0.85, pantColor: '#25344E' },

  // Row 2
  'stu-07': { build: 'tall', faceShape: 'long', noseStyle: 'straight', browThickness: 1.05, pantColor: '#1C293E' },
  'stu-08': { build: 'chubby', faceShape: 'round', noseStyle: 'wide', browThickness: 1.2, pantColor: '#202E46' },
  'stu-09': { build: 'average', faceShape: 'oval', noseStyle: 'straight', browThickness: 1.15, pantColor: '#1D2B42' },
  'stu-10': { build: 'chubby', faceShape: 'round', noseStyle: 'wide', browThickness: 1.35, pantColor: '#223048' },
  'stu-11': { build: 'tall', faceShape: 'square', noseStyle: 'prominent', browThickness: 1.3, pantColor: '#1A273B' },
  'stu-12': { build: 'average', faceShape: 'round', noseStyle: 'button', browThickness: 0.95, pantColor: '#23324B' },

  // Row 3
  'stu-13': { build: 'slim', faceShape: 'heart', noseStyle: 'button', browThickness: 0.88, pantColor: '#213049' },
  'stu-14': { build: 'tall', faceShape: 'long', noseStyle: 'prominent', browThickness: 1.28, pantColor: '#1B2940' },
  'stu-15': { build: 'chubby', faceShape: 'round', noseStyle: 'wide', browThickness: 1.22, pantColor: '#1F2D45' },
  'stu-16': { build: 'stocky', faceShape: 'square', noseStyle: 'straight', browThickness: 1.32, pantColor: '#1D2B41' },
  'stu-17': { build: 'average', faceShape: 'oval', noseStyle: 'straight', browThickness: 0.92, pantColor: '#24334C' },
  'stu-18': { build: 'slim', faceShape: 'long', noseStyle: 'straight', browThickness: 1.1, pantColor: '#1E2C43' },

  // Row 4 (Backbenchers)
  'stu-19': { build: 'slim', faceShape: 'oval', noseStyle: 'button', browThickness: 0.9, pantColor: '#22314A' },
  'stu-20': { build: 'tall', faceShape: 'long', noseStyle: 'straight', browThickness: 1.18, pantColor: '#1C293F' },
  'stu-21': { build: 'chubby', faceShape: 'round', noseStyle: 'wide', browThickness: 1.35, pantColor: '#202E47' },
  'stu-22': { build: 'average', faceShape: 'square', noseStyle: 'button', browThickness: 1.15, pantColor: '#1E2B42' },
  'stu-23': { build: 'stocky', faceShape: 'round', noseStyle: 'button', browThickness: 0.96, pantColor: '#23324A' },
  'stu-24': { build: 'tall', faceShape: 'square', noseStyle: 'prominent', browThickness: 1.26, pantColor: '#1A273D' },
};

const BUILD_METRICS: Record<
  BuildArchetype,
  { heightScale: number; widthScale: number; depthScale: number; limbScale: number }
> = {
  slim: { heightScale: 0.94, widthScale: 0.88, depthScale: 0.88, limbScale: 0.88 },
  average: { heightScale: 1.0, widthScale: 1.0, depthScale: 1.0, limbScale: 1.0 },
  tall: { heightScale: 1.12, widthScale: 0.98, depthScale: 0.96, limbScale: 0.98 },
  stocky: { heightScale: 0.97, widthScale: 1.14, depthScale: 1.12, limbScale: 1.12 },
  chubby: { heightScale: 0.96, widthScale: 1.24, depthScale: 1.28, limbScale: 1.18 },
};

const FACE_METRICS: Record<
  FaceShape,
  { headWidthScale: number; headHeightScale: number; cheekFullness: number }
> = {
  oval: { headWidthScale: 1.0, headHeightScale: 1.04, cheekFullness: 0.15 },
  round: { headWidthScale: 1.14, headHeightScale: 0.96, cheekFullness: 0.52 },
  square: { headWidthScale: 1.08, headHeightScale: 1.01, cheekFullness: 0.24 },
  long: { headWidthScale: 0.91, headHeightScale: 1.12, cheekFullness: 0.08 },
  heart: { headWidthScale: 0.98, headHeightScale: 1.0, cheekFullness: 0.18 },
};

export function getStudentBodyProfile(student: Student): CharacterBodyProfile {
  const gender: Gender = getStudentGender(student);
  const spec = PROFILES_BY_ID[student.id] ?? {
    build: 'average' as BuildArchetype,
    faceShape: 'oval' as FaceShape,
    noseStyle: 'straight' as NoseStyle,
    browThickness: 1.0,
    pantColor: '#1E2C44',
  };
  const bm = BUILD_METRICS[spec.build];
  const fm = FACE_METRICS[spec.faceShape];

  return {
    build: spec.build,
    heightScale: bm.heightScale * (gender === 'female' ? 0.97 : 1.0),
    widthScale: bm.widthScale * (gender === 'female' ? 0.93 : 1.0),
    depthScale: bm.depthScale,
    limbScale: bm.limbScale * (gender === 'female' ? 0.92 : 1.0),
    faceShape: spec.faceShape,
    headWidthScale: fm.headWidthScale,
    headHeightScale: fm.headHeightScale,
    cheekFullness: fm.cheekFullness,
    noseStyle: spec.noseStyle,
    browThickness: spec.browThickness,
    pantColor: spec.pantColor,
    beltColor: '#3B2518',
    gloveColor: '#F5F2EA',
    gloveCuffColor: '#2B3648',
    hairVariant: student.avatar.hairStyle,
  };
}

export function getFacultyBodyProfile(id: 'joj' | 'thiory'): CharacterBodyProfile {
  if (id === 'joj') {
    // Tall, dignified, slightly broad-built Headmaster with classic oval face & tailored charcoal trousers
    return {
      build: 'tall',
      heightScale: 1.1,
      widthScale: 1.12,
      depthScale: 1.1,
      limbScale: 1.06,
      faceShape: 'oval',
      headWidthScale: 1.02,
      headHeightScale: 1.08,
      cheekFullness: 0.22,
      noseStyle: 'prominent',
      browThickness: 1.32,
      pantColor: '#2B313B',
      beltColor: '#2D1E14',
      gloveColor: '#F5F0E4',
      gloveCuffColor: '#1E4C3E',
      hairVariant: 'parted',
    };
  }
  // Compact, sharp-jawed, energetic physics teacher Mr. Thiory in warm khaki-slate trousers
  return {
    build: 'stocky',
    heightScale: 0.98,
    widthScale: 1.04,
    depthScale: 1.0,
    limbScale: 0.98,
    faceShape: 'square',
    headWidthScale: 1.0,
    headHeightScale: 1.02,
    cheekFullness: 0.14,
    noseStyle: 'prominent',
    browThickness: 1.55,
    pantColor: '#484035',
    beltColor: '#3B2418',
    gloveColor: '#F2EDE0',
    gloveCuffColor: '#7A2A24',
    hairVariant: 'wavy',
  };
}
