import {
  AnimeCharSpec,
  BackHairStyle,
  BodyBuild,
  DrawCharOptions,
  FrontHairStyle,
  JawStyle,
  lightenHex,
  shadeHex,
} from './animeKit';
import { Archetype, EnvironmentMode, Gender, HairStyle, Student } from '../types/classroom';

/**
 * Exact gender mapping matching student pronouns in Room 204:
 * 9 female students (distinct girly body build + Bangladeshi school kamiz & orna)
 * 15 male students (crisp white Bangladeshi school shirt + navy trousers + tie)
 */
export const FEMALE_STUDENT_IDS = new Set<string>([
  'stu-01', // Elena Brooks
  'stu-02', // Maya Lin
  'stu-04', // Nadia Kovacs
  'stu-06', // Clara Vance
  'stu-12', // Zara Osei
  'stu-13', // Hana Sato
  'stu-17', // Priya Kapoor
  'stu-19', // Mina Patel
  'stu-23', // Sofia Alvarez
]);

export function getStudentGender(student: Pick<Student, 'id'>): Gender {
  return FEMALE_STUDENT_IDS.has(student.id) ? 'female' : 'male';
}

/**
 * Natural Bangladeshi skin tone palette (warm South Asian complexions)
 * deterministic per roll number so every student looks natural and distinct.
 */
const BD_SKIN_PALETTE = [
  '#D8A47F',
  '#C9916B',
  '#E0B38F',
  '#BA8159',
  '#D39D77',
  '#C28962',
  '#DFB08C',
  '#B0764E',
] as const;

const BD_HAIR_PALETTE = [
  '#191617',
  '#221B18',
  '#151417',
  '#29201C',
  '#1D1817',
  '#171619',
] as const;

export function getBangladeshiSkin(rollNumber: number): string {
  return BD_SKIN_PALETTE[(rollNumber - 1) % BD_SKIN_PALETTE.length];
}

export function getBangladeshiHair(rollNumber: number): string {
  return BD_HAIR_PALETTE[(rollNumber - 1) % BD_HAIR_PALETTE.length];
}

export const FACULTY_ANIME: Record<'joj' | 'thiory', AnimeCharSpec> = {
  joj: {
    id: 'joj',
    name: 'Mr. Joj Sir',
    roleLabel: 'Headmaster · Gentleman & Wise',
    gender: 'male',
    jawStyle: 'natural_soft',
    jawFirm: true,
    bodyBuild: 'tailored_regular',
    skin: '#CFA07D',
    skinD: '#AC7B59',
    suit: '#3E464E',
    suitD: '#272D34',
    shirt: '#FAF8F2',
    tie: '#1F5C48',
    outfit: 'tweed_suit',
    hairFront: 'joj_gentleman',
    hairBack: 'nape_tufts',
    hairCol: '#2A2D34',
    hairD: '#17191E',
    hairHi: '#C8D0DC',
    eyeCol: '#2C211B',
    legCol: '#2F343C',
    shoeCol: '#241B16',
    glasses: 'tortoise',
    accessory: 'none',
  },
  thiory: {
    id: 'thiory',
    name: 'Mr. Thiory',
    roleLabel: 'Physics Teacher · Strict & Angry',
    gender: 'male',
    jawStyle: 'strong_square',
    jawFirm: true,
    bodyBuild: 'broad_heavy',
    skin: '#BD8660',
    skinD: '#986340',
    suit: '#4A4E40',
    suitD: '#31342A',
    shirt: '#F3EFE4',
    tie: '#7D2826',
    vest: '#676944',
    outfit: 'waistcoat',
    hairFront: 'thiory_angry',
    hairBack: 'nape_tufts',
    hairCol: '#211B19',
    hairD: '#14100F',
    hairHi: '#4D423E',
    eyeCol: '#2D1C18',
    legCol: '#2C2E2B',
    shoeCol: '#201A16',
    glasses: 'none',
    chalkDust: true,
    accessory: 'none',
  },
};

function mapHairStyle(
  style: HairStyle,
  gender: Gender,
): { front: FrontHairStyle; back: BackHairStyle } {
  if (gender === 'female') {
    switch (style) {
      case 'bob':
        return { front: 'bob_bangs', back: 'bob' };
      case 'ponytail':
        return { front: 'ponytail_front', back: 'ponytail' };
      case 'bun':
        return { front: 'bun_front', back: 'bun' };
      case 'curly':
        return { front: 'long_side', back: 'long' };
      case 'long':
      default:
        return { front: 'long_side', back: 'long' };
    }
  }
  switch (style) {
    case 'curly':
      return { front: 'curly_tuft', back: 'nape_tufts' };
    case 'wavy':
      return { front: 'wavy_sweep', back: 'nape_tufts' };
    case 'spiky':
      return { front: 'spiky_up', back: 'nape_tufts' };
    case 'buzz':
      return { front: 'buzz_crop', back: 'none' };
    case 'parted':
      return { front: 'parted_neat', back: 'nape_tufts' };
    case 'short':
    default:
      return { front: 'short_layered', back: 'nape_tufts' };
  }
}

function archetypeAccentColor(archetype: Archetype): string {
  switch (archetype) {
    case 'good':
      return '#1D5E46'; // Bottle green school house
    case 'funny':
      return '#B06414'; // Warm ochre school house
    case 'quiet':
      return '#2C567D'; // Slate navy school house
    case 'brilliant':
      return '#842B28'; // Deep maroon school house
  }
}

function pickBuildAndJaw(
  student: Student,
  gender: Gender,
): { bodyBuild: BodyBuild; jawStyle: JawStyle; jawFirm?: boolean; jawDelicate?: boolean } {
  if (gender === 'female') {
    return {
      bodyBuild: 'slim_female',
      jawStyle: 'smooth_oval',
      jawDelicate: true,
    };
  }
  if (student.archetype === 'brilliant') {
    return { bodyBuild: 'sleek_v', jawStyle: 'natural_soft', jawFirm: true };
  }
  if (student.archetype === 'quiet') {
    return { bodyBuild: 'slim_youth', jawStyle: 'natural_soft' };
  }
  return { bodyBuild: 'tailored_regular', jawStyle: 'natural_soft', jawFirm: true };
}

export function buildStudentAnimeSpec(student: Student): AnimeCharSpec {
  const gender = getStudentGender(student);
  const hair = mapHairStyle(student.avatar.hairStyle, gender);
  const accent = archetypeAccentColor(student.archetype);
  const body = pickBuildAndJaw(student, gender);
  const skin = getBangladeshiSkin(student.rollNumber);
  const hairCol = getBangladeshiHair(student.rollNumber);

  // Authentic Bangladeshi High School Uniform:
  // Girls: Crisp white kamiz + draped orna/dupatta scarf + navy salwar
  // Boys: Crisp white school shirt + navy trousers + house tie
  const isFemale = gender === 'female';
  const uniformTop = isFemale ? '#F7F5EF' : '#F8F7F2';
  const uniformTopShade = isFemale ? '#DDD8CC' : '#DFDDD5';

  return {
    id: student.id,
    name: student.name,
    roleLabel: `Bench ${student.benchNumber}${student.seat} · ${student.archetype.toUpperCase()}`,
    gender,
    jawStyle: body.jawStyle,
    jawFirm: body.jawFirm,
    jawDelicate: body.jawDelicate,
    bodyBuild: body.bodyBuild,
    skin,
    skinD: shadeHex(skin, 0.8),
    suit: uniformTop,
    suitD: uniformTopShade,
    shirt: '#FFFFFF',
    tie: accent,
    ornaCol: isFemale ? accent : undefined,
    outfit: isFemale ? 'kamiz' : 'bd_shirt',
    hairFront: hair.front,
    hairBack: hair.back,
    hairCol,
    hairD: shadeHex(hairCol, 0.65),
    hairHi: lightenHex(hairCol, 0.24),
    eyeCol: '#2A1D16',
    legCol: '#1E2C42', // Classic Bangladeshi navy school trousers / salwar
    shoeCol: '#1D1B1A',
    glasses: student.avatar.glasses ? 'rect' : 'none',
    freckles: false,
    accessory: student.avatar.accessory === 'ribbon' ? 'ribbon' : 'none',
  };
}

export function getAnimeExpressionForEnv(
  kind: 'faculty' | 'student',
  role: 'joj' | 'thiory' | Archetype,
  env: EnvironmentMode,
  seed = 0,
): Partial<DrawCharOptions> {
  if (kind === 'faculty') {
    if (role === 'joj') {
      return {
        eyes: env === 'joj' ? 'dot' : 'half',
        mouth: 'smile',
        brow: 0.08,
        browTilt: -0.06,
        arms: env === 'joj' ? ['fold_calm', 'hold_briefcase'] : ['down', 'fold_calm'],
        props: env === 'joj' ? ['none', 'briefcase'] : ['none', 'none'],
        sparkle: 0,
        light: -1,
      };
    }
    return {
      eyes: env === 'thiory' ? 'glare' : 'squint',
      mouth: env === 'thiory' ? 'scowl' : 'frown',
      brow: -0.28,
      browTilt: env === 'thiory' ? 0.72 : 0.45,
      vein: 0,
      arms: env === 'thiory' ? ['hold_ruler', 'point_fwd'] : ['hip', 'down'],
      props: env === 'thiory' ? ['ruler', 'chalk'] : ['none', 'none'],
      light: -1,
    };
  }

  switch (role) {
    case 'good':
      if (env === 'thiory') {
        return {
          eyes: 'dot',
          mouth: 'flat',
          brow: 0.04,
          browTilt: -0.08,
          arms: ['write_notes', 'desk_rest'],
          props: ['pen', 'notebook'],
        };
      }
      if (env === 'joj') {
        return {
          eyes: 'dot',
          mouth: 'smile',
          brow: 0.14,
          browTilt: -0.06,
          arms: ['fold_calm', 'desk_rest'],
        };
      }
      return {
        eyes: 'dot',
        mouth: 'smile',
        brow: 0.1,
        arms: ['present', 'desk_rest'],
        props: ['notebook', 'none'],
      };

    case 'funny':
      if (env === 'thiory') {
        return {
          eyes: seed % 2 === 0 ? 'squint' : 'dot',
          mouth: 'smirk',
          brow: 0.08,
          browTilt: -0.18,
          sweat: -1,
          arms: ['desk_rest', 'desk_rest'],
        };
      }
      if (env === 'joj') {
        return {
          eyes: 'dot',
          mouth: 'flat',
          brow: 0.1,
          sweat: -1,
          arms: ['desk_rest', 'desk_rest'],
        };
      }
      return {
        eyes: 'dot',
        mouth: 'smile',
        brow: 0.18,
        browTilt: -0.16,
        arms: ['hip', 'point_up'],
      };

    case 'quiet':
      if (env === 'thiory') {
        return {
          eyes: 'half',
          mouth: 'flat',
          brow: -0.06,
          browTilt: -0.25,
          dread: 0,
          arms: ['desk_rest', 'desk_rest'],
        };
      }
      if (env === 'joj') {
        return {
          eyes: 'dot',
          mouth: 'smile',
          brow: 0.06,
          browTilt: -0.04,
          arms: ['desk_rest', 'desk_rest'],
        };
      }
      return {
        eyes: 'half',
        mouth: 'flat',
        brow: 0,
        arms: ['desk_rest', 'desk_rest'],
      };

    case 'brilliant':
    default:
      if (env === 'thiory') {
        return {
          eyes: 'glare',
          mouth: seed % 2 === 0 ? 'frown' : 'scowl',
          brow: -0.22,
          browTilt: 0.58,
          vein: 0,
          arms: ['hip', 'desk_rest'],
          props: ['none', 'pen'],
        };
      }
      if (env === 'joj') {
        return {
          eyes: 'dot',
          mouth: 'flat',
          brow: 0,
          browTilt: 0.08,
          arms: ['desk_rest', 'desk_rest'],
        };
      }
      return {
        eyes: 'glare',
        mouth: 'smirk',
        brow: -0.18,
        browTilt: 0.52,
        vein: 0,
        arms: ['hip', 'point_up'],
        props: ['none', 'notebook'],
      };
  }
}
