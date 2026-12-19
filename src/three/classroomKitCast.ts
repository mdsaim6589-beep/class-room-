import * as THREE from 'three';
import type { Style3 } from '../kit/build';
import type { ChainSway } from '../kit/clothPhysics';
import type { HandPoseKind } from '../kit/hands';
import { ANKLE_Y, clamp, mix, walkCycle } from '../kit/motion';
import { DIM, local, type Eyes, type Face, type Foot, type Joints, type Mouth, type Pose3, type V3 } from '../kit/skeleton';
import { EnvironmentMode, Student } from '../types/classroom';
import {
  getFacultyWalkPose,
  getStudentCoord,
  ROOM_BOUNDS,
} from '../utils/classroomCoords';
import { hash } from './ricksAnim';
import {
  evaluateStudentGesture,
  getStudentActivity,
  isTeacherWatchingStudent,
  type StudentActivityKind,
  type TeacherAwareness,
} from './studentActivities';
import type { ChalkWritingState } from './blackboardLesson';

/**
 * World meters per Cartoon Shorts Kit D unit.
 * At 0.44 m/D, a standing size=1.0 character is 1.41 m tall (expressive stylized anime proportions),
 * seated students fit Bangladeshi wooden benches cleanly with generous clearance,
 * and tall teachers (size=1.18) stand ~1.66 m tall (1.82 m atop the 0.16 m dais).
 */
export const KIT_D_SCALE = 0.44;

export interface RoomCharacterSpec {
  style: Style3;
  defaultFace: {
    eyes: Eyes;
    irisColor: string;
    eyelash?: 'cute' | 'elegant';
    noseStyle: 'cute' | 'anime';
    cuteNose?: boolean;
    browWeight: 'thick' | 'delicate';
    locksStyle?: 'messy' | 'sideSwept' | 'straightBangs' | 'sideburns';
  };
  buildLabel: string;
  clothStiffness: number;
  clothDamping: number;
  phaseSeed: number;
}

/**
 * Computes exact ground elevation (m) for walking faculty (smooth ramp between front dais and classroom floor).
 */
export function daisElevationAtZ(z: number): number {
  const edge = ROOM_BOUNDS.daisDepth;
  if (z <= edge - 0.14) return ROOM_BOUNDS.daisHeight;
  if (z >= edge + 0.14) return 0;
  const u = (z - (edge - 0.14)) / 0.28;
  return ROOM_BOUNDS.daisHeight * (1 - u);
}

/**
 * Converts a kit Joint position (in D units) into exact Three.js world meters,
 * replicating `buildCharacter`'s exact ground-anchored `sty.size` scaling math.
 */
export function kitJointToWorld(
  ptD: THREE.Vector3,
  pose: Pose3,
  size: number,
  groundD: number,
  jt: Joints,
): THREE.Vector3 {
  const k = size || 1;
  let x = ptD.x;
  let y = ptD.y;
  let z = ptD.z;
  if (k !== 1) {
    const lowestSole =
      Math.min(jt.ankleR.y, jt.ankleL.y, jt.toeR.y, jt.toeL.y, jt.kneeR.y, jt.kneeL.y) -
      DIM.stroke * 1.1;
    const ys = Math.min(groundD, Math.max(groundD - 0.04, lowestSole));
    x = pose.hips[0] * (1 - k) + x * k;
    y = ys * (1 - k) + y * k;
    z = pose.hips[2] * (1 - k) + z * k;
  }
  return new THREE.Vector3(x * KIT_D_SCALE, y * KIT_D_SCALE, z * KIT_D_SCALE);
}

/** Helper to derive skinShade RGB multiplier from skin tone brightness. */
function shadeForSkin(tone: 'fair' | 'warm' | 'olive' | 'tan' | 'brown' | 'deep'): [number, number, number] {
  switch (tone) {
    case 'fair':
      return [0.89, 0.77, 0.74];
    case 'warm':
      return [0.86, 0.73, 0.68];
    case 'olive':
      return [0.84, 0.72, 0.65];
    case 'tan':
      return [0.80, 0.66, 0.58];
    case 'brown':
      return [0.76, 0.61, 0.52];
    case 'deep':
      return [0.68, 0.54, 0.46];
  }
}

/** Helper to build crisp Oakridge Hall uniform torso clothes layers. */
function uniformBlazerLayers(shirt: string, vestOrInner: string, belt: string): Style3['clothes'] {
  return [
    { t: 'plain', color: shirt },
    { t: 'band', s0: 0.0, s1: 0.14, color: vestOrInner },
    { t: 'collar', s0: 1.0, s1: 1.16, a: 0.42, color: shirt },
    { t: 'buttons', ang: 0.0, s0: 0.25, s1: 0.88, n: 4, r: 0.018, color: '#D8CEBC' },
    { t: 'belt', s: 0.09, h: 0.07, color: belt, buckle: '#D7AF5A' },
  ];
}

function uniformVestLayers(shirt: string, vest: string, trim: string, belt: string): Style3['clothes'] {
  return [
    { t: 'plain', color: vest },
    { t: 'open', s0: 0.72, s1: 1.24, a0: -0.34, a1: 0.34, inner: shirt, lapel: trim },
    { t: 'collar', s0: 1.02, s1: 1.18, a: 0.46, color: shirt },
    { t: 'trim', s: 0.18, h: 0.04, color: trim },
    { t: 'belt', s: 0.08, h: 0.07, color: belt, buckle: '#C9A452' },
  ];
}

/**
 * 24 Brand-New Original Room 204 Students designed natively for the Cartoon Shorts Kit engine.
 * Every student has a unique body build (petite, slim, average, tall, stocky, chubby),
 * unique face proportions, eyebrows, eyes, 3D physics hair, tailored pants/skirts,
 * Oakridge Hall uniform layering, and outfit-matched 5-finger gloves.
 */
const STUDENT_SPECS: Record<string, RoomCharacterSpec> = {
  // ===== ROW 1 (Front) =====
  // Bench 1A: Elena Brooks — Petite, neat monitor, glossy chestnut bob, forest ribbon, cropped navy cardigan
  'stu-01': {
    buildLabel: 'Petite · Heart face',
    clothStiffness: 22,
    clothDamping: 5.2,
    phaseSeed: 0.4,
    defaultFace: {
      eyes: 'big',
      irisColor: '#3E5E4F',
      eyelash: 'elegant',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#F3CBB0',
      skinShade: shadeForSkin('fair'),
      size: 0.94,
      width: 0.89,
      headScale: [0.98, 1.01],
      cheekFull: 0.025,
      limbScale: 0.90,
      clothes: uniformBlazerLayers('#FBF8F0', '#233852', '#3B2518'),
      coatTail: {
        color: '#253B56',
        lining: '#1A2A3E',
        lapelColor: '#2E4766',
        collarHeight: 0.14,
        length: 0.06,
        openAngle: 0.36,
        flare: 0.05,
        buttons: { color: '#D6B15C', n: 3 },
      },
      chestRibbon: { color: '#1F6E54', length: 0.30 },
      upperSleeve: { color: '#253B56', cuffColor: '#FBF8F0', coverage: 0.52 },
      glove: { color: '#F5EFE2', cuffColor: '#1F6E54', trimColor: '#D6B15C', finish: 'fabric' },
      hair: { style: 'bob', color: '#3E261B', shade: [0.56, 0.44, 0.54], theta: 0.92, vol: 0.025, length: 0.56 },
      legColor: '#22314A',
      shoeColor: '#2F1F18',
      seed: 101,
    },
  },

  // Bench 1B: Maya Lin — Average, polite, round glasses, neat twin-tails with emerald ties, cream vest tunic
  'stu-02': {
    buildLabel: 'Average · Oval face',
    clothStiffness: 20,
    clothDamping: 4.9,
    phaseSeed: 1.1,
    defaultFace: {
      eyes: 'big',
      irisColor: '#2E2520',
      eyelash: 'cute',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'straightBangs',
    },
    style: {
      skin: '#F5D6B8',
      skinShade: shadeForSkin('fair'),
      size: 0.97,
      width: 0.94,
      headScale: [1.0, 1.01],
      cheekFull: 0.03,
      limbScale: 0.94,
      clothes: uniformVestLayers('#FCFBF6', '#2C4A43', '#D6B15C', '#3A2519'),
      tunicSkirt: {
        color: '#2C4A43',
        skirtColor: '#24344B',
        trimColor: '#E5DEC9',
        collarColor: '#FCFBF6',
        buttonColor: '#D6B15C',
        pattern: 'tunic',
        length: 0.34,
        flare: 0.14,
      },
      chestRibbon: { color: '#1F6E54', length: 0.28 },
      upperSleeve: { color: '#FCFBF6', cuffColor: '#2C4A43', coverage: 0.45 },
      glove: { color: '#F7F3EA', cuffColor: '#2C4A43', trimColor: '#D6B15C', finish: 'fabric' },
      hair: { style: 'twinTails', color: '#1C1D26', shade: [0.48, 0.48, 0.64], theta: 0.94, vol: 0.026, length: 1.08, tieColor: '#2E7D60' },
      mark: { t: 'glasses' },
      legColor: '#24344B',
      shoeColor: '#36231B',
      seed: 102,
    },
  },

  // Bench 2A: Arjun Mehta — Tall, sharp-featured, glasses, swept jet hair, crimson physics tie & charcoal blazer
  'stu-03': {
    buildLabel: 'Tall · Angular face',
    clothStiffness: 25,
    clothDamping: 5.5,
    phaseSeed: 1.9,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#332219',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#C88D5C',
      skinShade: shadeForSkin('tan'),
      size: 1.06,
      width: 0.96,
      headScale: [0.96, 1.04],
      cheekFull: 0.01,
      limbScale: 0.98,
      clothes: uniformBlazerLayers('#F6F2E8', '#252C38', '#2C1C14'),
      coatTail: {
        color: '#2A3342',
        lining: '#1C222D',
        lapelColor: '#364154',
        collarHeight: 0.16,
        length: 0.12,
        openAngle: 0.34,
        flare: 0.04,
        pocketPen: { color: '#A1322E', pocketColor: '#202835' },
      },
      swingTie: { color: '#982E2B', length: 0.56, width: 0.11 },
      upperSleeve: { color: '#2A3342', cuffColor: '#F6F2E8', coverage: 0.54 },
      glove: { color: '#EAE5DA', cuffColor: '#982E2B', trimColor: '#2A3342', finish: 'fabric' },
      hair: { style: 'swept', color: '#18171A', shade: [0.46, 0.48, 0.60], theta: 0.94, vol: 0.022 },
      mark: { t: 'glasses' },
      legColor: '#1E2736',
      shoeColor: '#271A14',
      seed: 103,
    },
  },

  // Bench 2B: Nadia Kovacs — Slim, intense amber-auburn long hair, glasses, tailored burgundy-trimmed jacket
  'stu-04': {
    buildLabel: 'Slim · Sharp oval face',
    clothStiffness: 20,
    clothDamping: 4.8,
    phaseSeed: 2.6,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#48667B',
      eyelash: 'elegant',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#EFC6A8',
      skinShade: shadeForSkin('fair'),
      size: 0.98,
      width: 0.90,
      headScale: [0.97, 1.02],
      cheekFull: 0.018,
      limbScale: 0.91,
      clothes: uniformBlazerLayers('#FAF6ED', '#342632', '#351F18'),
      coatTail: {
        color: '#3A2E3D',
        lining: '#271E29',
        lapelColor: '#4D3D52',
        collarHeight: 0.15,
        length: 0.08,
        openAngle: 0.38,
        flare: 0.05,
        buttons: { color: '#D4AF62', n: 3 },
      },
      swingTie: { color: '#9C2D2B', length: 0.50, width: 0.10 },
      upperSleeve: { color: '#3A2E3D', cuffColor: '#FAF6ED', coverage: 0.50 },
      glove: { color: '#F3ECE0', cuffColor: '#9C2D2B', trimColor: '#D4AF62', finish: 'fabric' },
      hair: { style: 'longStraight', color: '#6E3824', shade: [0.62, 0.46, 0.56], theta: 0.95, vol: 0.026, length: 1.38 },
      mark: { t: 'glasses' },
      legColor: '#243146',
      shoeColor: '#2D1B18',
      seed: 104,
    },
  },

  // Bench 3A: Rohan Das — Stocky, warm broad shoulders, deep brown skin, forest vest & neat short parted hair
  'stu-05': {
    buildLabel: 'Stocky · Square jaw',
    clothStiffness: 26,
    clothDamping: 5.8,
    phaseSeed: 3.3,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#2C1E16',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideburns',
    },
    style: {
      skin: '#B4794C',
      skinShade: shadeForSkin('brown'),
      size: 1.01,
      width: 1.15,
      belly: 0.10,
      headScale: [1.05, 0.99],
      cheekFull: 0.04,
      limbScale: 1.10,
      clothes: uniformVestLayers('#F7F4EC', '#234F40', '#E4DBC8', '#332016'),
      swingTie: { color: '#1F6E54', length: 0.52, width: 0.11 },
      upperSleeve: { color: '#F7F4EC', cuffColor: '#234F40', coverage: 0.44 },
      glove: { color: '#EFEAE0', cuffColor: '#234F40', trimColor: '#C8A352', finish: 'fabric' },
      hair: { style: 'shortCap', color: '#181617', shade: [0.46, 0.46, 0.58], theta: 1.08, vol: 0.018 },
      legColor: '#1E2C42',
      shoeColor: '#291B14',
      seed: 105,
    },
  },

  // Bench 3B: Clara Vance — Petite, shy, soft chestnut long hair, slate-blue sweater tunic & cream gloves
  'stu-06': {
    buildLabel: 'Petite · Delicate heart face',
    clothStiffness: 19,
    clothDamping: 4.7,
    phaseSeed: 4.0,
    defaultFace: {
      eyes: 'big',
      irisColor: '#566C80',
      eyelash: 'cute',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'straightBangs',
    },
    style: {
      skin: '#F5D7C2',
      skinShade: shadeForSkin('fair'),
      size: 0.93,
      width: 0.87,
      headScale: [0.97, 1.01],
      cheekFull: 0.025,
      limbScale: 0.88,
      clothes: uniformVestLayers('#FBF9F4', '#3D5773', '#D4DFEB', '#3C271B'),
      tunicSkirt: {
        color: '#3D5773',
        skirtColor: '#293B52',
        trimColor: '#DCE5F0',
        collarColor: '#FBF9F4',
        pattern: 'tunic',
        length: 0.36,
        flare: 0.13,
      },
      chestRibbon: { color: '#2E5C85', length: 0.28 },
      upperSleeve: { color: '#3D5773', cuffColor: '#FBF9F4', coverage: 0.56 },
      glove: { color: '#F5F2EC', cuffColor: '#3D5773', trimColor: '#B8CBE0', finish: 'fabric' },
      hair: { style: 'longStraight', color: '#785236', shade: [0.64, 0.50, 0.56], theta: 0.95, vol: 0.026, length: 1.44 },
      legColor: '#25344E',
      shoeColor: '#3A261E',
      seed: 106,
    },
  },

  // ===== ROW 2 =====
  // Bench 4A: Sora Takahashi — Tall, dreamy window-watcher, dark parted hair, indigo cardigan blazer
  'stu-07': {
    buildLabel: 'Tall · Long calm face',
    clothStiffness: 22,
    clothDamping: 5.1,
    phaseSeed: 4.7,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#2A384D',
      noseStyle: 'anime',
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#F1D0B6',
      skinShade: shadeForSkin('warm'),
      size: 1.05,
      width: 0.93,
      headScale: [0.95, 1.04],
      cheekFull: 0.015,
      limbScale: 0.95,
      clothes: uniformBlazerLayers('#F7F6F0', '#2E4158', '#2D2018'),
      coatTail: {
        color: '#344A64',
        lining: '#233447',
        lapelColor: '#435E7E',
        collarHeight: 0.14,
        length: 0.10,
        openAngle: 0.36,
        flare: 0.04,
      },
      swingTie: { color: '#2E5C85', length: 0.54, width: 0.10 },
      upperSleeve: { color: '#344A64', cuffColor: '#F7F6F0', coverage: 0.52 },
      glove: { color: '#ECECE6', cuffColor: '#344A64', trimColor: '#98B4D0', finish: 'fabric' },
      hair: { style: 'lukaParted', color: '#1B1E28', shade: [0.46, 0.48, 0.64], theta: 0.94, vol: 0.023, length: 0.60 },
      legColor: '#1E2A3F',
      shoeColor: '#261B16',
      seed: 107,
    },
  },

  // Bench 4B: Owen Park — Chubby, gentle quiet friend, round cheeks, glasses, cozy slate knit vest
  'stu-08': {
    buildLabel: 'Chubby · Round face',
    clothStiffness: 27,
    clothDamping: 6.0,
    phaseSeed: 5.4,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#2E2828',
      noseStyle: 'cute',
      browWeight: 'thick',
      locksStyle: 'straightBangs',
    },
    style: {
      skin: '#ECC9AD',
      skinShade: shadeForSkin('warm'),
      size: 0.97,
      width: 1.28,
      belly: 0.24,
      headScale: [1.09, 0.95],
      cheekFull: 0.072,
      limbScale: 1.16,
      clothes: uniformVestLayers('#F8F5EE', '#3B4F66', '#CFDCE8', '#332219'),
      swingTie: { color: '#3A5B7A', length: 0.48, width: 0.12 },
      upperSleeve: { color: '#F8F5EE', cuffColor: '#3B4F66', coverage: 0.46 },
      glove: { color: '#F0ECE2', cuffColor: '#3B4F66', trimColor: '#A8BFD4', finish: 'fabric' },
      hair: { style: 'shortCap', color: '#222026', shade: [0.50, 0.48, 0.62], theta: 1.12, vol: 0.018 },
      mark: { t: 'glasses' },
      legColor: '#212F46',
      shoeColor: '#2E1F18',
      seed: 108,
    },
  },

  // Bench 5A: Leo Martinez — Average, mischievous prankster, wavy warm chestnut hair, amber tie & rolled shirt
  'stu-09': {
    buildLabel: 'Average · Lively oval face',
    clothStiffness: 21,
    clothDamping: 4.8,
    phaseSeed: 6.1,
    defaultFace: {
      eyes: 'big',
      irisColor: '#5B3E24',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#DBA178',
      skinShade: shadeForSkin('olive'),
      size: 1.0,
      width: 1.0,
      headScale: [1.0, 1.0],
      cheekFull: 0.03,
      limbScale: 1.0,
      clothes: uniformVestLayers('#FAF6EC', '#6B4828', '#E8C589', '#382214'),
      swingTie: { color: '#C47218', length: 0.54, width: 0.11 },
      upperSleeve: { color: '#FAF6EC', cuffColor: '#C47218', coverage: 0.42 },
      glove: { color: '#F2EAE0', cuffColor: '#C47218', trimColor: '#6B4828', finish: 'fabric' },
      hair: { style: 'swept', color: '#4A2D1D', shade: [0.58, 0.46, 0.54], theta: 0.94, vol: 0.023 },
      legColor: '#1E2C42',
      shoeColor: '#3A2316',
      seed: 109,
    },
  },

  // Bench 5B: Samir Ali — Chubby, beaming comedy partner, round joyful cheeks, warm ochre cardigan jacket
  'stu-10': {
    buildLabel: 'Chubby · Round joyful face',
    clothStiffness: 25,
    clothDamping: 5.5,
    phaseSeed: 6.8,
    defaultFace: {
      eyes: 'big',
      irisColor: '#312015',
      noseStyle: 'cute',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#C48A5E',
      skinShade: shadeForSkin('tan'),
      size: 0.98,
      width: 1.32,
      belly: 0.26,
      headScale: [1.10, 0.95],
      cheekFull: 0.078,
      limbScale: 1.18,
      clothes: uniformBlazerLayers('#FAF5EB', '#423328', '#332014'),
      coatTail: {
        color: '#5C422B',
        lining: '#3D2B1B',
        lapelColor: '#735337',
        collarHeight: 0.13,
        length: 0.08,
        openAngle: 0.42,
        flare: 0.05,
        pocketPen: { color: '#D89B3C', pocketColor: '#4A3421' },
      },
      swingTie: { color: '#C47218', length: 0.50, width: 0.12 },
      upperSleeve: { color: '#5C422B', cuffColor: '#FAF5EB', coverage: 0.48 },
      glove: { color: '#EFE8DA', cuffColor: '#B86914', trimColor: '#5C422B', finish: 'fabric' },
      hair: { style: 'moekaMessy', color: '#1B1817', shade: [0.48, 0.46, 0.58], theta: 0.95, vol: 0.024, length: 0.74 },
      legColor: '#23314A',
      shoeColor: '#2D1C14',
      seed: 110,
    },
  },

  // Bench 6A: Vikram Nair — Tall, sharp-browed genius, jet swept hair, dark navy blazer + crimson tie
  'stu-11': {
    buildLabel: 'Tall · Strong square face',
    clothStiffness: 24,
    clothDamping: 5.3,
    phaseSeed: 7.5,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#2A1D16',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#A96E44',
      skinShade: shadeForSkin('brown'),
      size: 1.07,
      width: 0.98,
      headScale: [1.01, 1.02],
      cheekFull: 0.015,
      limbScale: 1.0,
      clothes: uniformBlazerLayers('#F7F4EC', '#232B3A', '#2B1B13'),
      coatTail: {
        color: '#222E42',
        lining: '#161E2C',
        lapelColor: '#2E3D57',
        collarHeight: 0.16,
        length: 0.12,
        openAngle: 0.34,
        flare: 0.04,
      },
      swingTie: { color: '#982E2B', length: 0.55, width: 0.11 },
      upperSleeve: { color: '#222E42', cuffColor: '#F7F4EC', coverage: 0.52 },
      glove: { color: '#EBE6DC', cuffColor: '#982E2B', trimColor: '#222E42', finish: 'leather' },
      hair: { style: 'swept', color: '#161619', shade: [0.45, 0.47, 0.60], theta: 0.94, vol: 0.022 },
      legColor: '#1B273B',
      shoeColor: '#231712',
      seed: 111,
    },
  },

  // Bench 6B: Zara Osei — Average, bright witty energy, deep warm skin, lively twin-tails with amber ties
  'stu-12': {
    buildLabel: 'Average · Bright round face',
    clothStiffness: 19,
    clothDamping: 4.6,
    phaseSeed: 8.2,
    defaultFace: {
      eyes: 'big',
      irisColor: '#3B2314',
      eyelash: 'cute',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#7A4E36',
      skinShade: shadeForSkin('deep'),
      size: 0.98,
      width: 0.98,
      headScale: [1.03, 0.98],
      cheekFull: 0.045,
      limbScale: 0.96,
      clothes: uniformVestLayers('#FCF7EE', '#7E4D24', '#F0CF8E', '#331E14'),
      tunicSkirt: {
        color: '#7E4D24',
        skirtColor: '#24334C',
        trimColor: '#F0CF8E',
        collarColor: '#FCF7EE',
        pattern: 'tunic',
        length: 0.34,
        flare: 0.15,
      },
      chestRibbon: { color: '#C47218', length: 0.30 },
      upperSleeve: { color: '#FCF7EE', cuffColor: '#C47218', coverage: 0.44 },
      glove: { color: '#F6EFE2', cuffColor: '#C47218', trimColor: '#F0CF8E', finish: 'fabric' },
      hair: { style: 'twinTails', color: '#181414', shade: [0.46, 0.44, 0.58], theta: 0.94, vol: 0.026, length: 1.04, tieColor: '#E09B32' },
      legColor: '#24334C',
      shoeColor: '#2E1C14',
      seed: 112,
    },
  },

  // ===== ROW 3 =====
  // Bench 7A: Hana Sato — Petite, gentle mediator, neat dark espresso bob, sage blazer & forest chest ribbon
  'stu-13': {
    buildLabel: 'Petite · Soft heart face',
    clothStiffness: 21,
    clothDamping: 5.0,
    phaseSeed: 8.9,
    defaultFace: {
      eyes: 'big',
      irisColor: '#3E2B22',
      eyelash: 'elegant',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'straightBangs',
    },
    style: {
      skin: '#F3D2B9',
      skinShade: shadeForSkin('fair'),
      size: 0.94,
      width: 0.88,
      headScale: [0.97, 1.0],
      cheekFull: 0.025,
      limbScale: 0.89,
      clothes: uniformBlazerLayers('#FCF9F2', '#26463B', '#392519'),
      coatTail: {
        color: '#2A4E41',
        lining: '#1D372E',
        lapelColor: '#376554',
        collarHeight: 0.14,
        length: 0.06,
        openAngle: 0.36,
        flare: 0.05,
      },
      chestRibbon: { color: '#1F6E54', length: 0.29 },
      upperSleeve: { color: '#2A4E41', cuffColor: '#FCF9F2', coverage: 0.52 },
      glove: { color: '#F6F2E8', cuffColor: '#2A4E41', trimColor: '#D6B15C', finish: 'fabric' },
      hair: { style: 'bob', color: '#281E1B', shade: [0.52, 0.46, 0.58], theta: 0.92, vol: 0.025, length: 0.56 },
      legColor: '#22314A',
      shoeColor: '#322019',
      seed: 113,
    },
  },

  // Bench 7B: Tariq Hassan — Tall, intense brilliant thinker, buzz-tapered dark hair, wine vest & crisp cuffs
  'stu-14': {
    buildLabel: 'Tall · Intense long face',
    clothStiffness: 25,
    clothDamping: 5.5,
    phaseSeed: 9.6,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#2C1F17',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideburns',
    },
    style: {
      skin: '#BD8455',
      skinShade: shadeForSkin('tan'),
      size: 1.06,
      width: 0.97,
      headScale: [0.96, 1.04],
      cheekFull: 0.012,
      limbScale: 0.99,
      clothes: uniformVestLayers('#F8F4EB', '#632829', '#DFB99B', '#2F1D14'),
      swingTie: { color: '#982E2B', length: 0.56, width: 0.11 },
      upperSleeve: { color: '#F8F4EB', cuffColor: '#632829', coverage: 0.44 },
      glove: { color: '#EDE7DC', cuffColor: '#632829', trimColor: '#D4A857', finish: 'fabric' },
      hair: { style: 'shortCap', color: '#191513', shade: [0.48, 0.46, 0.56], theta: 1.10, vol: 0.017 },
      legColor: '#1B2940',
      shoeColor: '#261A14',
      seed: 114,
    },
  },

  // Bench 8A: Benny Foster — Chubby, cheerful copper-haired punster, round rosy cheeks, warm mustard cardigan
  'stu-15': {
    buildLabel: 'Chubby · Round rosy face',
    clothStiffness: 24,
    clothDamping: 5.4,
    phaseSeed: 10.3,
    defaultFace: {
      eyes: 'big',
      irisColor: '#4C6B42',
      noseStyle: 'cute',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#F2C8AC',
      skinShade: shadeForSkin('fair'),
      size: 0.96,
      width: 1.29,
      belly: 0.25,
      headScale: [1.09, 0.95],
      cheekFull: 0.075,
      limbScale: 1.16,
      clothes: uniformVestLayers('#FAF6ED', '#8F5A24', '#F1D498', '#3B2516'),
      swingTie: { color: '#C47218', length: 0.48, width: 0.12 },
      upperSleeve: { color: '#FAF6ED', cuffColor: '#8F5A24', coverage: 0.44 },
      glove: { color: '#F4EDE0', cuffColor: '#8F5A24', trimColor: '#F1D498', finish: 'fabric' },
      hair: { style: 'swept', color: '#96532A', shade: [0.64, 0.46, 0.52], theta: 0.94, vol: 0.024 },
      legColor: '#202E46',
      shoeColor: '#3B2518',
      seed: 115,
    },
  },

  // Bench 8B: Dante Rossi — Stocky, theatrical storyteller, parted espresso hair, olive-brown blazer & ochre tie
  'stu-16': {
    buildLabel: 'Stocky · Square expressive face',
    clothStiffness: 24,
    clothDamping: 5.3,
    phaseSeed: 11.0,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#483121',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#E2B28E',
      skinShade: shadeForSkin('olive'),
      size: 1.0,
      width: 1.14,
      belly: 0.11,
      headScale: [1.04, 1.0],
      cheekFull: 0.04,
      limbScale: 1.09,
      clothes: uniformBlazerLayers('#FAF5EB', '#42382D', '#352216'),
      coatTail: {
        color: '#4B4034',
        lining: '#322B23',
        lapelColor: '#615344',
        collarHeight: 0.15,
        length: 0.10,
        openAngle: 0.38,
        flare: 0.04,
      },
      swingTie: { color: '#C47218', length: 0.52, width: 0.11 },
      upperSleeve: { color: '#4B4034', cuffColor: '#FAF5EB', coverage: 0.50 },
      glove: { color: '#F1EAE0', cuffColor: '#C47218', trimColor: '#4B4034', finish: 'fabric' },
      hair: { style: 'lukaParted', color: '#332219', shade: [0.54, 0.44, 0.54], theta: 0.94, vol: 0.023, length: 0.60 },
      legColor: '#1E2B42',
      shoeColor: '#2E1E16',
      seed: 116,
    },
  },

  // Bench 9A: Priya Kapoor — Average, fierce topper, sleek long dark hair, crimson-trimmed blazer & bow
  'stu-17': {
    buildLabel: 'Average · Sharp oval face',
    clothStiffness: 20,
    clothDamping: 4.8,
    phaseSeed: 11.7,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#2B1B15',
      eyelash: 'elegant',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#BA8053',
      skinShade: shadeForSkin('tan'),
      size: 0.99,
      width: 0.95,
      headScale: [0.99, 1.01],
      cheekFull: 0.022,
      limbScale: 0.95,
      clothes: uniformBlazerLayers('#FAF6EE', '#47252B', '#331E18'),
      coatTail: {
        color: '#3D252C',
        lining: '#29181D',
        lapelColor: '#54333C',
        collarHeight: 0.14,
        length: 0.07,
        openAngle: 0.36,
        flare: 0.05,
        buttons: { color: '#D6B15C', n: 3 },
      },
      chestRibbon: { color: '#982E2B', length: 0.30 },
      upperSleeve: { color: '#3D252C', cuffColor: '#FAF6EE', coverage: 0.50 },
      glove: { color: '#F3ECE2', cuffColor: '#982E2B', trimColor: '#D6B15C', finish: 'fabric' },
      hair: { style: 'longStraight', color: '#1A1616', shade: [0.48, 0.46, 0.60], theta: 0.95, vol: 0.026, length: 1.40 },
      legColor: '#24334C',
      shoeColor: '#2B1A16',
      seed: 117,
    },
  },

  // Bench 9B: Daniel Cho — Slim, analytical prodigy, glasses, neatly parted ink-black hair, crisp vest & crimson tie
  'stu-18': {
    buildLabel: 'Slim · Long precise face',
    clothStiffness: 23,
    clothDamping: 5.2,
    phaseSeed: 12.4,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#232833',
      noseStyle: 'anime',
      browWeight: 'delicate',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#F2D0B5',
      skinShade: shadeForSkin('fair'),
      size: 1.02,
      width: 0.90,
      headScale: [0.95, 1.04],
      cheekFull: 0.01,
      limbScale: 0.92,
      clothes: uniformVestLayers('#FBF8F2', '#2B3345', '#D6B15C', '#2D1E16'),
      swingTie: { color: '#982E2B', length: 0.54, width: 0.10 },
      upperSleeve: { color: '#FBF8F2', cuffColor: '#2B3345', coverage: 0.45 },
      glove: { color: '#F0ECE4', cuffColor: '#2B3345', trimColor: '#982E2B', finish: 'fabric' },
      hair: { style: 'lukaParted', color: '#1C1E26', shade: [0.46, 0.48, 0.64], theta: 0.94, vol: 0.022, length: 0.58 },
      mark: { t: 'glasses' },
      legColor: '#1E2C43',
      shoeColor: '#261A15',
      seed: 118,
    },
  },

  // ===== ROW 4 (Backbenchers) =====
  // Bench 10A: Mina Patel — Petite, ultra-quiet bookworm, glasses, messy tucked dark hair, slate cardigan tunic
  'stu-19': {
    buildLabel: 'Petite · Quiet oval face',
    clothStiffness: 20,
    clothDamping: 4.9,
    phaseSeed: 13.1,
    defaultFace: {
      eyes: 'big',
      irisColor: '#2C201B',
      eyelash: 'cute',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'delicate',
      locksStyle: 'straightBangs',
    },
    style: {
      skin: '#CB9062',
      skinShade: shadeForSkin('tan'),
      size: 0.94,
      width: 0.89,
      headScale: [0.98, 1.01],
      cheekFull: 0.024,
      limbScale: 0.90,
      clothes: uniformVestLayers('#F8F4EC', '#364F6B', '#D0DEEB', '#342117'),
      tunicSkirt: {
        color: '#364F6B',
        skirtColor: '#23324A',
        trimColor: '#D0DEEB',
        collarColor: '#F8F4EC',
        pattern: 'tunic',
        length: 0.35,
        flare: 0.14,
      },
      chestRibbon: { color: '#2E5C85', length: 0.28 },
      upperSleeve: { color: '#364F6B', cuffColor: '#F8F4EC', coverage: 0.54 },
      glove: { color: '#F2ECE2', cuffColor: '#364F6B', trimColor: '#B8CDE0', finish: 'fabric' },
      hair: { style: 'moekaMessy', color: '#1E1818', shade: [0.50, 0.46, 0.60], theta: 0.95, vol: 0.025, length: 0.84 },
      mark: { t: 'glasses' },
      legColor: '#23324A',
      shoeColor: '#2E1E17',
      seed: 119,
    },
  },

  // Bench 10B: Felix Weber — Tall, honey-blonde swept hair, backbencher SLEEPER #2 on desk!
  'stu-20': {
    buildLabel: 'Tall · Relaxed long face',
    clothStiffness: 22,
    clothDamping: 5.0,
    phaseSeed: 13.8,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#4A6E88',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#F3CEB2',
      skinShade: shadeForSkin('fair'),
      size: 1.05,
      width: 0.97,
      headScale: [0.97, 1.03],
      cheekFull: 0.02,
      limbScale: 0.98,
      clothes: uniformBlazerLayers('#FAF6ED', '#4A4336', '#362316'),
      coatTail: {
        color: '#5C503C',
        lining: '#3D3528',
        lapelColor: '#72644C',
        collarHeight: 0.14,
        length: 0.08,
        openAngle: 0.40,
        flare: 0.04,
      },
      swingTie: { color: '#C47218', length: 0.50, width: 0.11 },
      upperSleeve: { color: '#5C503C', cuffColor: '#FAF6ED', coverage: 0.50 },
      glove: { color: '#F3ECE0', cuffColor: '#C47218', trimColor: '#5C503C', finish: 'fabric' },
      hair: { style: 'swept', color: '#BA8846', shade: [0.68, 0.56, 0.52], theta: 0.94, vol: 0.023 },
      legColor: '#1E2A40',
      shoeColor: '#392418',
      seed: 120,
    },
  },

  // Bench 11A: Kofi Mensah — Chubby, warm-hearted buzz-cut backbencher SLEEPER #1 on desk!
  'stu-21': {
    buildLabel: 'Chubby · Broad warm face',
    clothStiffness: 26,
    clothDamping: 5.8,
    phaseSeed: 14.5,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#2B1B12',
      noseStyle: 'cute',
      browWeight: 'thick',
      locksStyle: 'sideburns',
    },
    style: {
      skin: '#6F4630',
      skinShade: shadeForSkin('deep'),
      size: 0.98,
      width: 1.30,
      belly: 0.25,
      headScale: [1.08, 0.96],
      cheekFull: 0.072,
      limbScale: 1.18,
      clothes: uniformVestLayers('#F8F3E8', '#784C26', '#EDC887', '#2E1C12'),
      swingTie: { color: '#C47218', length: 0.48, width: 0.12 },
      upperSleeve: { color: '#F8F3E8', cuffColor: '#784C26', coverage: 0.44 },
      glove: { color: '#F0E9DC', cuffColor: '#784C26', trimColor: '#EDC887', finish: 'fabric' },
      hair: { style: 'buzz', color: '#1A1616', shade: [0.48, 0.44, 0.54], theta: 0.96, vol: 0.014 },
      legColor: '#202E47',
      shoeColor: '#281912',
      seed: 121,
    },
  },

  // Bench 11B: Toby Grant — Average, cheeky chestnut messy hair, nudging Kofi awake!
  'stu-22': {
    buildLabel: 'Average · Cheeky square face',
    clothStiffness: 22,
    clothDamping: 5.0,
    phaseSeed: 15.2,
    defaultFace: {
      eyes: 'big',
      irisColor: '#48604A',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#EDC5A5',
      skinShade: shadeForSkin('warm'),
      size: 0.99,
      width: 1.01,
      headScale: [1.02, 0.99],
      cheekFull: 0.032,
      limbScale: 1.0,
      clothes: uniformBlazerLayers('#FAF5EC', '#364352', '#352216'),
      coatTail: {
        color: '#3B4B5E',
        lining: '#26313E',
        lapelColor: '#4C6078',
        collarHeight: 0.14,
        length: 0.08,
        openAngle: 0.40,
        flare: 0.04,
      },
      swingTie: { color: '#C47218', length: 0.52, width: 0.11 },
      upperSleeve: { color: '#3B4B5E', cuffColor: '#FAF5EC', coverage: 0.50 },
      glove: { color: '#F2ECE2', cuffColor: '#C47218', trimColor: '#3B4B5E', finish: 'fabric' },
      hair: { style: 'moekaMessy', color: '#663E26', shade: [0.58, 0.44, 0.52], theta: 0.95, vol: 0.024, length: 0.72 },
      legColor: '#1E2C42',
      shoeColor: '#322017',
      seed: 122,
    },
  },

  // Bench 12A: Sofia Alvarez — Stocky, confident back-row debater, lush dark auburn bob, burgundy jacket
  'stu-23': {
    buildLabel: 'Stocky · Bold round face',
    clothStiffness: 21,
    clothDamping: 5.0,
    phaseSeed: 15.9,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#4A2C1D',
      eyelash: 'elegant',
      noseStyle: 'cute',
      cuteNose: true,
      browWeight: 'thick',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#DFA884',
      skinShade: shadeForSkin('olive'),
      size: 0.99,
      width: 1.12,
      belly: 0.08,
      headScale: [1.04, 0.98],
      cheekFull: 0.042,
      limbScale: 1.06,
      clothes: uniformBlazerLayers('#FAF5EC', '#4F2429', '#321D16'),
      coatTail: {
        color: '#5C2B31',
        lining: '#3D1C20',
        lapelColor: '#753940',
        collarHeight: 0.15,
        length: 0.08,
        openAngle: 0.36,
        flare: 0.05,
        buttons: { color: '#D6B15C', n: 3 },
      },
      chestRibbon: { color: '#982E2B', length: 0.30 },
      upperSleeve: { color: '#5C2B31', cuffColor: '#FAF5EC', coverage: 0.52 },
      glove: { color: '#F4EDE2', cuffColor: '#5C2B31', trimColor: '#D6B15C', finish: 'fabric' },
      hair: { style: 'bob', color: '#38221A', shade: [0.56, 0.44, 0.54], theta: 0.92, vol: 0.026, length: 0.58 },
      legColor: '#23324A',
      shoeColor: '#2D1B16',
      seed: 123,
    },
  },

  // Bench 12B: Isaac Stern — Tall, skeptical Olympiad thinker, glasses, parted dark-brown hair, slate blazer
  'stu-24': {
    buildLabel: 'Tall · Angular skeptic face',
    clothStiffness: 24,
    clothDamping: 5.3,
    phaseSeed: 16.6,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#3B4E5C',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#F1CBB1',
      skinShade: shadeForSkin('fair'),
      size: 1.07,
      width: 0.99,
      headScale: [0.99, 1.03],
      cheekFull: 0.016,
      limbScale: 1.0,
      clothes: uniformBlazerLayers('#F8F4EB', '#29303D', '#2E1E15'),
      coatTail: {
        color: '#2F3848',
        lining: '#1F2530',
        lapelColor: '#3F4B60',
        collarHeight: 0.16,
        length: 0.12,
        openAngle: 0.34,
        flare: 0.04,
        pocketPen: { color: '#A1322E', pocketColor: '#232B38' },
      },
      swingTie: { color: '#982E2B', length: 0.56, width: 0.11 },
      upperSleeve: { color: '#2F3848', cuffColor: '#F8F4EB', coverage: 0.54 },
      glove: { color: '#ECE7DD', cuffColor: '#2F3848', trimColor: '#982E2B', finish: 'leather' },
      hair: { style: 'lukaParted', color: '#42352E', shade: [0.56, 0.48, 0.56], theta: 0.94, vol: 0.023, length: 0.60 },
      mark: { t: 'glasses' },
      legColor: '#1A273D',
      shoeColor: '#241813',
      seed: 124,
    },
  },
};

/**
 * Walking Faculty specs (Mr. Thiory & Mr. Joj Sir) crafted in the exact Cartoon Shorts Kit engine
 * with swinging long coat tails, ties, tailored 5-finger gloves, and distinctive anime facial features.
 */
const FACULTY_SPECS: Record<'thiory' | 'joj', RoomCharacterSpec> = {
  thiory: {
    buildLabel: 'Stocky · Stern physics teacher',
    clothStiffness: 22,
    clothDamping: 4.8,
    phaseSeed: 21.3,
    defaultFace: {
      eyes: 'sharp',
      irisColor: '#483424',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'messy',
    },
    style: {
      skin: '#E4B894',
      skinShade: shadeForSkin('olive'),
      size: 1.13,
      width: 1.08,
      belly: 0.08,
      headScale: [1.02, 1.0],
      cheekFull: 0.02,
      limbScale: 1.04,
      clothes: uniformVestLayers('#F6F1E4', '#58533E', '#7D7458', '#3B2418'),
      coatTail: {
        color: '#635A43',
        lining: '#433D2E',
        lapelColor: '#7A6F54',
        collarHeight: 0.18,
        length: 0.56,
        openAngle: 0.44,
        flare: 0.12,
        pocketPen: { color: '#E8E2D0', pocketColor: '#4D4634' },
        buttons: { color: '#C4A564', n: 3 },
      },
      swingTie: { color: '#862925', length: 0.62, width: 0.12 },
      upperSleeve: { color: '#635A43', cuffColor: '#F6F1E4', coverage: 0.52 },
      glove: { color: '#EFE8D8', cuffColor: '#7A2A24', trimColor: '#C4A564', finish: 'leather' },
      hair: { style: 'swept', color: '#3D2E24', shade: [0.54, 0.46, 0.54], theta: 0.94, vol: 0.023 },
      mark: { t: 'stubble' },
      legColor: '#3E372E',
      shoeColor: '#2B1C14',
      seed: 201,
    },
  },
  joj: {
    buildLabel: 'Tall · Wise gentle headmaster',
    clothStiffness: 20,
    clothDamping: 4.9,
    phaseSeed: 25.7,
    defaultFace: {
      eyes: 'moon',
      irisColor: '#324844',
      noseStyle: 'anime',
      browWeight: 'thick',
      locksStyle: 'sideSwept',
    },
    style: {
      skin: '#DFB38D',
      skinShade: shadeForSkin('olive'),
      size: 1.18,
      width: 1.06,
      belly: 0.04,
      headScale: [1.0, 1.04],
      cheekFull: 0.022,
      limbScale: 1.04,
      clothes: uniformBlazerLayers('#FAF7F0', '#29323B', '#2B1E14'),
      coatTail: {
        color: '#2F3942',
        lining: '#1F262D',
        lapelColor: '#3E4B57',
        collarHeight: 0.19,
        length: 0.72,
        openAngle: 0.36,
        flare: 0.14,
        pocketPen: { color: '#D4AF5A', pocketColor: '#242D35' },
        buttons: { color: '#D4AF5A', n: 3 },
      },
      swingTie: { color: '#1D5B47', length: 0.64, width: 0.11 },
      upperSleeve: { color: '#2F3942', cuffColor: '#FAF7F0', coverage: 0.56 },
      glove: { color: '#F5EFE2', cuffColor: '#1D5B47', trimColor: '#D4AF5A', finish: 'leather' },
      hair: { style: 'lukaParted', color: '#585D66', shade: [0.56, 0.58, 0.68], theta: 0.94, vol: 0.024, length: 0.62 },
      mark: { t: 'glasses' },
      legColor: '#262D36',
      shoeColor: '#231712',
      seed: 202,
    },
  },
};

export function getRoomStudentSpec(student: Pick<Student, 'id'>): RoomCharacterSpec {
  return STUDENT_SPECS[student.id] ?? STUDENT_SPECS['stu-01'];
}

export function getRoomFacultySpec(id: 'thiory' | 'joj'): RoomCharacterSpec {
  return FACULTY_SPECS[id];
}

export interface EvaluatedKitStudent {
  pose: Pose3;
  activity: StudentActivityKind;
  cue: 'zzz' | 'think' | 'laugh' | 'none';
  groundD: number;
  /** Seated wooden bench top surface in scaled kit D units so skirts & blazers drape ON the seat cleanly. */
  seatSurfaceD: number;
  headTurn: number;
  hipY: number;
}

export interface EvaluatedKitFaculty {
  visible: boolean;
  pose: Pose3;
  groundD: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  headingRad: number;
  isWalking: boolean;
  isWritingBoard: boolean;
  chalkState?: ChalkWritingState;
}

/**
 * Builds a complete, collision-safe Cartoon Shorts Kit `Pose3` for any seated student in Room 204.
 *
 * Coordinate precision:
 * - Bench seat top = 0.44 m; desk top = 0.74 m (spans `bench.deskY - 0.20 .. bench.deskY + 0.20`).
 * - `baseTurn = Math.PI` faces the chalkboard (`-Z` world), with `right = (+1, 0, 0)` (world `+X`).
 * - Seat A sits at `bench.x - 0.44`; Seat B is to Seat A's RIGHT (`+X`), so Seat A turns `Math.PI - delta`.
 * - Seat B sits at `bench.x + 0.44`; Seat A is to Seat B's LEFT (`-X`), so Seat B turns `Math.PI + delta`.
 * - Because `buildCharacter` scales around `(hips[0], groundD, hips[2])` by `k = style.size`,
 *   all local offsets (`right`, `up`, `front`) and `hipsY` are divided by `k` so hands, feet,
 *   and sleeping heads land at exact millimeter world heights regardless of student height!
 */
export function buildClassroomStudentPose(
  student: Student,
  env: EnvironmentMode,
  tSec: number,
  teacherInfo: TeacherAwareness | [number, number] | null,
  clothSway?: ChainSway,
): EvaluatedKitStudent {
  const spec = getRoomStudentSpec(student);
  const k = spec.style.size ?? 1;
  const coord = getStudentCoord(student);

  const teacherAwareness: TeacherAwareness | null = teacherInfo
    ? Array.isArray(teacherInfo)
      ? { x: teacherInfo[0], z: teacherInfo[1], headingRad: 0, isWritingBoard: false }
      : teacherInfo
    : null;
  const teacherWatching = isTeacherWatchingStudent(coord.x, coord.y, teacherAwareness);
  const activity = getStudentActivity(student, env, teacherWatching);

  // Subtle forward shift onto front of bench plank so even chubby students clear the backrest cleanly.
  // Sleeping students sit slightly further back so leaning deeply forward across the lap gap rests cleanly onto folded arms!
  const seatFwdShift = activity === 'sleeping' ? -0.035 : 0.05;
  const hipsWorldX = coord.x;
  const hipsWorldZ = coord.y - seatFwdShift; // toward chalkboard (-Z)
  const hipsWorldY = ROOM_BOUNDS.benchSeatH + 0.01;

  // Convert to kit D units (groundD = 0)
  const hipsD: V3 = [
    hipsWorldX / KIT_D_SCALE,
    hipsWorldY / (KIT_D_SCALE * k),
    hipsWorldZ / KIT_D_SCALE,
  ];

  // Distance in meters from student's hips to desk center & desk surface
  const deskCenterFwdM = hipsWorldZ - (coord.deskY ?? coord.y - 0.54);
  const deskTopUpM = ROOM_BOUNDS.benchDeskH - hipsWorldY; // ~0.29 m above hips

  // Helper converting world-meter offset (rightM, upFromHipsM, frontM) into scaled D offset for `local()`
  const toD = (m: number) => m / (KIT_D_SCALE * k);

  // Compute natural angle toward active teacher (strictly clamped so students NEVER stare behind at camera!)
  let teacherTurnDelta = 0;
  if (teacherAwareness) {
    const dx = teacherAwareness.x - hipsWorldX;
    const dz = teacherAwareness.z - hipsWorldZ;
    // Forward is -Z; right is +X. Positive angle = teacher is to student's RIGHT (+X)
    const relRightAngle = Math.atan2(dx, Math.max(0.45, -dz));
    teacherTurnDelta = clamp(relRightAngle, -0.58, 0.58);
  }
  // Remember: in kit turn space, subtracting delta from Math.PI turns RIGHT (+X)!
  const teacherLocalYawForEval = -teacherTurnDelta;
  const gesture = evaluateStudentGesture(
    student,
    env,
    tSec,
    teacherLocalYawForEval,
    teacherWatching,
  );

  // Direction sign in kit `turn` space to turn TOWARD benchmate:
  // Seat A turns RIGHT (+X) => turn = Math.PI - delta (mateTurnSign = -1)
  // Seat B turns LEFT (-X) => turn = Math.PI + delta (mateTurnSign = +1)
  const mateTurnSign = student.seat === 'A' ? -1 : 1;
  // Direction sign in character-local `right` space toward benchmate:
  // Seat A's mate is on RIGHT (+1); Seat B's mate is on LEFT (-1)
  const mateRightSign = student.seat === 'A' ? 1 : -1;

  const seed = student.rollNumber * 1.43;
  const breath = Math.sin(tSec * 2.1 + seed);

  // Base turn facing chalkboard (`Math.PI`), modulated by natural classroom activity (NEVER camera!)
  const torsoTurnDelta = clamp(gesture.torsoYaw, -0.45, 0.45);
  const turn = Math.PI + torsoTurnDelta;
  const headTurn = Math.PI + clamp(gesture.headYaw, -1.05, 1.05);

  // Feet planted cleanly on classroom floor beneath the desk
  const footFwdD = toD(0.19);
  const footSideD = toD(0.115 * Math.min(1.12, spec.style.width ?? 1));
  const footRPos = local(hipsD, Math.PI, footSideD, 0, footFwdD);
  const footLPos = local(hipsD, Math.PI, -footSideD, 0, footFwdD);
  footRPos[1] = ANKLE_Y;
  footLPos[1] = ANKLE_Y;
  const footR: Foot = { p: footRPos, heading: Math.PI - 0.08, toe: 0 };
  const footL: Foot = { p: footLPos, heading: Math.PI + 0.08, toe: 0 };

  // Knees point cleanly forward under desk
  const kneePoleR: V3 = [0.22, 0.12, -1.0];
  const kneePoleL: V3 = [-0.22, 0.12, -1.0];
  // Elbows bow slightly outward & downward (never dipping into desk plank!)
  const elbowPoleR: V3 = [0.85, -0.25, 0.45];
  const elbowPoleL: V3 = [-0.85, -0.25, 0.45];

  // Defaults (overridden per activity below)
  let localLean: [number, number] = [0, 0.05];
  let headPitch = clamp(gesture.headPitch, -0.28, 0.42);
  let headRoll = clamp(gesture.headTilt, -0.22, 0.22);
  let handR = local(hipsD, turn, toD(0.16), toD(deskTopUpM + 0.055), toD(deskCenterFwdM - 0.06));
  let handL = local(hipsD, turn, toD(-0.16), toD(deskTopUpM + 0.055), toD(deskCenterFwdM - 0.06));
  let handPoseR: HandPoseKind = 'relaxed';
  let handPoseL: HandPoseKind = 'relaxed';
  let heldProp: Pose3['heldProp'] = undefined;

  // Map PuppetFace to rich Kit Face
  let eyes: Eyes = spec.defaultFace.eyes;
  let mouth: Mouth = 'smile';
  let brows: Face['brows'] = { ang: 0.0, height: 0.0 };
  let blush = 0.08;
  let blink = gesture.blink;
  let lid: number | undefined = undefined;
  let lowerLid = 0;
  let mouthOpen = 0.7;
  let angerVein = false;
  let sweat = false;
  let look: [number, number] = [0, 0];

  switch (gesture.face) {
    case 'sleeping':
      eyes = 'closed';
      mouth = 'slack';
      brows = { ang: -0.06, height: -0.18 };
      blink = 1;
      blush = 0.22;
      break;
    case 'laugh':
      eyes = 'arc';
      mouth = 'laugh';
      brows = { ang: -0.12, height: 0.24 };
      blink = 0;
      blush = 0.44;
      mouthOpen = 0.92;
      break;
    case 'talking':
      eyes = spec.defaultFace.eyes;
      mouth = 'talk';
      brows = { ang: -0.04, height: 0.14 };
      blush = 0.14;
      mouthOpen = 0.65 + 0.25 * Math.sin(tSec * 10 + seed);
      break;
    case 'grin':
      eyes = spec.defaultFace.eyes;
      mouth = 'openSmile';
      brows = { ang: -0.08, height: 0.15 };
      blush = 0.22;
      break;
    case 'thinking':
      eyes = spec.defaultFace.eyes;
      mouth = 'wavy';
      brows = { ang: 0.12, height: 0.10, asym: 0.22 };
      lowerLid = 0.18;
      look = [0.22, -0.14];
      break;
    case 'angry':
      eyes = 'sharp';
      mouth = 'grit';
      brows = { ang: 0.36, height: -0.16 };
      lowerLid = 0.22;
      angerVein = env !== 'joj' && student.archetype === 'brilliant';
      break;
    case 'smug':
      eyes = spec.defaultFace.eyes;
      mouth = 'smirk';
      brows = { ang: 0.14, height: 0.06, asym: 0.25 };
      lowerLid = 0.24;
      break;
    case 'shock':
      eyes = 'O';
      mouth = 'gasp';
      brows = { ang: -0.18, height: 0.34 };
      sweat = true;
      break;
    case 'calm':
    default:
      eyes = spec.defaultFace.eyes;
      mouth = student.archetype === 'quiet' ? 'line' : 'smile';
      brows = { ang: 0.0, height: 0.04 };
      break;
  }

  // Activity-specific exact 3D kinematics (strictly collision-safe above y = 0.74 desk!)
  switch (activity) {
    case 'sleeping': {
      // Improved realistic classroom desk-sleeping:
      // Deeply slumped forward torso with slow peaceful breathing, both arms folded flat like a pillow
      // across the wooden desk top (y = 0.785..0.805 m), and cheek nestled directly onto folded forearms!
      // Kofi (stu-21) reacts with a tiny sleepy stir synced to Toby's nudge.
      const snore = Math.sin(tSec * 1.15 + seed) * 0.5 + 0.5;
      const stir = gesture.subGesture === 'sleep_stir' ? 0.025 : 0;
      const isHeavy = (spec.style.width ?? 1) > 1.15;
      localLean = [stir * 0.6, (isHeavy ? 0.43 : 0.49) + snore * 0.022 - stir];
      headPitch = (isHeavy ? 0.54 : 0.58) - stir * 1.1;
      const cheekSide = student.id === 'stu-21' ? 1 : -1;
      headRoll = cheekSide * 0.30;
      // Pillowed folded forearms resting cleanly ON TOP of wooden desk surface (y = 0.785..0.805 m)
      const armDeskYBottom = toD(deskTopUpM + 0.050);
      const armDeskYTop = toD(deskTopUpM + 0.070);
      const armDeskFwd = toD(deskCenterFwdM - 0.02);
      handR = local(hipsD, Math.PI, toD(-0.11), armDeskYBottom, armDeskFwd + toD(0.03));
      handL = local(hipsD, Math.PI, toD(0.11), armDeskYTop, armDeskFwd - toD(0.025));
      handPoseR = 'open';
      handPoseL = 'open';
      // Wide relaxed elbows resting gently near the desk corners (creates natural folded-arm pillow silhouette)
      elbowPoleR[0] = 1.05;
      elbowPoleR[1] = 0.14;
      elbowPoleR[2] = -0.18;
      elbowPoleL[0] = -1.05;
      elbowPoleL[1] = 0.14;
      elbowPoleL[2] = -0.18;
      break;
    }

    case 'talking_friend':
    case 'debating': {
      // Benchmates physically FACE EACH OTHER with real eye contact, whispers behind cupped palms,
      // notebook citations, animated gesturing, and shared laugh beats!
      const isLaugh = gesture.face === 'laugh';
      const isWhisper = gesture.subGesture === 'whisper_palm';
      const isFriendlyWave = gesture.subGesture === 'friendly_wave';
      const isNotebookTap = gesture.subGesture === 'notebook_tap';
      const isChinProp = gesture.subGesture === 'chin_prop';
      const isTalking = gesture.face === 'talking' || gesture.face === 'angry';
      const gestureWave = isTalking ? Math.sin(tSec * 5.2 + seed) : 0;

      // Real pupil eye contact toward benchmate!
      look = [mateRightSign * 0.26, isLaugh ? -0.08 : isNotebookTap ? 0.22 : 0.02];
      localLean = [-mateRightSign * (isWhisper ? 0.075 : 0.05), isLaugh ? 0.02 : isWhisper ? 0.13 : 0.09];
      headPitch = isLaugh ? -0.14 : isNotebookTap ? 0.18 : 0.04;
      headRoll = isLaugh ? mateTurnSign * 0.14 : -mateTurnSign * 0.06;

      // Natural outward-forward elbows (eliminates stiff chicken-wing look!)
      elbowPoleR[0] = 0.88;
      elbowPoleR[1] = -0.26;
      elbowPoleR[2] = 0.20;
      elbowPoleL[0] = -0.88;
      elbowPoleL[1] = -0.26;
      elbowPoleL[2] = 0.20;

      const deskHandY = toD(deskTopUpM + 0.062);
      const gestureY = toD(deskTopUpM + (isTalking ? 0.21 + 0.04 * gestureWave : isLaugh ? 0.20 : 0.09));
      const deskHandFwd = toD(deskCenterFwdM - 0.10);

      if (student.seat === 'A') {
        // Seat A: Right arm is inner (toward Seat B); Left arm is outer
        if (isWhisper) {
          // Outer left hand cups secretly near cheek/mouth toward teacher; inner right steadies desk
          handL = local(hipsD, turn, toD(-0.10), toD(0.42), toD(0.24));
          handR = local(hipsD, turn, toD(0.16), deskHandY, deskHandFwd);
          handPoseL = 'open';
          handPoseR = 'relaxed';
        } else if (isFriendlyWave) {
          const wave = Math.sin(tSec * 6.5 + seed);
          handR = local(hipsD, turn, toD(0.21 + 0.03 * wave), toD(0.56 + 0.02 * Math.abs(wave)), toD(0.22));
          handL = local(hipsD, turn, toD(-0.17), deskHandY, deskHandFwd);
          handPoseR = 'open';
          handPoseL = 'relaxed';
        } else if (isNotebookTap) {
          const tap = Math.abs(Math.sin(tSec * 5.8 + seed));
          handR = local(hipsD, turn, toD(0.14), toD(deskTopUpM + 0.07 + 0.04 * tap), toD(deskCenterFwdM - 0.05));
          handL = local(hipsD, turn, toD(-0.16), deskHandY, deskHandFwd);
          handPoseR = 'point';
          handPoseL = 'open';
        } else if (isChinProp) {
          handR = local(hipsD, turn, toD(0.11), toD(0.45), toD(0.21));
          handL = local(hipsD, turn, toD(-0.16), deskHandY, deskHandFwd);
          handPoseR = 'open';
          handPoseL = 'relaxed';
        } else {
          handR = local(hipsD, turn, toD(0.18), gestureY, deskHandFwd - toD(0.05));
          handL = local(hipsD, turn, toD(-0.17), deskHandY, deskHandFwd);
          handPoseR = activity === 'debating' && isTalking ? 'point' : isTalking || isLaugh ? 'open' : 'relaxed';
          handPoseL = 'relaxed';
        }
      } else {
        // Seat B: Left arm is inner (toward Seat A); Right arm is outer
        if (isWhisper) {
          handR = local(hipsD, turn, toD(0.10), toD(0.42), toD(0.24));
          handL = local(hipsD, turn, toD(-0.16), deskHandY, deskHandFwd);
          handPoseR = 'open';
          handPoseL = 'relaxed';
        } else if (isFriendlyWave) {
          const wave = Math.sin(tSec * 6.5 + seed);
          handL = local(hipsD, turn, toD(-0.21 - 0.03 * wave), toD(0.56 + 0.02 * Math.abs(wave)), toD(0.22));
          handR = local(hipsD, turn, toD(0.17), deskHandY, deskHandFwd);
          handPoseL = 'open';
          handPoseR = 'relaxed';
        } else if (isNotebookTap) {
          const tap = Math.abs(Math.sin(tSec * 5.8 + seed));
          handL = local(hipsD, turn, toD(-0.14), toD(deskTopUpM + 0.07 + 0.04 * tap), toD(deskCenterFwdM - 0.05));
          handR = local(hipsD, turn, toD(0.16), deskHandY, deskHandFwd);
          handPoseL = 'point';
          handPoseR = 'open';
        } else if (isChinProp) {
          handL = local(hipsD, turn, toD(-0.11), toD(0.45), toD(0.21));
          handR = local(hipsD, turn, toD(0.16), deskHandY, deskHandFwd);
          handPoseL = 'open';
          handPoseR = 'relaxed';
        } else {
          handL = local(hipsD, turn, toD(-0.18), gestureY, deskHandFwd - toD(0.05));
          handR = local(hipsD, turn, toD(0.17), deskHandY, deskHandFwd);
          handPoseL = activity === 'debating' && isTalking ? 'point' : isTalking || isLaugh ? 'open' : 'relaxed';
          handPoseR = 'relaxed';
        }
      }
      break;
    }

    case 'thinking': {
      // Distinct thinker styles: chin-prop contemplation, sunlit window gaze, pencil-tap, or relaxing desk stretch!
      if (gesture.subGesture === 'desk_stretch') {
        const st = 0.5 + 0.5 * Math.sin(tSec * 2.2 + seed);
        localLean = [0, 0.01];
        headPitch = -0.14;
        headRoll = 0.06;
        handR = local(hipsD, turn, toD(0.21), toD(0.66 + 0.08 * st), toD(0.18));
        handL = local(hipsD, turn, toD(-0.21), toD(0.66 + 0.08 * st), toD(0.18));
        handPoseR = 'open';
        handPoseL = 'open';
        elbowPoleR[0] = 0.95;
        elbowPoleR[1] = 0.05;
        elbowPoleR[2] = 0.15;
        elbowPoleL[0] = -0.95;
        elbowPoleL[1] = 0.05;
        elbowPoleL[2] = 0.15;
      } else if (gesture.subGesture === 'notebook_tap') {
        const tap = Math.abs(Math.sin(tSec * 4.4 + seed));
        localLean = [-0.02, 0.10];
        headPitch = 0.14;
        headRoll = 0.07;
        look = [-0.10, 0.22];
        handL = local(hipsD, turn, toD(-0.13), toD(0.45 + 0.01 * breath), toD(0.20));
        handR = local(hipsD, turn, toD(0.15), toD(deskTopUpM + 0.068 + 0.032 * tap), toD(deskCenterFwdM - 0.07));
        handPoseL = 'open';
        handPoseR = 'point';
        elbowPoleL[0] = -0.75;
        elbowPoleL[1] = -0.1;
        elbowPoleL[2] = -0.35;
      } else {
        localLean = [0.03, 0.07 + 0.015 * breath];
        headPitch = gesture.subGesture === 'window_gaze' ? -0.10 : -0.07;
        headRoll = -0.10;
        look = gesture.subGesture === 'window_gaze' ? [-0.30, -0.12] : [0.22, -0.14];
        handR = local(hipsD, turn, toD(0.12), toD(0.46 + 0.01 * breath), toD(0.20));
        handL = local(hipsD, turn, toD(-0.17), toD(deskTopUpM + 0.06), toD(deskCenterFwdM - 0.08));
        handPoseR = 'open';
        handPoseL = 'relaxed';
        elbowPoleR[0] = 0.75;
        elbowPoleR[1] = -0.1;
        elbowPoleR[2] = -0.4;
      }
      break;
    }

    case 'raising_hand': {
      // Politely raises right gloved hand high with eager subtle wave while watching teacher/chalkboard
      const raiseWave = clamp(Math.sin(tSec * 1.15 + seed) * 0.8 + 0.65, 0, 1);
      const eagerSway = raiseWave > 0.65 ? Math.sin(tSec * 6.2 + seed) * 0.028 : 0;
      localLean = [0, 0.03 + 0.02 * raiseWave];
      headPitch = -0.06;
      look = [clamp(teacherTurnDelta * 0.4, -0.25, 0.25), -0.08];
      handR = local(
        hipsD,
        turn,
        toD(0.19 + eagerSway),
        toD(mix(deskTopUpM + 0.08, 0.84, raiseWave) + 0.015 * Math.abs(eagerSway)),
        toD(mix(deskCenterFwdM - 0.08, 0.16, raiseWave)),
      );
      handL = local(hipsD, turn, toD(-0.17), toD(deskTopUpM + 0.06), toD(deskCenterFwdM - 0.08));
      handPoseR = raiseWave > 0.45 ? 'open' : 'relaxed';
      handPoseL = 'relaxed';
      break;
    }

    case 'nudging_sleeper': {
      // Toby Grant (11B): reaches left gloved pointing finger sideways toward sleeping Kofi (11A) while watching teacher!
      const nudgeWave = Math.max(0, Math.sin(tSec * 2.2 + seed));
      const lookKofi = gesture.face === 'smug';
      look = lookKofi ? [-0.30, 0.14] : [clamp(teacherTurnDelta * 0.45, -0.25, 0.25), -0.05];
      localLean = [0.055 * nudgeWave, 0.085];
      handL = local(
        hipsD,
        turn,
        toD(-0.22 - 0.075 * nudgeWave),
        toD(deskTopUpM + 0.115),
        toD(deskCenterFwdM - 0.07),
      );
      handR = local(hipsD, turn, toD(0.17), toD(deskTopUpM + 0.062), toD(deskCenterFwdM - 0.08));
      handPoseL = nudgeWave > 0.35 ? 'point' : 'open';
      handPoseR = 'relaxed';
      elbowPoleL[0] = -0.92;
      elbowPoleL[1] = -0.18;
      elbowPoleL[2] = 0.20;
      break;
    }

    case 'writing':
    case 'sketching': {
      // Realistic line-by-line handwriting stroke across notebook + periodic chalkboard check!
      // Startled chatty kids who got watched by the teacher scribble extra briskly with quick nervous glances!
      const startled = gesture.subGesture === 'startled_write';
      const rate = startled ? 7.8 : 5.4;
      const linePhase = (tSec * (startled ? 0.95 : 0.65) + seed) % 1;
      const pageX = (linePhase - 0.5) * 0.075;
      const scribble = Math.sin(tSec * rate + seed);
      const lookBoard = Math.sin(tSec * 0.55 + seed) > (startled ? 0.68 : 0.58);
      localLean = [0, lookBoard ? 0.05 : 0.15];
      headPitch = lookBoard ? -0.04 : 0.34;
      look = lookBoard ? [clamp(teacherTurnDelta * 0.4, -0.25, 0.25), -0.05] : [0, 0.26];
      handL = local(hipsD, turn, toD(-0.15), toD(deskTopUpM + 0.06), toD(deskCenterFwdM - 0.05));
      handR = local(
        hipsD,
        turn,
        toD(0.09 + pageX + 0.012 * scribble),
        toD(deskTopUpM + 0.072),
        toD(deskCenterFwdM - 0.055 + 0.014 * Math.cos(tSec * rate * 0.8 + seed)),
      );
      handPoseR = 'grip';
      handPoseL = 'open';
      if (activity === 'sketching' && student.id === 'stu-06') {
        heldProp = { hand: 'L', kind: 'notebook', pitch: 0.4, yaw: 0.2 };
      }
      break;
    }

    case 'listening':
    default: {
      // Attentive posture facing board/teacher with varied relaxed hand placements & natural eye tracking
      const startled = gesture.subGesture === 'startled_write';
      const handVariant = student.rollNumber % 3;
      localLean = [0, 0.05 + 0.015 * breath];
      headPitch = -0.04 + 0.045 * Math.sin(tSec * 1.4 + seed);
      look = [clamp(teacherTurnDelta * 0.38, -0.26, 0.26), startled ? -0.06 : 0.0];
      if (handVariant === 1 && !startled) {
        // Hands folded loosely together on center-front of desk
        handR = local(hipsD, turn, toD(0.08), toD(deskTopUpM + 0.064), toD(deskCenterFwdM - 0.07));
        handL = local(hipsD, turn, toD(-0.08), toD(deskTopUpM + 0.060), toD(deskCenterFwdM - 0.08));
        handPoseR = 'relaxed';
        handPoseL = 'relaxed';
      } else {
        handR = local(hipsD, turn, toD(0.17), toD(deskTopUpM + 0.06), toD(deskCenterFwdM - 0.08));
        handL = local(hipsD, turn, toD(-0.17), toD(deskTopUpM + 0.06), toD(deskCenterFwdM - 0.08));
        handPoseR = startled ? 'open' : 'relaxed';
        handPoseL = startled ? 'open' : 'relaxed';
      }
      break;
    }
  }

  // Sleeping heads turn sharply sideways and drop low to rest cheek directly on folded arms
  const finalHeadTurn =
    activity === 'sleeping'
      ? Math.PI + (student.id === 'stu-21' ? 1.05 : -1.02)
      : headTurn;
  const sleepHeadDropD =
    activity === 'sleeping' ? -0.018 - 0.008 * Math.sin(tSec * 1.15 + seed) : 0;

  const qBlink = Math.round(clamp(blink, 0, 1) * 4) / 4;
  const qMouthOpen = Math.round(clamp(mouthOpen, 0, 1) * 6) / 6;

  const face: Face = {
    eyes,
    lid,
    lowerLid,
    blink: qBlink,
    irisColor: spec.defaultFace.irisColor,
    eyelash: spec.defaultFace.eyelash,
    noseStyle: spec.defaultFace.noseStyle,
    cuteNose: spec.defaultFace.cuteNose,
    browWeight: spec.defaultFace.browWeight,
    locks: spec.style.hair?.color,
    locksStyle: spec.defaultFace.locksStyle,
    mouth,
    mouthOpen: qMouthOpen,
    brows,
    blush,
    angerVein,
    sweat,
    look,
  };

  const pose: Pose3 = {
    hips: hipsD,
    turn,
    localLean,
    head: {
      turn: finalHeadTurn,
      pitch: headPitch,
      roll: headRoll,
      dy: sleepHeadDropD,
    },
    footR,
    footL,
    handR,
    handL,
    handPoseR,
    handPoseL,
    heldProp,
    elbowPoleR,
    elbowPoleL,
    kneePoleR,
    kneePoleL,
    clothSway,
    face,
  };

  return {
    pose,
    activity,
    cue: gesture.cue,
    groundD: 0,
    seatSurfaceD: (ROOM_BOUNDS.benchSeatH + 0.014) / (KIT_D_SCALE * k),
    headTurn: finalHeadTurn,
    hipY: hipsD[1],
  };
}

/**
 * Builds a complete Cartoon Shorts Kit `Pose3` for walking faculty (Mr. Thiory & Mr. Joj Sir),
 * using the kit's authentic `walkCycle()` stride, hip bounce, counter-twist, swinging coat & tie,
 * and lecture gestures cleanly grounded on both the raised front dais and the classroom aisle floor.
 */
export function buildClassroomTeacherPose(
  id: 'thiory' | 'joj',
  env: EnvironmentMode,
  tSec: number,
  clothSway?: ChainSway,
): EvaluatedKitFaculty {
  const walk = getFacultyWalkPose(id, env, tSec);
  const spec = getRoomFacultySpec(id);

  if (!walk) {
    // Hidden off-stage placeholder pose
    const hiddenPose: Pose3 = {
      hips: [0, 1.2, 0],
      turn: 0,
      footR: { p: [-0.15, ANKLE_Y, 0], heading: 0 },
      footL: { p: [0.15, ANKLE_Y, 0], heading: 0 },
      handR: [-0.35, 1.1, 0.2],
      handL: [0.35, 1.1, 0.2],
      face: { eyes: 'moon', mouth: 'line' },
    };
    return {
      visible: false,
      pose: hiddenPose,
      groundD: 0,
      worldX: 0,
      worldY: 0,
      worldZ: 0,
      headingRad: 0,
      isWalking: false,
      isWritingBoard: false,
    };
  }

  const groundM = daisElevationAtZ(walk.z);
  const groundD = groundM / KIT_D_SCALE;
  const xD = walk.x / KIT_D_SCALE;
  const zD = walk.z / KIT_D_SCALE;
  const k = spec.style.size ?? 1;

  // Kit walkCycle expects frame count `f` (period = 21.2 f per 2 steps)
  const walkFrames = walk.stridePhase * 3.37;
  const strideLen = walk.isWalking
    ? walk.isWritingBoard
      ? 0.20
      : id === 'thiory'
        ? 0.44
        : 0.38
    : 0;
  const wc = walkCycle([xD, zD], walk.headingRad, walkFrames, 1.21, strideLen, 0.17);

  // Offset every vertical position by +groundD so shoes stay planted on both dais (0.16 m) & floor (0 m)
  const hips: V3 = [
    wc.hips[0],
    (walk.isWalking ? wc.hips[1] : 1.21 + 0.015 * Math.sin(tSec * 2.2)) + groundD,
    wc.hips[2],
  ];
  const footR: Foot = {
    p: [wc.footR.p[0], wc.footR.p[1] + groundD, wc.footR.p[2]],
    heading: wc.footR.heading,
    toe: walk.isWalking ? wc.footR.toe : 0,
  };
  const footL: Foot = {
    p: [wc.footL.p[0], wc.footL.p[1] + groundD, wc.footL.p[2]],
    heading: wc.footL.heading,
    toe: walk.isWalking ? wc.footL.toe : 0,
  };

  const turn = walk.headingRad + (walk.isWalking ? wc.torsoTwist : 0);
  const swing = walk.isWalking ? wc.forwardR * 0.32 : 0;

  // Helper placing a world-meter point into scaled Kit D coordinates (exact inverse of kitJointToWorld)
  const worldToKitD = (wx: number, wy: number, wz: number): V3 => [
    (wx / KIT_D_SCALE - hips[0] * (1 - k)) / k,
    (wy / KIT_D_SCALE - groundD * (1 - k)) / k,
    (wz / KIT_D_SCALE - hips[2] * (1 - k)) / k,
  ];

  let handR: V3;
  let handL: V3;
  let handPoseR: HandPoseKind = 'relaxed';
  let handPoseL: HandPoseKind = 'relaxed';
  let heldProp: Pose3['heldProp'] = undefined;
  let localLean: [number, number] = [0, walk.isWalking ? 0.05 : 0.02];
  let headPitch = 0.02;
  let headTurn = walk.headingRad;
  let face: Face;

  const blinkPeriod = id === 'thiory' ? 4.4 : 5.1;
  const blinkPhase = (tSec + (id === 'thiory' ? 0.7 : 2.1)) % blinkPeriod;
  const rawBlink = blinkPhase < 0.14 ? Math.sin((blinkPhase / 0.14) * Math.PI) : 0;
  const blink = Math.round(rawBlink * 4) / 4;

  if (walk.isWritingBoard && walk.chalkState) {
    // Teacher stands facing the chalkboard and slowly writes real equations/diagrams with a white chalk stick.
    // While actively writing (`cs.isDrawing`): chalk touches slate with natural micro-scribble.
    // During line transitions (`!cs.isDrawing`): teacher steps calmly, lifts chalk to gesture/point toward what was written,
    // and glances warmly/sternly over shoulder to explain to the class!
    const cs = walk.chalkState;
    const scribbleX = cs.isDrawing ? Math.sin(tSec * 16) * 0.014 : 0;
    const scribbleY = cs.isDrawing ? Math.cos(tSec * 20) * 0.011 : 0;
    const targetWX = clamp(cs.worldX + scribbleX, walk.x - 0.10, walk.x + 0.68);
    const targetWY = clamp(cs.worldY + scribbleY, 1.24, 2.08);
    const targetWZ = cs.worldZ + (cs.isDrawing ? 0.11 : 0.25);

    handR = worldToKitD(targetWX, targetWY, targetWZ);
    handPoseR = cs.isDrawing ? 'grip' : 'point';
    heldProp = { hand: 'R', kind: 'chalk', pitch: 0.12, yaw: -0.08 };

    // Left hand either steadies waist/notebook while writing, or opens toward class while explaining between lines!
    if (cs.isDrawing) {
      handL = local(hips, turn, -0.32, 0.34, 0.22);
      handPoseL = id === 'thiory' ? 'grip' : 'relaxed';
    } else {
      handL = local(hips, turn, -0.38, 0.50 + 0.04 * Math.sin(tSec * 3.4), 0.28);
      handPoseL = 'open';
    }

    localLean = [cs.isDrawing ? 0.05 : -0.03, cs.isDrawing ? 0.08 : 0.04];
    const chalkRelX = targetWX - walk.x;
    const chalkRelY = targetWY - (groundM + 1.48);
    // Brief natural over-shoulder glance at class between equation lines!
    const glanceBack = !cs.isDrawing ? 0.46 : Math.sin(tSec * 0.9) > 0.85 ? 0.24 : 0;
    const lookAngle = Math.PI - clamp(chalkRelX * 0.55, -0.32, 0.42) - glanceBack;
    headTurn = lookAngle;
    headPitch = !cs.isDrawing ? 0.04 : clamp(-chalkRelY * 0.45, -0.26, 0.24);

    if (id === 'thiory') {
      face = {
        eyes: 'sharp',
        irisColor: spec.defaultFace.irisColor,
        noseStyle: 'anime',
        browWeight: 'thick',
        locks: spec.style.hair?.color,
        locksStyle: 'messy',
        mouth: !cs.isDrawing || Math.sin(tSec * 6.0) > 0.2 ? 'talk' : 'line',
        mouthOpen: !cs.isDrawing ? 0.65 : 0.5,
        brows: { ang: 0.24, height: -0.10 },
        lowerLid: 0.16,
        blink,
        blush: 0.05,
        look: !cs.isDrawing ? [0.24, 0.04] : [0, 0],
      };
    } else {
      face = {
        eyes: 'moon',
        irisColor: spec.defaultFace.irisColor,
        noseStyle: 'anime',
        browWeight: 'thick',
        locks: spec.style.hair?.color,
        locksStyle: 'sideSwept',
        mouth: !cs.isDrawing && Math.sin(tSec * 4.5) > 0 ? 'openSmile' : 'smile',
        mouthOpen: 0.48,
        brows: { ang: -0.05, height: 0.08 },
        blink,
        blush: 0.08,
        look: !cs.isDrawing ? [0.22, 0.04] : [0, 0],
      };
    }
  } else if (id === 'thiory') {
    const lecturePulse = Math.sin(tSec * 3.8);
    const beat = Math.floor((tSec % 16) / 4); // 4 expressive lecture beats!
    const isScolding = !walk.isWalking && env === 'thiory';
    const inAisle = walk.z > ROOM_BOUNDS.daisDepth + 0.4;
    // Holds physics notebook in left hand throughout lecture & patrol
    heldProp = { hand: 'L', kind: 'notebook', pitch: 0.25, yaw: -0.25 };

    let teacherLook: [number, number] = [0, 0];
    if (walk.isWalking) {
      // Natural walking stride while glancing side-to-side at students' desks!
      const inspectPan = Math.sin(tSec * 1.35);
      handR = local(hips, turn, 0.36, 0.22 + Math.max(0, -swing) * 0.14, -swing * 0.72 + 0.08);
      handL = local(hips, turn, -0.34, 0.38, 0.24 + swing * 0.22);
      handPoseR = 'grip';
      handPoseL = 'grip';
      headTurn = walk.headingRad + inspectPan * 0.36;
      headPitch = inAisle ? 0.14 : 0.04;
      teacherLook = [inspectPan * 0.22, inAisle ? 0.16 : 0.04];
    } else if (inAisle) {
      // Mid-aisle notebook inspection pause: leans slightly toward nearby bench, points sternly at student work!
      const sideInspect = Math.sin(tSec * 0.65) >= 0 ? 1 : -1;
      handR = local(hips, turn, 0.30 * sideInspect, 0.56 + 0.08 * lecturePulse, 0.40);
      handL = local(hips, turn, -0.32, 0.42, 0.26);
      handPoseR = lecturePulse > 0 ? 'point' : 'open';
      handPoseL = 'grip';
      localLean = [0.04 * sideInspect, 0.12];
      headTurn = walk.headingRad + sideInspect * 0.42;
      headPitch = 0.20;
      teacherLook = [sideInspect * 0.22, 0.20];
    } else if (beat === 1) {
      // Beat 1: Tapping open physics notebook sharply with right index finger to stress exam theorem!
      const tap = Math.abs(Math.sin(tSec * 5.2));
      handR = local(hips, turn, -0.06, 0.48 + 0.07 * tap, 0.36);
      handL = local(hips, turn, -0.26, 0.44, 0.32);
      handPoseR = 'point';
      handPoseL = 'grip';
      localLean = [0, 0.09];
      headTurn = walk.headingRad + Math.sin(tSec * 1.1) * 0.20;
      headPitch = 0.10;
    } else if (beat === 2) {
      // Beat 2: Broad open-palm "Pay attention everyone!" rhetorical lecture sweep!
      const sweep = Math.sin(tSec * 2.4);
      handR = local(hips, turn, 0.44 + 0.06 * sweep, 0.68 + 0.08 * lecturePulse, 0.38);
      handL = local(hips, turn, -0.38, 0.52 + 0.05 * lecturePulse, 0.30);
      handPoseR = 'open';
      handPoseL = 'grip';
      localLean = [0, 0.06];
      headTurn = walk.headingRad + sweep * 0.34;
      teacherLook = [sweep * 0.24, 0.02];
    } else if (beat === 3) {
      // Beat 3: Stern scanning of the back row with right hand poised near chin/collar!
      const scan = Math.sin(tSec * 1.4);
      handR = local(hips, turn, 0.18, 0.88, 0.28);
      handL = local(hips, turn, -0.32, 0.40, 0.26);
      handPoseR = 'open';
      handPoseL = 'grip';
      localLean = [0, 0.04];
      headTurn = walk.headingRad + scan * 0.38;
      headPitch = -0.02;
      teacherLook = [scan * 0.28, 0];
    } else {
      // Beat 0: Classic emphatic pointing lecture!
      handR = local(hips, turn, 0.36, 0.72 + 0.14 * lecturePulse, 0.42 + 0.08 * lecturePulse);
      handL = local(hips, turn, -0.32, 0.42, 0.28);
      handPoseR = lecturePulse > 0 ? 'point' : 'open';
      handPoseL = 'grip';
      localLean = [0, 0.08];
      headTurn = walk.headingRad + Math.sin(tSec * 1.1) * 0.24;
    }

    face = {
      eyes: 'sharp',
      irisColor: spec.defaultFace.irisColor,
      noseStyle: 'anime',
      browWeight: 'thick',
      locks: spec.style.hair?.color,
      locksStyle: 'messy',
      mouth: isScolding && Math.sin(tSec * 7.5) > -0.1 ? 'talk' : 'frown',
      mouthOpen: 0.72,
      brows: { ang: 0.38, height: -0.18 },
      lowerLid: 0.24,
      angerVein: isScolding && env === 'thiory' && beat !== 3,
      blink,
      blush: 0.05,
      look: teacherLook,
    };
  } else {
    // Mr. Joj Sir: calm dignified stride, warm storytelling gestures, glasses-adjust, inviting hand-raisers & aisle nods!
    const gentleWave = Math.sin(tSec * 1.8);
    const beat = Math.floor((tSec % 16) / 4);
    const inAisle = walk.z > ROOM_BOUNDS.daisDepth + 0.4;
    let jojLook: [number, number] = [0, 0];

    if (walk.isWalking) {
      const inspectPan = Math.sin(tSec * 1.05);
      handR = local(hips, turn, 0.35, 0.18, -swing * 0.62 + 0.06);
      handL = local(hips, turn, -0.35, 0.18, swing * 0.62 + 0.06);
      handPoseR = 'relaxed';
      handPoseL = 'relaxed';
      headTurn = walk.headingRad + inspectPan * 0.34;
      headPitch = inAisle ? 0.12 : 0.03;
      jojLook = [inspectPan * 0.20, inAisle ? 0.14 : 0.03];
    } else if (inAisle) {
      // Warm approving aisle inspection pause: gentle nod & reassuring open palm toward student desk
      const sideInspect = Math.sin(tSec * 0.55) >= 0 ? 1 : -1;
      handR = local(hips, turn, 0.30 * sideInspect, 0.48 + 0.05 * gentleWave, 0.34);
      handL = local(hips, turn, -0.28, 0.26, 0.16);
      handPoseR = 'open';
      handPoseL = 'relaxed';
      localLean = [0.03 * sideInspect, 0.09];
      headTurn = walk.headingRad + sideInspect * 0.38;
      headPitch = 0.16 + 0.05 * Math.sin(tSec * 2.8);
      jojLook = [sideInspect * 0.20, 0.16];
    } else if (beat === 1) {
      // Beat 1: Iconic wise headmaster glasses-adjust / thoughtful chin stroke!
      handR = local(hips, turn, 0.14, 0.94 + 0.02 * gentleWave, 0.27);
      handL = local(hips, turn, -0.30, 0.26, 0.18);
      handPoseR = 'open';
      handPoseL = 'relaxed';
      headTurn = walk.headingRad + Math.sin(tSec * 0.7) * 0.20;
      headPitch = 0.02;
    } else if (beat === 2) {
      // Beat 2: Warm inviting gesture toward raising-hand students (front-left/center)!
      handR = local(hips, turn, 0.38, 0.64 + 0.06 * gentleWave, 0.40);
      handL = local(hips, turn, -0.34, 0.52 + 0.04 * gentleWave, 0.34);
      handPoseR = 'open';
      handPoseL = 'open';
      localLean = [0, 0.05];
      headTurn = walk.headingRad - 0.24 + 0.08 * gentleWave;
      headPitch = 0.04;
      jojLook = [-0.18, 0.04];
    } else if (beat === 3) {
      // Beat 3: Dignified hands clasped calmly in front while nodding warmly!
      handR = local(hips, turn, 0.10, 0.34, 0.28);
      handL = local(hips, turn, -0.10, 0.33, 0.28);
      handPoseR = 'relaxed';
      handPoseL = 'relaxed';
      headTurn = walk.headingRad + Math.sin(tSec * 0.8) * 0.26;
      headPitch = 0.04 + 0.05 * Math.sin(tSec * 2.5);
    } else {
      // Beat 0: Welcoming gentle storytelling arc
      handR = local(hips, turn, 0.32, 0.56 + 0.06 * gentleWave, 0.34);
      handL = local(hips, turn, -0.30, 0.26, 0.16);
      handPoseR = 'open';
      handPoseL = 'relaxed';
      headTurn = walk.headingRad + Math.sin(tSec * 0.75) * 0.26;
      headPitch = 0.03;
    }

    face = {
      eyes: 'moon',
      irisColor: spec.defaultFace.irisColor,
      noseStyle: 'anime',
      browWeight: 'thick',
      locks: spec.style.hair?.color,
      locksStyle: 'sideSwept',
      mouth: !walk.isWalking && Math.sin(tSec * 4.2) > 0.35 ? 'openSmile' : 'smile',
      mouthOpen: 0.55,
      brows: { ang: -0.06, height: 0.10 },
      blink,
      blush: 0.10,
      look: jojLook,
    };
  }

  const pose: Pose3 = {
    hips,
    turn,
    localLean,
    head: {
      turn: headTurn,
      pitch: headPitch,
      roll: Math.sin(tSec * 1.2 + (id === 'thiory' ? 0 : 1.4)) * 0.04,
    },
    footR,
    footL,
    handR,
    handL,
    handPoseR,
    handPoseL,
    heldProp,
    clothSway,
    coat: walk.isWalking ? 0.16 * Math.abs(wc.forwardR) : 0.04,
    face,
  };

  return {
    visible: true,
    pose,
    groundD,
    worldX: walk.x,
    worldY: groundM,
    worldZ: walk.z,
    headingRad: walk.headingRad,
    isWalking: walk.isWalking,
    isWritingBoard: walk.isWritingBoard,
    chalkState: walk.chalkState,
  };
}
