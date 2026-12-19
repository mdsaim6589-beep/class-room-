import {
  charBlink,
  drawAnimeChar,
  drawBgCenterSouth,
  drawBgCorridor,
  drawBgFront,
  drawBgFrontOpen,
  drawBgSideWin,
  drawChairBack,
  drawDesk,
  drawDreadLines,
  drawDustMotes,
  drawFloorShadow,
  drawPodium,
  drawSpeedLines,
  drawSubtitle,
  drawSunbeams,
  drawWindStreaks,
  ease,
  easeOutCubic,
  K,
  lerp,
  PALETTE,
  popCallout,
  STAGE_H,
  STAGE_W,
  stampHit,
} from './animeKit';
import { buildStudentAnimeSpec, FACULTY_ANIME } from './oakridgeCast';
import { INITIAL_STUDENTS } from '../data/characters';
import { EnvironmentMode, Student } from '../types/classroom';

export interface StoryShot {
  id: string;
  index: number;
  title: string;
  act: 'Thiory Rules' | 'Room 204 Chaos' | 'The Quiet Arrival';
  environment: EnvironmentMode;
  duration: number;
  speaker: string;
  caption: string;
  words: string[];
  callout?: string;
}

const studentById = new Map<string, Student>(INITIAL_STUDENTS.map((s) => [s.id, s]));
const specFor = (id: string) => {
  const s = studentById.get(id) ?? INITIAL_STUDENTS[0];
  return buildStudentAnimeSpec(s);
};

export const STORY_SHOTS: StoryShot[] = [
  {
    id: 'corridor',
    index: 1,
    title: 'Outside Room 204',
    act: 'Thiory Rules',
    environment: 'thiory',
    duration: 3.0,
    speaker: 'Narrator',
    caption: 'Period three begins — and everyone down the hall already hears the ruler.',
    words: ['PERIOD', 'THREE:', 'ROOM', '204'],
  },
  {
    id: 'podium_slam',
    index: 2,
    title: 'The Podium Slam',
    act: 'Thiory Rules',
    environment: 'thiory',
    duration: 3.2,
    speaker: 'Mr. Thiory',
    caption: 'Mr. Thiory slams his palm across the oak podium until yellow chalk leaps into the air.',
    words: ['EYES', 'FRONT,', 'EVERY', 'SINGLE', 'ONE!'],
    callout: 'THUD!',
  },
  {
    id: 'thiory_glare',
    index: 3,
    title: 'Silence!',
    act: 'Thiory Rules',
    environment: 'thiory',
    duration: 2.8,
    speaker: 'Mr. Thiory',
    caption: 'One crooked tie, one angry eyebrow, zero patience left for anyone.',
    words: ['ONE', 'WHISPER', 'AND', 'YOU', 'STAND!'],
    callout: 'SILENCE!',
  },
  {
    id: 'bench_sweep',
    index: 4,
    title: 'Twelve Benches Wide',
    act: 'Thiory Rules',
    environment: 'thiory',
    duration: 3.4,
    speaker: 'Narrator',
    caption: 'Twenty-four students across twelve wooden benches — good, funny, quiet, and fiercely bright.',
    words: ['TWENTY-FOUR', 'MINDS,', 'ONE', 'TENSE', 'ROOM'],
  },
  {
    id: 'arjun_nadia',
    index: 5,
    title: 'Front-Row Crossfire',
    act: 'Room 204 Chaos',
    environment: 'free',
    duration: 3.2,
    speaker: 'Arjun & Nadia',
    caption: 'Arjun Mehta and Nadia Kovacs lock eyes over a dropped cosine factor on Bench 2.',
    words: ['YOUR', 'FREE-BODY', 'DIAGRAM', 'IS', 'WRONG!'],
    callout: 'WRONG!',
  },
  {
    id: 'leo_samir',
    index: 6,
    title: 'Behind the Notebook',
    act: 'Room 204 Chaos',
    environment: 'thiory',
    duration: 3.2,
    speaker: 'Leo & Samir',
    caption: 'The instant Mr. Thiory turns to the board, Bench 5 launches an uncannily accurate impression.',
    words: ['DO', 'THE', 'CROOKED', 'TIE', 'AGAIN!'],
    callout: 'SNRK!',
  },
  {
    id: 'quiet_window',
    index: 7,
    title: 'Sunlight by the Glass',
    act: 'Room 204 Chaos',
    environment: 'free',
    duration: 3.0,
    speaker: 'Sora & Clara',
    caption: 'By the tall arched windows, Sora Takahashi and Clara Vance never say a word.',
    words: ['...', 'JUST', 'CHALK', 'AND', 'CLOUDS'],
  },
  {
    id: 'vikram_zara',
    index: 8,
    title: 'Bench 6 Sparring',
    act: 'Room 204 Chaos',
    environment: 'free',
    duration: 3.0,
    speaker: 'Vikram & Zara',
    caption: 'Vikram corrects three rows at once while Zara turns his scowl into comedy.',
    words: ['RELAX,', 'EINSTEIN', '—', 'BREATHE!'],
    callout: 'BURN!',
  },
  {
    id: 'back_row_stamp',
    index: 9,
    title: 'Back-Row Detention',
    act: 'Room 204 Chaos',
    environment: 'thiory',
    duration: 3.0,
    speaker: 'Mr. Thiory',
    caption: 'Kofi, Toby, Benny, and Dante push Mr. Thiory’s patience right past the boiling point.',
    words: ['BACK', 'ROW!', 'STAY', 'AFTER', 'BELL!'],
    callout: 'DETENTION!',
  },
  {
    id: 'chalk_snap',
    index: 10,
    title: 'The Chalk Snaps',
    act: 'Room 204 Chaos',
    environment: 'thiory',
    duration: 2.8,
    speaker: 'Narrator',
    caption: 'A sharp gust sweeps past the sill — and the white chalk splits cleanly in two.',
    words: ['NOBODY', 'DARES', 'TO', 'BLINK...'],
    callout: 'CRACK!',
  },
  {
    id: 'door_slides',
    index: 11,
    title: 'The Sliding Door',
    act: 'The Quiet Arrival',
    environment: 'joj',
    duration: 3.0,
    speaker: 'Narrator',
    caption: 'No shouting. No ruler. Only the wooden door gliding softly open into golden light.',
    words: ['THEN', 'THE', 'HALL', 'GOES', 'STILL'],
  },
  {
    id: 'joj_entrance',
    index: 12,
    title: 'Enter Mr. Joj Sir',
    act: 'The Quiet Arrival',
    environment: 'joj',
    duration: 3.6,
    speaker: 'Mr. Joj Sir',
    caption: 'Good-looking, composed, and quietly wise — Mr. Joj Sir brings calm just by standing there.',
    words: ['A', 'QUIET', 'ROOM', 'NEEDS', 'NO', 'FEAR'],
  },
  {
    id: 'instant_respect',
    index: 13,
    title: 'Every Bench Settles',
    act: 'The Quiet Arrival',
    environment: 'joj',
    duration: 3.4,
    speaker: 'Room 204',
    caption: 'Arjun drops his pen, Leo hides his grin, and Elena smiles proudly from Bench 1.',
    words: ['EVEN', 'THE', 'LOUDEST', 'STOP', 'NOW'],
  },
  {
    id: 'respect_finale',
    index: 14,
    title: 'Quiet Respect',
    act: 'The Quiet Arrival',
    environment: 'joj',
    duration: 3.4,
    speaker: 'Mr. Joj Sir',
    caption: 'Two teachers. Twenty-four unforgettable students. One sunlit Room 204.',
    words: ['RESPECT', 'BEATS', 'FEAR', 'EVERY', 'TIME'],
    callout: 'RESPECT.',
  },
];

export function getTotalStoryDuration(): number {
  return STORY_SHOTS.reduce((sum, s) => sum + s.duration, 0);
}

export function getShotAtTime(t: number): { shot: StoryShot; localT: number; startT: number } {
  const total = getTotalStoryDuration();
  const wrapped = ((t % total) + total) % total;
  let acc = 0;
  for (const shot of STORY_SHOTS) {
    if (wrapped < acc + shot.duration) {
      return { shot, localT: wrapped - acc, startT: acc };
    }
    acc += shot.duration;
  }
  const last = STORY_SHOTS[STORY_SHOTS.length - 1];
  return { shot: last, localT: last.duration - 0.001, startT: total - last.duration };
}

export function getSubtitleAtTime(shot: StoryShot, localT: number): number {
  if (!shot.words.length) return 0;
  const usable = Math.max(shot.duration - 0.35, 0.4);
  const progress = Math.max(0, Math.min(0.999, localT / usable));
  return Math.floor(progress * shot.words.length);
}

export function getShotStartTime(shotId: string): number {
  let acc = 0;
  for (const shot of STORY_SHOTS) {
    if (shot.id === shotId) return acc;
    acc += shot.duration;
  }
  return 0;
}

function drawDeskWithStudent(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  s: number,
  studentId: string,
  opts: Parameters<typeof drawAnimeChar>[5] = {},
  deskOpts: { notebook?: boolean; cracked?: boolean } = { notebook: true },
) {
  drawChairBack(ctx, x, feetY, s);
  drawAnimeChar(ctx, x, feetY + 18 * s, s, specFor(studentId), { seated: true, ...opts });
  drawDesk(ctx, x, feetY, s, deskOpts);
}

function applyCamera(ctx: CanvasRenderingContext2D, zoom: number, panX = 0, panY = 0, shakeX = 0, shakeY = 0) {
  ctx.translate(STAGE_W / 2 + panX + shakeX, STAGE_H / 2 + panY + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-STAGE_W / 2, -STAGE_H / 2);
}

export function renderStoryFrame(
  ctx: CanvasRenderingContext2D,
  shot: StoryShot,
  localT: number,
  globalT: number,
) {
  ctx.save();
  ctx.clearRect(0, 0, STAGE_W, STAGE_H);
  const u = Math.min(Math.max(localT / shot.duration, 0), 1);

  switch (shot.id) {
    case 'corridor': {
      const zoom = lerp(1.0, 1.09, ease(u));
      const shake = localT > 1.7 ? Math.sin(localT * 52) * 8 * (1 - K(localT, 1.7, 0.45)) : 0;
      ctx.save();
      applyCamera(ctx, zoom, 0, lerp(16, -12, ease(u)), shake, shake * 0.4);
      drawBgCorridor(ctx);
      drawFloorShadow(ctx, 290, 1340, 1.15);
      drawAnimeChar(ctx, 290, 1340, 1.1, FACULTY_ANIME.joj, {
        face: 0.25,
        yaw: 0.22,
        eyes: charBlink(globalT, 'joj') ? 'closed' : 'half',
        mouth: 'flat',
        arms: ['fold_calm', 'hold_briefcase'],
        props: ['none', 'briefcase'],
        walkPhase: (localT * 1.4) % 1,
        bob: Math.sin(localT * 3.8) * 6,
      });
      drawDustMotes(ctx, globalT, 20, 11);
      ctx.restore();
      break;
    }

    case 'podium_slam': {
      const slamDt = localT - 0.55;
      const shakeMag = slamDt > 0 ? Math.exp(-slamDt * 7.5) * 26 : 0;
      const sx = Math.sin(globalT * 68) * shakeMag;
      const sy = Math.cos(globalT * 58) * shakeMag * 0.8;
      ctx.save();
      applyCamera(ctx, lerp(1.02, 1.08, ease(u)), 0, 0, sx, sy);
      drawBgFront(ctx, ['F = m · a', 'QUIET NOW!', 'NO EXCUSES']);
      drawFloorShadow(ctx, 540, 1350, 1.35);
      drawAnimeChar(ctx, 540, 1350, 1.28, FACULTY_ANIME.thiory, {
        yaw: 0.04,
        eyes: 'glare',
        mouth: 'grit',
        mouthMood: 'angry',
        mouthShape: slamDt > 0 ? 'D' : 'C',
        brow: -0.4,
        browTilt: 0.95,
        vein: localT > 0.2 ? localT : 0,
        arms: slamDt > 0 ? ['desk_slam', 'hold_ruler'] : ['gesture', 'hold_ruler'],
        props: ['none', 'ruler'],
        bodyTilt: slamDt > 0 && slamDt < 0.25 ? 4 : 0,
      });
      drawPodium(ctx, 540, 1465, 1.22, {
        ruler: false,
        chalkBounce: slamDt > 0 && slamDt < 0.85 ? slamDt : 0,
      });
      ctx.restore();
      if (slamDt > 0) {
        popCallout(ctx, 'THUD!', 815, 595, slamDt, 112, PALETTE.RED, -8, 18);
      }
      break;
    }

    case 'thiory_glare': {
      ctx.save();
      drawSpeedLines(ctx, 540, 860, Math.floor(globalT * 10), 82, 'rgba(30, 12, 16, 0.72)', '#6C2224', 280);
      applyCamera(ctx, lerp(1.0, 1.12, ease(u)), 0, 0, Math.sin(globalT * 50) * 5, 0);
      drawAnimeChar(ctx, 540, 1520, 1.9, FACULTY_ANIME.thiory, {
        yaw: -0.05,
        eyes: 'glare',
        mouth: 'grit',
        mouthMood: 'scolding',
        mouthShape: 'D',
        brow: -0.45,
        browTilt: 1.0,
        vein: globalT,
        arms: ['hold_ruler', 'point_fwd'],
        props: ['ruler', 'chalk'],
        rim: '#FFE0A3',
      });
      ctx.restore();
      popCallout(ctx, 'SILENCE!', 540, 420, localT - 0.12, 116, PALETTE.YELLOW, -5, 18);
      break;
    }

    case 'bench_sweep': {
      const panX = lerp(90, -90, ease(u));
      ctx.save();
      applyCamera(ctx, 1.02, panX, 0);
      drawBgFront(ctx, ['12 BENCHES', '24 STUDENTS', '∑F = ma']);
      // Back-row silhouettes
      drawDeskWithStudent(ctx, 180, 1080, 0.74, 'stu-19', { eyes: 'half', dread: 0.25 });
      drawDeskWithStudent(ctx, 430, 1080, 0.74, 'stu-20', { eyes: 'squint', mouth: 'smirk', arms: ['whisper', 'desk_rest'] });
      drawDeskWithStudent(ctx, 680, 1080, 0.74, 'stu-21', { eyes: 'deadpan', mouth: 'smirk', arms: ['hide_laugh', 'desk_rest'] });
      drawDeskWithStudent(ctx, 930, 1080, 0.74, 'stu-24', { eyes: 'glare', browTilt: 0.75 });
      // Front-row featured students
      drawDeskWithStudent(ctx, 210, 1345, 0.96, 'stu-01', { eyes: 'dot', mouth: 'flat', arms: ['write_notes', 'desk_rest'], props: ['pen', 'notebook'] });
      drawDeskWithStudent(ctx, 540, 1365, 1.0, 'stu-03', { eyes: 'glare', mouth: 'scowl', browTilt: 0.85, vein: globalT });
      drawDeskWithStudent(ctx, 870, 1345, 0.96, 'stu-09', { eyes: 'squint', mouth: 'smirk', sweat: globalT * 0.6, arms: ['hide_laugh', 'desk_rest'] });
      drawDustMotes(ctx, globalT, 22, 7);
      ctx.restore();
      break;
    }

    case 'arjun_nadia': {
      ctx.save();
      drawSpeedLines(ctx, 540, 860, Math.floor(globalT * 8), 64, 'rgba(32, 20, 24, 0.55)', '#D7A36B', 260);
      applyCamera(ctx, lerp(1.02, 1.09, ease(u)), 0, 0);
      drawDeskWithStudent(ctx, 285, 1370, 1.18, 'stu-03', {
        yaw: 0.28,
        eyes: 'glare',
        mouth: 'grit',
        mouthShape: 'C',
        brow: -0.35,
        browTilt: 0.9,
        vein: globalT,
        arms: ['point_fwd', 'glasses'],
        props: ['pen', 'none'],
        rim: PALETTE.YELLOW,
      });
      drawDeskWithStudent(ctx, 795, 1370, 1.18, 'stu-04', {
        yaw: -0.28,
        eyes: 'glare',
        mouth: 'scowl',
        mouthShape: 'D',
        brow: -0.35,
        browTilt: 0.95,
        vein: globalT + 0.5,
        arms: ['glasses', 'point_fwd'],
        props: ['none', 'notebook'],
        rim: '#FFFFFF',
      });
      ctx.restore();
      popCallout(ctx, 'WRONG!', 540, 460, localT - 0.15, 118, PALETTE.RED, -6, 18);
      break;
    }

    case 'leo_samir': {
      ctx.save();
      applyCamera(ctx, lerp(1.0, 1.06, ease(u)), -10, 0);
      drawBgCenterSouth(ctx);
      drawDeskWithStudent(ctx, 315, 1375, 1.16, 'stu-09', {
        yaw: 0.25,
        eyes: 'squint',
        mouth: 'smirk',
        brow: 0.2,
        browTilt: -0.45,
        arms: ['whisper', 'hide_laugh'],
        sweat: (globalT * 0.5) % 1,
      });
      drawDeskWithStudent(ctx, 775, 1375, 1.16, 'stu-10', {
        yaw: -0.25,
        eyes: 'stressed_shut',
        mouth: 'smirk',
        arms: ['hide_laugh', 'desk_rest'],
        sweat: (globalT * 0.7 + 0.3) % 1,
      });
      drawDustMotes(ctx, globalT, 18, 29);
      ctx.restore();
      popCallout(ctx, '*SNRK!*', 550, 520, localT - 0.35, 96, PALETTE.LIME, 7, 16);
      break;
    }

    case 'quiet_window': {
      ctx.save();
      applyCamera(ctx, lerp(1.0, 1.07, ease(u)), lerp(-16, 16, ease(u)), 0);
      drawBgSideWin(ctx);
      drawDeskWithStudent(ctx, 345, 1365, 1.12, 'stu-07', {
        yaw: -0.28,
        eyes: charBlink(globalT, 'stu-07') ? 'closed' : 'half',
        mouth: 'flat',
        arms: ['chin', 'desk_rest'],
        wind: 0.25 + Math.sin(globalT * 1.4) * 0.1,
      });
      drawDeskWithStudent(ctx, 765, 1365, 1.12, 'stu-06', {
        yaw: -0.18,
        eyes: charBlink(globalT, 'stu-06') ? 'closed' : 'dot',
        mouth: 'smile',
        arms: ['write_notes', 'desk_rest'],
        props: ['pen', 'notebook'],
        wind: 0.2,
      });
      drawSunbeams(ctx, 90, 220, 3, 0.22);
      drawDustMotes(ctx, globalT, 32, 31);
      ctx.restore();
      break;
    }

    case 'vikram_zara': {
      ctx.save();
      applyCamera(ctx, lerp(1.0, 1.07, ease(u)));
      drawBgFront(ctx, ['v = d/t', 'MASS ≠ WEIGHT']);
      drawDeskWithStudent(ctx, 305, 1380, 1.18, 'stu-11', {
        yaw: 0.22,
        eyes: 'glare',
        mouth: 'grit',
        browTilt: 0.85,
        vein: globalT,
        arms: ['point_up', 'cross_x'],
      });
      drawDeskWithStudent(ctx, 780, 1380, 1.18, 'stu-12', {
        yaw: -0.22,
        eyes: 'sparkle',
        mouth: 'smirk',
        brow: 0.24,
        browTilt: -0.25,
        arms: ['hide_laugh', 'fist_excited'],
      });
      ctx.restore();
      popCallout(ctx, 'BURN!', 770, 500, localT - 0.3, 98, PALETTE.CYAN, 8, 16);
      break;
    }

    case 'back_row_stamp': {
      ctx.save();
      applyCamera(ctx, 1.04, 0, 0, localT > 0.7 ? Math.sin(globalT * 60) * 14 * (1 - K(localT, 0.7, 0.45)) : 0);
      drawBgCenterSouth(ctx);
      drawDeskWithStudent(ctx, 215, 1330, 0.92, 'stu-21', { eyes: 'shock', mouth: 'flat', sweat: globalT * 0.7, arms: ['desk_rest', 'hide_laugh'] });
      drawDeskWithStudent(ctx, 520, 1355, 0.98, 'stu-22', { eyes: 'wide', mouth: 'flat', sweat: globalT * 0.8 + 0.2, arms: ['desk_rest', 'desk_rest'] });
      drawDeskWithStudent(ctx, 845, 1330, 0.92, 'stu-15', { eyes: 'stressed_shut', mouth: 'frown', dread: 0.45, arms: ['desk_rest', 'desk_rest'] });
      drawDreadLines(ctx, 0, 0, STAGE_W, 560, 0.55, 16);
      ctx.restore();
      if (localT > 0.65) {
        stampHit(ctx, 'DETENTION!', 540, 620, (localT - 0.65) / 0.5, -8, 96, PALETTE.RED);
      }
      break;
    }

    case 'chalk_snap': {
      ctx.save();
      drawSpeedLines(ctx, 540, 740, Math.floor(globalT * 12), 54, 'rgba(20, 18, 28, 0.45)', '#E6D6B8', 320);
      applyCamera(ctx, lerp(1.04, 1.15, easeOutCubic(u)));
      drawBgFront(ctx, ['F = m · a', 'QUIET—']);
      drawWindStreaks(ctx, globalT, -1, 'rgba(255,255,255,0.72)', 18);
      drawAnimeChar(ctx, 540, 1465, 1.55, FACULTY_ANIME.thiory, {
        eyes: 'wide',
        mouth: 'scowl',
        brow: -0.25,
        browTilt: 0.85,
        arms: ['point_up', 'hold_ruler'],
        props: ['chalk', 'ruler'],
        wind: 0.65,
        dread: 0.35,
      });
      ctx.restore();
      popCallout(ctx, 'CRACK!', 760, 480, localT - 0.2, 108, PALETTE.YELLOW, -7, 18);
      break;
    }

    case 'door_slides': {
      ctx.save();
      applyCamera(ctx, lerp(1.0, 1.07, ease(u)), lerp(-18, 12, ease(u)));
      drawBgFrontOpen(ctx, ['F = m · a', '...']);
      drawSunbeams(ctx, 900, -480, 3, 0.26);
      drawDustMotes(ctx, globalT, 28, 17);
      // Students glancing right toward the sliding doorway
      drawDeskWithStudent(ctx, 240, 1370, 1.05, 'stu-01', { yaw: 0.3, eyes: 'wide', mouth: 'smile' });
      drawDeskWithStudent(ctx, 560, 1380, 1.08, 'stu-09', { yaw: 0.35, eyes: 'shock', mouth: 'flat', sweat: 0.2 });
      ctx.restore();
      break;
    }

    case 'joj_entrance': {
      ctx.save();
      applyCamera(ctx, lerp(1.02, 1.1, ease(u)), 0, lerp(18, -14, ease(u)));
      drawBgFrontOpen(ctx, ['F = m · a', '∑τ = 0']);
      drawSunbeams(ctx, 880, -420, 4, 0.28);
      drawFloorShadow(ctx, 640, 1355, 1.35, 145, 22, 0.26);
      drawAnimeChar(ctx, 640, 1355, 1.34, FACULTY_ANIME.joj, {
        yaw: -0.1,
        eyes: charBlink(globalT, 'joj') ? 'closed' : 'half',
        mouth: 'smile',
        brow: 0.1,
        browTilt: -0.1,
        arms: ['fold_calm', 'hold_briefcase'],
        props: ['none', 'briefcase'],
        sparkle: K(localT, 0.8, 0.6),
        light: 1,
        rim: PALETTE.SUN_RIM,
      });
      drawDustMotes(ctx, globalT, 34, 43);
      ctx.restore();
      break;
    }

    case 'instant_respect': {
      ctx.save();
      applyCamera(ctx, lerp(1.0, 1.06, ease(u)));
      drawBgSideWin(ctx);
      drawDeskWithStudent(ctx, 195, 1365, 1.02, 'stu-01', { eyes: 'sparkle', mouth: 'smile', arms: ['fold_calm', 'desk_rest'] });
      drawDeskWithStudent(ctx, 540, 1380, 1.08, 'stu-03', { eyes: 'dot', mouth: 'flat', brow: 0, browTilt: 0.1, arms: ['fold_calm', 'desk_rest'] });
      drawDeskWithStudent(ctx, 885, 1365, 1.02, 'stu-09', { eyes: 'wide', mouth: 'flat', sweat: 0.18, arms: ['desk_rest', 'desk_rest'] });
      drawSunbeams(ctx, 140, 240, 3, 0.2);
      drawDustMotes(ctx, globalT, 24, 15);
      ctx.restore();
      break;
    }

    case 'respect_finale':
    default: {
      ctx.save();
      applyCamera(ctx, lerp(1.06, 1.0, ease(u)));
      drawBgFrontOpen(ctx, ['F = m · a', 'RESPECT']);
      drawSunbeams(ctx, 850, -390, 3, 0.24);
      drawFloorShadow(ctx, 320, 1365, 1.15);
      drawFloorShadow(ctx, 760, 1365, 1.2);
      drawAnimeChar(ctx, 320, 1365, 1.12, FACULTY_ANIME.thiory, {
        yaw: 0.2,
        eyes: 'squint',
        mouth: 'frown',
        brow: -0.15,
        browTilt: 0.45,
        arms: ['hip', 'down'],
        sweat: 0.35,
      });
      drawAnimeChar(ctx, 760, 1365, 1.18, FACULTY_ANIME.joj, {
        yaw: -0.18,
        eyes: 'closed',
        mouth: 'smile',
        arms: ['fold_calm', 'hold_briefcase'],
        props: ['none', 'briefcase'],
        sparkle: 0.9,
        light: 1,
        rim: PALETTE.SUN_RIM,
      });
      drawDustMotes(ctx, globalT, 34, 52);
      ctx.restore();
      stampHit(ctx, 'RESPECT.', 540, 460, Math.min(localT / 0.55, 1), -5, 102, '#1E5B45');
      break;
    }
  }

  // Persistent Marker-style active-word subtitle bar (exact `kit_0e5baef8.py` style)
  drawSubtitle(ctx, shot.words, getSubtitleAtTime(shot, localT), 1595);

  ctx.restore();
}
