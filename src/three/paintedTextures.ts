import * as THREE from 'three';
import { EnvironmentMode } from '../types/classroom';
import { getChalkElementsForEnv } from './blackboardLesson';
import { hash, INK_HEX, makeCanvas } from './ricksAnim';

export interface TexturedPBRPair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function registerColorTexture(
  canvas: HTMLCanvasElement,
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  disposables.push(tex);
  return tex;
}

export function registerDataTexture(
  canvas: HTMLCanvasElement,
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  // Linear data map (bump/roughness) — never SRGB
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  disposables.push(tex);
  return tex;
}

/**
 * Ricks-Clips painterly multi-tone terrazzo mosaic floor with warm stone chips,
 * subtle brass/grout joints, corner wear, and paired grayscale bumpMap.
 */
export function createPaintedTerrazzoFloor(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): TexturedPBRPair {
  const [c, g] = makeCanvas(512, 512);
  const [bc, bg] = makeCanvas(512, 512);

  // Warm cream-travertine mosaic base (never sterile cold grey)
  g.fillStyle = '#DDD4C3';
  g.fillRect(0, 0, 512, 512);
  bg.fillStyle = '#909090';
  bg.fillRect(0, 0, 512, 512);

  // 4-tone painterly mottling across tiles (per Ricks Clips style rule: 3-5 tones)
  const tones = ['#E6DEC8', '#CFC3AE', '#C4B7A0', '#EAE4D4'];
  for (let i = 0; i < 220; i++) {
    const x = hash(i * 3.1 + 11) * 512;
    const y = hash(i * 7.3 + 29) * 512;
    const r = 18 + hash(i * 5.7) * 34;
    g.fillStyle = tones[i % tones.length];
    g.globalAlpha = 0.22;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Multi-colored marble aggregate terrazzo chips + bump specks
  const chips = ['#5E6560', '#8F7B66', '#B99C7E', '#3E4846', '#A66F55', '#EFEAE0', '#587066', '#C8B08E'];
  for (let i = 0; i < 2200; i++) {
    const x = hash(i * 12.98 + 4.1) * 512;
    const y = hash(i * 78.23 + 1.6) * 512;
    const w = 2.2 + (i % 5);
    const h = 2.0 + ((i * 3) % 4);
    const rot = hash(i * 9.3) * Math.PI;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = chips[i % chips.length];
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();

    if (i % 3 === 0) {
      bg.fillStyle = i % 6 === 0 ? '#B2B2B2' : '#787878';
      bg.fillRect(x, y, w, h);
    }
  }

  // Subtle tile-to-tile tonal variance + bevelled grout lines + recessed bump grooves
  const step = 128;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const idx = ty * 4 + tx;
      const tint = (hash(idx * 19 + 5) - 0.5) * 0.1;
      g.fillStyle = tint > 0 ? `rgba(255,248,232,${tint})` : `rgba(60,42,32,${-tint})`;
      g.fillRect(tx * step + 2, ty * step + 2, step - 4, step - 4);
      // Warm specular edge highlight along top/left of each mosaic tile
      g.fillStyle = 'rgba(255,250,238,0.22)';
      g.fillRect(tx * step + 2, ty * step + 2, step - 4, 2);
      g.fillRect(tx * step + 2, ty * step + 2, 2, step - 4);
    }
  }

  g.strokeStyle = 'rgba(72, 58, 48, 0.58)';
  g.lineWidth = 3;
  bg.strokeStyle = '#383838';
  bg.lineWidth = 4;
  for (let pos = 0; pos <= 512; pos += step) {
    g.beginPath();
    g.moveTo(pos, 0);
    g.lineTo(pos, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, pos);
    g.lineTo(512, pos);
    g.stroke();

    bg.beginPath();
    bg.moveTo(pos, 0);
    bg.lineTo(pos, 512);
    bg.stroke();
    bg.beginPath();
    bg.moveTo(0, pos);
    bg.lineTo(512, pos);
    bg.stroke();
  }

  return {
    map: registerColorTexture(c, disposables, anisotropy, 6, 7),
    bumpMap: registerDataTexture(bc, disposables, anisotropy, 6, 7),
  };
}

/**
 * Painterly plastered Bangladeshi school wall: warm limewash upper mint-ivory,
 * rich sage-teal lower dado with wood chair-rail stripe, painted corner/bottom AO,
 * and trowel bumpMap.
 */
export function createPaintedPlasterWall(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
  repeatX = 3,
): TexturedPBRPair {
  const [c, g] = makeCanvas(512, 512);
  const [bc, bg] = makeCanvas(512, 512);

  // Upper warm cream-sage limewash (top 68%)
  const upperGrad = g.createLinearGradient(0, 0, 0, 344);
  upperGrad.addColorStop(0, '#F1ECDC');
  upperGrad.addColorStop(0.55, '#E9E5D2');
  upperGrad.addColorStop(1, '#DFDEC8');
  g.fillStyle = upperGrad;
  g.fillRect(0, 0, 512, 344);

  // Lower washable deep sage-emerald dado paint (bottom 32%)
  const dadoGrad = g.createLinearGradient(0, 344, 0, 512);
  dadoGrad.addColorStop(0, '#5E8573');
  dadoGrad.addColorStop(0.65, '#4F7464');
  dadoGrad.addColorStop(1, '#3E5E50');
  g.fillStyle = dadoGrad;
  g.fillRect(0, 344, 512, 168);

  // Smooth painterly plaster trowel washes (3-5 tones, soft organic ellipses — zero blocky squares!)
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 360; i++) {
    const x = hash(i * 11.3 + 2) * 512;
    const y = hash(i * 17.9 + 7) * 512;
    const rx = 28 + hash(i * 3.7) * 64;
    const ry = 10 + hash(i * 8.1) * 26;
    const rot = (hash(i * 5.9) - 0.5) * 0.45;
    const light = i % 2 === 0;

    g.save();
    g.translate(x, y);
    g.rotate(rot);
    const rg = g.createRadialGradient(0, 0, 2, 0, 0, rx);
    rg.addColorStop(0, light ? 'rgba(255, 251, 238, 0.09)' : 'rgba(54, 34, 46, 0.055)');
    rg.addColorStop(1, 'rgba(255, 251, 238, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    bg.save();
    bg.translate(x, y);
    bg.rotate(rot);
    bg.fillStyle = light ? 'rgba(156,156,156,0.16)' : 'rgba(110,110,110,0.16)';
    bg.beginPath();
    bg.ellipse(0, 0, rx * 0.75, ry * 0.75, 0, 0, Math.PI * 2);
    bg.fill();
    bg.restore();
  }

  // Subtle top ceiling shadow + bottom floor AO gradient (warm plum-tinted AO per Ricks Clips!)
  const topAO = g.createLinearGradient(0, 0, 0, 48);
  topAO.addColorStop(0, 'rgba(43, 27, 36, 0.24)');
  topAO.addColorStop(1, 'rgba(43, 27, 36, 0)');
  g.fillStyle = topAO;
  g.fillRect(0, 0, 512, 48);

  const botAO = g.createLinearGradient(0, 512, 0, 440);
  botAO.addColorStop(0, 'rgba(43, 27, 36, 0.34)');
  botAO.addColorStop(1, 'rgba(43, 27, 36, 0)');
  g.fillStyle = botAO;
  g.fillRect(0, 440, 512, 72);

  // Crisp decorative dado trim moulding band
  g.fillStyle = '#F7F3E5';
  g.fillRect(0, 336, 512, 5);
  g.fillStyle = '#3B5649';
  g.fillRect(0, 341, 512, 9);
  g.fillStyle = 'rgba(43,27,36,0.35)';
  g.fillRect(0, 350, 512, 4);

  bg.fillStyle = '#C8C8C8';
  bg.fillRect(0, 336, 512, 14);

  // Base skirting strip
  g.fillStyle = '#3A4A43';
  g.fillRect(0, 492, 512, 20);
  g.fillStyle = INK_HEX;
  g.fillRect(0, 490, 512, 3);

  return {
    map: registerColorTexture(c, disposables, anisotropy, repeatX, 1),
    bumpMap: registerDataTexture(bc, disposables, anisotropy, repeatX, 1),
  };
}

/**
 * Rich seasoned Bangladeshi teak / mahogany wood with painterly warm grain,
 * plank seams, glossy bevel highlights, edge wear, and wood-grain bumpMap.
 */
export function createPaintedWood(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
  baseHex = '#7C4B2C',
  darkHex = '#4B2816',
  lightHex = '#A86E42',
): TexturedPBRPair {
  const [c, g] = makeCanvas(512, 256);
  const [bc, bg] = makeCanvas(512, 256);

  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 256);
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, 512, 256);

  // Warm painterly brush bands
  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * 256;
    g.fillStyle = i % 2 === 0 ? lightHex : darkHex;
    g.globalAlpha = 0.14 + hash(i * 4.7) * 0.1;
    g.fillRect(0, y, 512, 7);
  }
  g.globalAlpha = 1;

  // Flowing bezier wood fibers + knot accents
  for (let y = 0; y < 256; y += 3) {
    const amp = 4 + hash(y * 1.9) * 8;
    const phase = hash(y * 3.1) * 6;
    g.strokeStyle = y % 6 === 0 ? 'rgba(42, 19, 10, 0.30)' : 'rgba(186, 128, 76, 0.16)';
    g.lineWidth = y % 9 === 0 ? 2.1 : 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(170, y + Math.sin(phase) * amp, 340, y - Math.cos(phase) * amp, 512, y);
    g.stroke();

    bg.strokeStyle = y % 6 === 0 ? '#555555' : '#A6A6A6';
    bg.lineWidth = 1.5;
    bg.beginPath();
    bg.moveTo(0, y);
    bg.bezierCurveTo(170, y + Math.sin(phase) * amp, 340, y - Math.cos(phase) * amp, 512, y);
    bg.stroke();
  }

  // Plank join seam + worn warm highlight edge
  g.fillStyle = 'rgba(34, 16, 10, 0.52)';
  g.fillRect(0, 126, 512, 3);
  g.fillStyle = 'rgba(255, 224, 180, 0.14)';
  g.fillRect(0, 129, 512, 2);
  g.fillRect(0, 3, 512, 3);

  bg.fillStyle = '#303030';
  bg.fillRect(0, 126, 512, 4);

  // Subtle corner/bottom AO
  const ao = g.createLinearGradient(0, 256, 0, 210);
  ao.addColorStop(0, 'rgba(43, 27, 36, 0.24)');
  ao.addColorStop(1, 'rgba(43, 27, 36, 0)');
  g.fillStyle = ao;
  g.fillRect(0, 210, 512, 46);

  return {
    map: registerColorTexture(c, disposables, anisotropy, 1, 1),
    bumpMap: registerDataTexture(bc, disposables, anisotropy, 1, 1),
  };
}

/**
 * Limewashed concrete RCC ceiling with subtle warm plaster brushwork.
 */
export function createPaintedCeiling(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 512);
  g.fillStyle = '#EFECE2';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 360; i++) {
    const x = hash(i * 13.7 + 1) * 512;
    const y = hash(i * 29.3 + 5) * 512;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,252,244,0.18)' : 'rgba(130,118,112,0.075)';
    g.fillRect(x, y, 28 + (i % 34), 12);
  }
  return registerColorTexture(c, disposables, anisotropy, 3, 3);
}

function drawPartialPolyline(
  g: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  fraction: number,
  color: string,
  lineWidth: number,
) {
  if (points.length < 2 || fraction <= 0) return;
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segLens.push(d);
    totalLen += d;
  }
  let remaining = Math.min(1, fraction) * totalLen;

  g.save();
  g.strokeStyle = color;
  g.lineWidth = lineWidth;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < segLens.length; i++) {
    if (remaining <= 0) break;
    if (remaining >= segLens[i]) {
      g.lineTo(points[i + 1][0], points[i + 1][1]);
      remaining -= segLens[i];
    } else {
      const f = segLens[i] > 1e-4 ? remaining / segLens[i] : 1;
      g.lineTo(
        points[i][0] + (points[i + 1][0] - points[i][0]) * f,
        points[i][1] + (points[i + 1][1] - points[i][1]) * f,
      );
      remaining = 0;
    }
  }
  g.stroke();
  g.restore();
}

/**
 * Mode-aware high-detail Bangladeshi Physics Chalkboard with chalk smudges,
 * progressive real-time chalk handwriting & force/energy diagrams synced to the teacher's chalk stick!
 */
export function paintBlackboardCanvas(
  canvas: HTMLCanvasElement,
  env: EnvironmentMode,
  writeProgress = 1,
  activeTip?: { x: number; y: number } | null,
) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;

  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1D382E');
  grad.addColorStop(0.5, '#193129');
  grad.addColorStop(1, '#142620');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Soft chalk-eraser clouds & subtle board wear
  for (let i = 0; i < 55; i++) {
    const x = 50 + hash(i * 19.3 + 4) * (W - 100);
    const y = 60 + hash(i * 37.1 + 9) * (H - 120);
    g.fillStyle = 'rgba(238, 245, 236, 0.036)';
    g.beginPath();
    g.ellipse(x, y, 52 + (i % 44), 20 + (i % 20), (i % 5) * 0.2, 0, Math.PI * 2);
    g.fill();
  }

  // Edge vignette AO inside wood frame
  const edge = g.createLinearGradient(0, 0, 0, 28);
  edge.addColorStop(0, 'rgba(10, 18, 14, 0.45)');
  edge.addColorStop(1, 'rgba(10, 18, 14, 0)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, 28);

  // Permanent chalk header rule
  g.strokeStyle = 'rgba(240, 246, 236, 0.5)';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(32, 72);
  g.lineTo(W - 32, 72);
  g.stroke();

  g.fillStyle = 'rgba(248, 249, 242, 0.96)';
  g.font = 'bold 30px Georgia, serif';
  g.textAlign = 'left';
  g.fillText('পদার্থবিজ্ঞান · PHYSICS — Room 204', 40, 52);

  g.font = '20px sans-serif';
  g.textAlign = 'right';
  g.fillStyle = 'rgba(220, 234, 224, 0.88)';
  g.fillText('Class IX-A · 24 Students · 12 Benches', W - 40, 52);

  g.textAlign = 'left';
  if (env === 'free') {
    g.fillStyle = '#FFE4A3';
    g.font = 'bold 31px Georgia, serif';
    g.fillText('Tiffin Break / Free Period — Room 204', 46, 136);
    g.fillStyle = 'rgba(242, 248, 240, 0.92)';
    g.font = '24px monospace';
    g.fillText('1. F = m · a   (Newton II)', 46, 198);
    g.fillText('2. v² = u² + 2as', 46, 242);
    g.fillText('3. 1/f = 1/u + 1/v  (Optics)', 46, 286);
    g.fillStyle = '#F7CA88';
    g.font = 'italic 22px Georgia, serif';
    g.fillText('Next bell in 10 mins — review Ch. 3!', 46, 360);

    // Playful chalk smiley doodle
    g.strokeStyle = '#F7CA88';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(825, 225, 56, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(808, 212, 5, 0, Math.PI * 2);
    g.arc(842, 212, 5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(825, 232, 24, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
    return;
  }

  // Progressive real-time chalk writing synced with teacher's chalk stick!
  const elements = getChalkElementsForEnv(env);
  const clamped = Math.max(0, Math.min(1, writeProgress));
  const totalWeight = elements.reduce((acc, el) => acc + el.weight, 0);
  let remainingW = clamped * totalWeight;

  for (const el of elements) {
    if (remainingW <= 0) break;
    const frac = Math.max(0, Math.min(1, remainingW / el.weight));
    if (el.kind === 'text') {
      const charCount = Math.max(1, Math.round(el.text.length * frac));
      const slice = el.text.slice(0, charCount);
      g.font = el.font;
      g.fillStyle = el.color;
      g.fillText(slice, el.x, el.y);
      // Slight dusty double-stroke chalk texture
      g.fillStyle = 'rgba(255, 255, 250, 0.18)';
      g.fillText(slice, el.x + 0.8, el.y - 0.6);
    } else {
      drawPartialPolyline(g, el.points, frac, el.color, el.lineWidth);
    }
    remainingW -= el.weight;
  }

  // Soft translucent bar fills on Mr. Joj Sir's energy diagram once bars are drawn
  if (env === 'joj' && clamped > 0.78) {
    g.fillStyle = 'rgba(255, 232, 176, 0.20)';
    g.fillRect(738, 208, 56, 142);
    g.fillStyle = 'rgba(155, 216, 240, 0.24)';
    g.fillRect(838, 250, 56, 100);
  }

  // Subtle fresh chalk-dust puff right where the chalk stick touches the board!
  if (activeTip) {
    const puff = g.createRadialGradient(activeTip.x, activeTip.y, 1, activeTip.x, activeTip.y, 18);
    puff.addColorStop(0, 'rgba(255, 255, 248, 0.65)');
    puff.addColorStop(0.4, 'rgba(245, 248, 240, 0.22)');
    puff.addColorStop(1, 'rgba(245, 248, 240, 0)');
    g.fillStyle = puff;
    g.beginPath();
    g.arc(activeTip.x, activeTip.y, 18, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Framed Notice Board with pinned paper sheets & red pushpins.
 */
export function createNoticeBoardTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 384);

  g.fillStyle = '#245240';
  g.fillRect(0, 0, 512, 384);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    g.fillRect(hash(i * 5) * 512, hash(i * 9) * 384, 24, 14);
  }

  g.fillStyle = '#F8F2E2';
  g.fillRect(120, 16, 272, 36);
  g.strokeStyle = INK_HEX;
  g.lineWidth = 2.5;
  g.strokeRect(120, 16, 272, 36);
  g.fillStyle = '#1D332B';
  g.font = 'bold 19px sans-serif';
  g.textAlign = 'center';
  g.fillText('NOTICE BOARD · নোটিশ', 256, 40);

  const sheets = [
    { x: 24, y: 72, w: 144, h: 174, col: '#FBF9F2', title: 'CLASS ROUTINE', lines: ['1. Bangla', '2. English', '3. Physics', '4. Math', '5. Chemistry'] },
    { x: 184, y: 72, w: 144, h: 152, col: '#FFF5DC', title: 'EXAM NOTICE', lines: ['Half-Yearly', 'Physics Practical', 'Room 204 Lab', 'Bring Ruler'] },
    { x: 344, y: 72, w: 144, h: 170, col: '#EFF7F2', title: 'ATTENDANCE', lines: ['Total: 24', 'Benches: 12', 'Monitor: Elena', 'Class IX-A'] },
    { x: 56, y: 262, w: 190, h: 96, col: '#FCECE8', title: 'CLASS RULES', lines: ['Keep uniform neat', 'No napping in class!'] },
    { x: 274, y: 256, w: 192, h: 100, col: '#FBF9F2', title: 'SCIENCE FAIR', lines: ['Optics Model Demo', 'Thursday 2:30 PM'] },
  ];

  for (const s of sheets) {
    g.fillStyle = 'rgba(28, 18, 22, 0.24)';
    g.fillRect(s.x + 5, s.y + 5, s.w, s.h);
    g.fillStyle = s.col;
    g.fillRect(s.x, s.y, s.w, s.h);
    g.strokeStyle = 'rgba(43,27,36,0.35)';
    g.lineWidth = 1.5;
    g.strokeRect(s.x, s.y, s.w, s.h);
    g.fillStyle = '#C9382E';
    g.beginPath();
    g.arc(s.x + s.w / 2, s.y + 9, 4.8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1E2A24';
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'left';
    g.fillText(s.title, s.x + 10, s.y + 30);
    g.font = '12px sans-serif';
    g.fillStyle = '#435048';
    s.lines.forEach((ln, idx) => g.fillText(ln, s.x + 10, s.y + 52 + idx * 20));
  }

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Educational Physics Optics & Prism Wall Chart for the right classroom wall.
 */
export function createPhysicsPosterTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 384);
  g.fillStyle = '#FBF6E8';
  g.fillRect(0, 0, 512, 384);
  g.strokeStyle = '#2A4D3E';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 496, 368);

  g.fillStyle = '#1E3A2F';
  g.fillRect(22, 22, 468, 46);
  g.fillStyle = '#FAF6EB';
  g.font = 'bold 22px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('OPTICS & LIGHT DISPERSION', 256, 52);

  // Prism triangle
  g.fillStyle = '#D9EEF6';
  g.strokeStyle = INK_HEX;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(235, 110);
  g.lineTo(155, 280);
  g.lineTo(315, 280);
  g.closePath();
  g.fill();
  g.stroke();

  // Incoming white ray
  g.strokeStyle = '#D99B2A';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(38, 225);
  g.lineTo(192, 198);
  g.stroke();

  // Dispersed rainbow spectrum
  const rainbow = ['#D93829', '#EA7C24', '#EAB924', '#2E8B57', '#2D6BA8', '#5E4291'];
  rainbow.forEach((col, i) => {
    g.strokeStyle = col;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(272, 196 + i * 4);
    g.lineTo(472, 155 + i * 24);
    g.stroke();
  });

  // Formula strip along bottom
  g.fillStyle = '#2A332E';
  g.font = 'bold 18px monospace';
  g.fillText('n₁ sin(θ₁) = n₂ sin(θ₂)   ·   c = λ · f', 256, 336);

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Educational Solar System & Earth Chart for the back/right wall.
 */
export function createSolarPosterTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 384);
  const bg = g.createLinearGradient(0, 0, 512, 384);
  bg.addColorStop(0, '#1D2942');
  bg.addColorStop(1, '#2D2246');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 384);

  g.strokeStyle = '#E0B96A';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 368);

  // Stars
  for (let i = 0; i < 65; i++) {
    g.fillStyle = 'rgba(255,244,214,0.75)';
    g.beginPath();
    g.arc(24 + hash(i * 7) * 464, 58 + hash(i * 13) * 290, 1.2 + (i % 2), 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = '#FCEBC0';
  g.font = 'bold 22px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('THE SOLAR SYSTEM · সৌরজগৎ', 256, 46);

  // Sun
  const sunG = g.createRadialGradient(78, 200, 10, 78, 200, 58);
  sunG.addColorStop(0, '#FFF5B8');
  sunG.addColorStop(0.6, '#F5A631');
  sunG.addColorStop(1, 'rgba(245,120,30,0)');
  g.fillStyle = sunG;
  g.beginPath();
  g.arc(78, 200, 58, 0, Math.PI * 2);
  g.fill();

  const planets: Array<[number, number, number, string, boolean?]> = [
    [152, 200, 9, '#B89B82'],
    [192, 200, 13, '#E0A86E'],
    [240, 200, 15, '#3E84C4'],
    [284, 200, 11, '#C9563B'],
    [344, 200, 28, '#D29A6A'],
    [416, 200, 22, '#DFC484', true],
    [468, 200, 14, '#79B6D9'],
  ];

  for (const [px, py, r, col, ring] of planets) {
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(78, 200, px - 78, -0.5, 0.5);
    g.stroke();

    if (ring) {
      g.strokeStyle = '#E9D59D';
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(px, py, r * 1.8, r * 0.45, -0.3, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = col;
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK_HEX;
    g.lineWidth = 2;
    g.stroke();
  }

  g.fillStyle = '#D8DFEC';
  g.font = '15px sans-serif';
  g.fillText('Mercury · Venus · Earth · Mars · Jupiter · Saturn · Uranus', 256, 344);
  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Classic classroom wall clock face.
 */
export function createWallClockTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#FAF6EB';
  g.beginPath();
  g.arc(128, 128, 122, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK_HEX;
  g.lineWidth = 10;
  g.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    g.strokeStyle = INK_HEX;
    g.lineWidth = i % 3 === 0 ? 5.5 : 2.5;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90);
    g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108);
    g.stroke();
  }
  // 10:15 AM
  g.strokeStyle = INK_HEX;
  g.lineWidth = 7.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(128, 128);
  g.lineTo(84, 98);
  g.stroke();
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(128, 128);
  g.lineTo(202, 128);
  g.stroke();
  g.fillStyle = '#B8342A';
  g.beginPath();
  g.arc(128, 128, 7.5, 0, Math.PI * 2);
  g.fill();

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * School Motto & Bangladesh Crest Plaque above chalkboard.
 */
export function createCrestPlaqueTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 192);
  g.fillStyle = '#FAF4E3';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = '#1B5940';
  g.lineWidth = 8;
  g.strokeRect(10, 10, 492, 172);
  g.strokeStyle = '#C99D4A';
  g.lineWidth = 3;
  g.strokeRect(20, 20, 472, 152);

  // Green & crimson Bangladesh crest motif
  g.fillStyle = '#006A4E';
  g.fillRect(38, 48, 114, 74);
  g.fillStyle = '#D92B3A';
  g.beginPath();
  g.arc(90, 85, 24, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK_HEX;
  g.lineWidth = 2.5;
  g.strokeRect(38, 48, 114, 74);

  g.fillStyle = '#1C2E26';
  g.font = 'bold 28px Georgia, serif';
  g.textAlign = 'left';
  g.fillText('OAKRIDGE HALL', 176, 84);
  g.fillStyle = '#4B6056';
  g.font = '19px Georgia, serif';
  g.fillText('Knowledge · Discipline · Humanity', 176, 120);

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Open exercise notebook (khata) with ruled lines and neat handwritten physics notes.
 */
export function createNotebookPageTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 192);
  g.fillStyle = '#FCF9F0';
  g.fillRect(0, 0, 256, 192);

  // Center fold spine
  g.fillStyle = 'rgba(43,27,36,0.18)';
  g.fillRect(126, 0, 4, 192);

  // Ruled blue lines + pink margin
  g.strokeStyle = 'rgba(92, 142, 188, 0.35)';
  g.lineWidth = 1;
  for (let y = 24; y < 180; y += 14) {
    g.beginPath();
    g.moveTo(8, y);
    g.lineTo(120, y);
    g.moveTo(136, y);
    g.lineTo(248, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(205, 86, 86, 0.45)';
  g.beginPath();
  g.moveTo(26, 0);
  g.lineTo(26, 192);
  g.moveTo(154, 0);
  g.lineTo(154, 192);
  g.stroke();

  // Neat ink scribbles & small diagram
  g.strokeStyle = '#2B3552';
  g.lineWidth = 1.6;
  for (let i = 0; i < 8; i++) {
    const y = 34 + i * 14;
    g.beginPath();
    g.moveTo(32, y);
    g.lineTo(75 + (i % 3) * 14, y);
    g.stroke();
  }
  g.strokeRect(166, 36, 54, 42);

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Soft warm radial lamp halo sprite texture (from WinkLore/ricksclips-style-shorts world.ts).
 */
export function createGlowHaloTexture(
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255, 232, 182, 0.92)');
  rg.addColorStop(0.32, 'rgba(255, 198, 122, 0.32)');
  rg.addColorStop(1, 'rgba(255, 160, 80, 0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  return registerColorTexture(c, disposables, 1);
}

/**
 * Soft radial floor contact shadow disc texture (grounds furniture & standing characters cleanly).
 */
export function createContactShadowTexture(
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  const rg = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  rg.addColorStop(0, 'rgba(43, 27, 42, 0.44)');
  rg.addColorStop(0.6, 'rgba(43, 27, 42, 0.16)');
  rg.addColorStop(1, 'rgba(43, 27, 42, 0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  disposables.push(tex);
  return tex;
}

/**
 * Feathered volumetric sunbeam alpha gradient so window light shafts fade cleanly on all 4 edges (zero hard plane seams).
 */
export function createSunbeamTexture(
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.clearRect(0, 0, 256, 256);

  // Horizontal fade (bright at window left, fading softly across classroom)
  const hGrad = g.createLinearGradient(0, 0, 256, 0);
  hGrad.addColorStop(0.0, 'rgba(255, 240, 200, 0.0)');
  hGrad.addColorStop(0.14, 'rgba(255, 240, 200, 0.72)');
  hGrad.addColorStop(0.55, 'rgba(255, 234, 184, 0.34)');
  hGrad.addColorStop(1.0, 'rgba(255, 230, 175, 0.0)');
  g.fillStyle = hGrad;
  g.fillRect(0, 0, 256, 256);

  // Vertical soft feather mask so top & bottom edges never show crisp lines
  g.globalCompositeOperation = 'destination-in';
  const vGrad = g.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  vGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.95)');
  vGrad.addColorStop(0.78, 'rgba(255, 255, 255, 0.95)');
  vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  g.fillStyle = vGrad;
  g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'source-over';

  return registerColorTexture(c, disposables, 1);
}

/**
 * Soft warm sunlit window patch cast onto the terrazzo floor beneath the 3 left windows.
 */
export function createFloorSunPatchTexture(
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.clearRect(0, 0, 256, 256);

  const rg = g.createRadialGradient(110, 128, 12, 128, 128, 122);
  rg.addColorStop(0.0, 'rgba(255, 242, 204, 0.62)');
  rg.addColorStop(0.55, 'rgba(255, 232, 182, 0.28)');
  rg.addColorStop(1.0, 'rgba(255, 224, 165, 0.0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 256, 256);

  // Subtle soft iron-grill shadow bars across the sunlit floor patch
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (const bx of [84, 148]) {
    g.fillRect(bx, 20, 8, 216);
  }
  for (const by of [92, 164]) {
    g.fillRect(20, by, 216, 7);
  }
  g.globalCompositeOperation = 'source-over';

  return registerColorTexture(c, disposables, 2);
}

/**
 * Hand-painted vintage classroom world globe texture (oceans, continents, lat/lon grid, equator).
 */
export function createGlobeTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 256);

  // Warm vintage cerulean ocean gradient
  const ocean = g.createLinearGradient(0, 0, 0, 256);
  ocean.addColorStop(0, '#4E8FB2');
  ocean.addColorStop(0.5, '#3A79A0');
  ocean.addColorStop(1, '#4C89AB');
  g.fillStyle = ocean;
  g.fillRect(0, 0, 512, 256);

  // Stylized warm parchment-sage continents
  const drawContinent = (pts: Array<[number, number]>, fill: string) => {
    g.fillStyle = fill;
    g.strokeStyle = 'rgba(46, 52, 42, 0.55)';
    g.lineWidth = 2;
    g.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.closePath();
    g.fill();
    g.stroke();
  };

  // Americas
  drawContinent(
    [[64, 48], [126, 42], [142, 86], [118, 118], [102, 134], [84, 112], [68, 86]],
    '#C4B882',
  );
  drawContinent(
    [[116, 136], [148, 146], [156, 182], [134, 224], [116, 212], [110, 168]],
    '#B5B47A',
  );
  // Europe & Africa
  drawContinent(
    [[226, 46], [282, 42], [292, 82], [254, 96], [224, 86]],
    '#CEBD88',
  );
  drawContinent(
    [[224, 102], [288, 104], [306, 148], [278, 206], [250, 204], [234, 152]],
    '#D4B97E',
  );
  // Asia & South Asia
  drawContinent(
    [[292, 44], [428, 48], [446, 102], [402, 138], [358, 146], [336, 118], [296, 102]],
    '#BAC082',
  );
  // Australia
  drawContinent(
    [[396, 168], [452, 170], [456, 206], [408, 212]],
    '#D4A974',
  );

  // Crisp latitude & longitude gridlines
  g.strokeStyle = 'rgba(248, 240, 218, 0.24)';
  g.lineWidth = 1;
  for (let x = 0; x < 512; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 256);
    g.stroke();
  }
  for (let y = 32; y < 256; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }

  // Golden equator line
  g.strokeStyle = 'rgba(232, 190, 96, 0.72)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(0, 128);
  g.lineTo(512, 128);
  g.stroke();

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Educational Periodic Table of Elements chart for the right classroom wall.
 */
export function createPeriodicPosterTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 384);
  g.fillStyle = '#FAF5E7';
  g.fillRect(0, 0, 512, 384);
  g.strokeStyle = '#28455A';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 496, 368);

  g.fillStyle = '#1E3548';
  g.fillRect(22, 22, 468, 44);
  g.fillStyle = '#FAF6EB';
  g.font = 'bold 21px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('PERIODIC TABLE · পর্যায় সারণি', 256, 51);

  const cellW = 24;
  const cellH = 26;
  const startX = 40;
  const startY = 86;
  const familyCols = [
    '#D97B6C',
    '#E0A458',
    '#D9C76F',
    '#80B58E',
    '#6BA3BE',
    '#9A86BA',
  ];

  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 18; col++) {
      // Standard periodic table silhouette gaps
      if (row === 0 && col > 0 && col < 17) continue;
      if ((row === 1 || row === 2) && col > 1 && col < 12) continue;
      const x = startX + col * cellW;
      const y = startY + row * cellH;
      const fam =
        col === 0
          ? 0
          : col === 1
            ? 1
            : col < 12
              ? 2
              : col < 16
                ? 3
                : col === 16
                  ? 4
                  : 5;
      g.fillStyle = familyCols[fam];
      g.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);
      g.strokeStyle = 'rgba(43, 27, 36, 0.45)';
      g.lineWidth = 1;
      g.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    }
  }

  // Lanthanide & Actinide rows along bottom
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 14; col++) {
      const x = startX + (col + 2) * cellW;
      const y = startY + 7 * cellH + 18 + row * cellH;
      g.fillStyle = row === 0 ? '#C996A8' : '#B5899A';
      g.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);
      g.strokeStyle = 'rgba(43, 27, 36, 0.4)';
      g.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    }
  }

  g.fillStyle = '#2A3540';
  g.font = 'bold 14px monospace';
  g.fillText('H · He · Li · C · N · O · Na · Fe · Cu · Au · U', 256, 356);

  return registerColorTexture(c, disposables, anisotropy);
}

/**
 * Warm sunlit terracotta-and-cream Bangladeshi school courtyard wing facade seen beyond the veranda trees.
 */
export function createCourtyardWallTexture(
  disposables: Array<{ dispose: () => void }>,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 256);

  // Warm sun-baked ochre plaster facade
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#E8CCA2');
  grad.addColorStop(0.7, '#DFBD8E');
  grad.addColorStop(1, '#C7A274');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Terracotta cornice & horizontal floor stringcourse
  g.fillStyle = '#B86244';
  g.fillRect(0, 0, 512, 26);
  g.fillStyle = '#F3E7CE';
  g.fillRect(0, 26, 512, 10);
  g.fillRect(0, 146, 512, 8);

  // 4 Shaded arched colonnade veranda openings
  for (let i = 0; i < 4; i++) {
    const cx = 64 + i * 128;
    // Upper arched recess
    g.fillStyle = '#6B5546';
    g.beginPath();
    g.arc(cx, 88, 34, Math.PI, 0);
    g.lineTo(cx + 34, 144);
    g.lineTo(cx - 34, 144);
    g.closePath();
    g.fill();

    // Cream arch surround
    g.strokeStyle = '#F3E7CE';
    g.lineWidth = 4;
    g.stroke();

    // Lower corridor window recess
    g.fillStyle = '#58483D';
    g.fillRect(cx - 34, 168, 68, 70);
    g.strokeStyle = '#336652';
    g.lineWidth = 4;
    g.strokeRect(cx - 34, 168, 68, 70);
  }

  return registerColorTexture(c, disposables, anisotropy, 2, 1);
}

