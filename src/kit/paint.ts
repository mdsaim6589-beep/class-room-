// Cartoon Shorts Kit · Paint Shaders, Cylinder Clothes Textures & Face Canvas Renderer
// Colours from character_sheet.md §8; written directly in sRGB (no ACES greying).
import * as THREE from "three";
import type { Face } from "./skeleton";

export const INK = "#321D26"; // character_sheet.md §3
export const HAND_INK = "#2E1415"; // character_sheet.md §5
const FACE_INK = "#2B1820";

export interface PaintOpts {
  color?: string;
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  transparent?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  shade?: [number, number, number];
  bright?: number;
  rim?: number;
  sheen?: number;
  sheenBack?: number;
  paint?: number;
  hairGrad?: number;
  light?: [number, number, number];
  side?: THREE.Side;
}

export function paintMat(o: PaintOpts): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: o.color ?? "#ffffff",
    map: o.map ?? null,
    roughness: o.roughness ?? 0.92,
    metalness: o.metalness ?? 0.0,
    envMapIntensity: o.envMapIntensity ?? 0.12,
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    fog: true,
    toneMapped: true,
    ...(o.emissive
      ? {
          emissive: new THREE.Color(o.emissive),
          emissiveIntensity: o.emissiveIntensity ?? 1,
        }
      : {}),
  });
}

export function faceMat(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.05,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
    toneMapped: true,
  });
}

export function faceShaderMat(map: THREE.Texture, _light?: [number, number, number]): THREE.MeshStandardMaterial {
  return faceMat(map);
}

export const inkMat = (color = INK, side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    color,
    side,
    fog: true,
    toneMapped: true,
  });

const canvas2d = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

const canvasTex = (c: HTMLCanvasElement, srgb = false) => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Clothes in layers over the torso cylinder (u = around 0 = front, s = height in D from hem). */
export type Layer =
  | { t: "plain"; color: string }
  | { t: "stripes"; a: string; b: string }
  | { t: "band"; s0: number; s1: number; color: string }
  | { t: "open"; s0: number; s1: number; a0: number; a1: number; inner: string; lapel?: string }
  | { t: "panel"; s0: number; s1: number; a: number; color: string }
  | { t: "tail"; ang: number; s0: number; s1: number; width: number; color: string }
  | { t: "buttons"; ang: number; s0: number; s1: number; n: number; r: number; color: string }
  | { t: "tie"; s0: number; s1: number; width: number; color: string }
  | { t: "collar"; s0: number; s1: number; a: number; color: string }
  | { t: "pocket"; ang: number; s0: number; s1: number; w: number; color: string }
  | { t: "trim"; s: number; h: number; color: string }
  | { t: "belt"; s: number; h: number; color: string; buckle?: string }
  | { t: "bow"; s: number; color: string; size?: number }
  | { t: "badge"; ang: number; s: number; r: number; color: string }
  | { t: "kimonoCollar"; s0: number; s1: number; outer: string; inner: string }
  | { t: "tacticalVest"; color: string; strap: string; pouch: string }
  | { t: "maidApron"; color: string; ribbon: string };

export function clothesTex(layers: Layer[], len: number): THREE.Texture {
  const W = 1024;
  const H = 640;
  const c = canvas2d(W, H);
  const x = c.getContext("2d")!;
  const X = (a: number) => W * (a / (2 * Math.PI) + 0.5);
  const Y = (s: number) => H * (1 - s / len);
  const T = (0.024 * H) / len;
  const PX = W / (2 * Math.PI * 0.35);

  x.lineJoin = "round";
  x.lineCap = "round";
  x.strokeStyle = INK;
  x.lineWidth = T;

  for (const k of layers) {
    if (k.t === "plain") {
      x.fillStyle = k.color;
      x.fillRect(0, 0, W, H);
    } else if (k.t === "stripes") {
      x.fillStyle = k.b;
      x.fillRect(0, 0, W, H);
      x.fillStyle = k.a;
      for (let s = -0.045; s < len; s += 0.215) {
        x.fillRect(0, Y(s + 0.116), W, Y(s) - Y(s + 0.116));
      }
    } else if (k.t === "band") {
      x.fillStyle = k.color;
      x.fillRect(0, Y(k.s1), W, Y(k.s0) - Y(k.s1));
      for (const s of [k.s0, k.s1]) {
        if (s > 0.02 && s < len - 0.02) {
          x.beginPath();
          x.moveTo(-9, Y(s));
          x.lineTo(W + 9, Y(s));
          x.stroke();
        }
      }
    } else if (k.t === "open") {
      const am = (k.a0 + k.a1) / 2 + 0.04;
      const sm = (k.s0 + k.s1) / 2;
      x.fillStyle = k.inner;
      x.beginPath();
      x.moveTo(X(-k.a0), Y(k.s0));
      x.quadraticCurveTo(X(-am), Y(sm), X(-k.a1), Y(k.s1));
      x.lineTo(X(k.a1), Y(k.s1));
      x.quadraticCurveTo(X(am), Y(sm), X(k.a0), Y(k.s0));
      x.closePath();
      x.fill();
      x.stroke();
      if (k.lapel) {
        // Notched coat / blazer lapels flanking the open front with soft underside fold shadow
        for (const sg of [-1, 1]) {
          // Soft drop shadow cast under the folded lapel
          x.save();
          x.fillStyle = "rgba(42, 24, 38, 0.095)";
          x.beginPath();
          x.moveTo(X(sg * k.a1), Y(k.s1) + 4);
          x.lineTo(X(sg * (k.a1 + 0.255)), Y(k.s1 - 0.175) + 6);
          x.lineTo(X(sg * (k.a1 + 0.135)), Y(k.s1 - 0.295) + 5);
          x.lineTo(X(sg * (k.a1 + 0.225)), Y(k.s1 - 0.355) + 6);
          x.lineTo(X(sg * (k.a0 + 0.035)), Y(sm - 0.075) + 5);
          x.quadraticCurveTo(X(sg * (am + 0.015)), Y(sm) + 4, X(sg * k.a1), Y(k.s1) + 4);
          x.closePath();
          x.fill();
          x.restore();

          x.fillStyle = k.lapel;
          x.beginPath();
          x.moveTo(X(sg * k.a1), Y(k.s1));
          x.lineTo(X(sg * (k.a1 + 0.24)), Y(k.s1 - 0.16));
          x.lineTo(X(sg * (k.a1 + 0.12)), Y(k.s1 - 0.28));
          x.lineTo(X(sg * (k.a1 + 0.21)), Y(k.s1 - 0.34));
          x.lineTo(X(sg * (k.a0 + 0.02)), Y(sm - 0.06));
          x.quadraticCurveTo(X(sg * am), Y(sm), X(sg * k.a1), Y(k.s1));
          x.closePath();
          x.fill();
          x.lineWidth = T * 0.72;
          x.stroke();
          x.lineWidth = T;
        }
      }
    } else if (k.t === "panel") {
      x.fillStyle = k.color;
      x.beginPath();
      x.moveTo(X(-k.a), Y(k.s1));
      x.lineTo(X(k.a), Y(k.s1));
      x.quadraticCurveTo(X(k.a * 1.08), Y((k.s0 + k.s1) / 2), X(k.a * 0.9), Y(k.s0) + 20);
      x.lineTo(X(-k.a * 0.9), Y(k.s0) + 20);
      x.quadraticCurveTo(X(-k.a * 1.08), Y((k.s0 + k.s1) / 2), X(-k.a), Y(k.s1));
      x.closePath();
      x.fill();
      x.stroke();
    } else if (k.t === "tail") {
      const x0 = X(k.ang);
      const w = k.width * PX;
      const y1 = Y(k.s1);
      const y0 = Y(k.s0);
      x.fillStyle = k.color;
      x.beginPath();
      x.moveTo(x0 - w * 0.5, y1 - 4);
      x.lineTo(x0 + w * 0.5, y1 - 4);
      x.quadraticCurveTo(x0 + w * 0.95, (y0 + y1) / 2, x0 + w * 0.7, y0);
      x.quadraticCurveTo(x0 + w * 0.1, y0 - w * 0.35, x0 - w * 0.45, y0 - w * 0.1);
      x.quadraticCurveTo(x0 - w * 0.75, (y0 + y1) / 2, x0 - w * 0.5, y1 - 4);
      x.closePath();
      x.fill();
      x.stroke();
    } else if (k.t === "buttons") {
      x.fillStyle = k.color;
      x.lineWidth = T * 0.6;
      for (let i = 0; i < k.n; i++) {
        const s = k.n > 1 ? k.s0 + ((k.s1 - k.s0) * i) / (k.n - 1) : k.s0;
        x.beginPath();
        x.ellipse(X(k.ang), Y(s), k.r * PX, (k.r * H) / len, 0, 0, Math.PI * 2);
        x.fill();
        x.stroke();
      }
      x.lineWidth = T;
    } else if (k.t === "tie") {
      // Loosely knotted necktie (e.g., Kurisu's red tie)
      const cx = X(0);
      const yTop = Y(k.s1);
      const yKnot = Y(k.s1 - 0.12);
      const yBot = Y(k.s0);
      const w = k.width * PX;
      x.fillStyle = k.color;
      x.lineWidth = T * 0.75;
      // Tie blade
      x.beginPath();
      x.moveTo(cx - w * 0.36, yKnot);
      x.lineTo(cx + w * 0.36, yKnot);
      x.lineTo(cx + w * 0.62, yBot - 18);
      x.lineTo(cx, yBot);
      x.lineTo(cx - w * 0.62, yBot - 18);
      x.closePath();
      x.fill();
      x.stroke();
      // Tie knot
      x.beginPath();
      x.moveTo(cx - w * 0.52, yTop);
      x.lineTo(cx + w * 0.52, yTop);
      x.lineTo(cx + w * 0.34, yKnot + 4);
      x.lineTo(cx - w * 0.34, yKnot + 4);
      x.closePath();
      x.fill();
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "collar") {
      // Dress-shirt / tunic collar flaps at the top of the torso with subtle underside shadow
      x.lineWidth = T * 0.75;
      for (const sg of [-1, 1]) {
        x.save();
        x.fillStyle = "rgba(42, 24, 38, 0.09)";
        x.beginPath();
        x.moveTo(X(0), Y(k.s0) + 6);
        x.lineTo(X(sg * (k.a * 1.03)), Y(k.s0 - 0.048) + 7);
        x.lineTo(X(sg * (k.a * 1.18)), Y(k.s1) + 4);
        x.lineTo(X(0), Y(k.s1) + 4);
        x.closePath();
        x.fill();
        x.restore();

        x.fillStyle = k.color;
        x.beginPath();
        x.moveTo(X(0), Y(k.s0));
        x.lineTo(X(sg * k.a), Y(k.s0 - 0.04));
        x.lineTo(X(sg * (k.a * 1.15)), Y(k.s1));
        x.lineTo(X(0), Y(k.s1));
        x.closePath();
        x.fill();
        x.stroke();
      }
      x.lineWidth = T;
    } else if (k.t === "pocket") {
      const cx = X(k.ang);
      const pw = k.w * PX;
      x.fillStyle = k.color;
      x.lineWidth = T * 0.65;
      x.beginPath();
      x.rect(cx - pw / 2, Y(k.s1), pw, Y(k.s0) - Y(k.s1));
      x.fill();
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "trim") {
      x.fillStyle = k.color;
      const y1 = Y(k.s + k.h);
      const y0 = Y(k.s);
      x.fillRect(0, y1, W, y0 - y1);
      x.lineWidth = T * 0.7;
      x.beginPath();
      x.moveTo(-9, y1);
      x.lineTo(W + 9, y1);
      x.moveTo(-9, y0);
      x.lineTo(W + 9, y0);
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "belt") {
      // Waist belt + metallic buckle (Kurisu's dark shorts belt)
      const y1 = Y(k.s + k.h);
      const y0 = Y(k.s);
      x.fillStyle = k.color;
      x.fillRect(0, y1, W, y0 - y1);
      x.lineWidth = T * 0.65;
      x.beginPath();
      x.moveTo(-9, y1);
      x.lineTo(W + 9, y1);
      x.moveTo(-9, y0);
      x.lineTo(W + 9, y0);
      x.stroke();
      if (k.buckle) {
        const bw = 0.095 * PX;
        const bh = (y0 - y1) * 1.24;
        const bx = X(0);
        const by = (y0 + y1) / 2;
        x.fillStyle = k.buckle;
        x.beginPath();
        x.roundRect(bx - bw / 2, by - bh / 2, bw, bh, 5);
        x.fill();
        x.stroke();
      }
      x.lineWidth = T;
    } else if (k.t === "bow") {
      // Cute chest ribbon bow (Mayuri's navy tunic ribbon)
      const cx = X(0);
      const cy = Y(k.s);
      const sz = (k.size ?? 0.14) * PX;
      x.fillStyle = k.color;
      x.lineWidth = T * 0.68;
      // Ribbon tails
      for (const sg of [-1, 1]) {
        x.beginPath();
        x.moveTo(cx, cy + 4);
        x.lineTo(cx + sg * sz * 0.58, cy + sz * 0.9);
        x.lineTo(cx + sg * sz * 0.2, cy + sz * 0.96);
        x.closePath();
        x.fill();
        x.stroke();
      }
      // Bow loops
      for (const sg of [-1, 1]) {
        x.beginPath();
        x.moveTo(cx, cy);
        x.quadraticCurveTo(cx + sg * sz * 0.95, cy - sz * 0.48, cx + sg * sz * 0.85, cy + sz * 0.12);
        x.quadraticCurveTo(cx + sg * sz * 0.72, cy + sz * 0.44, cx, cy + 4);
        x.closePath();
        x.fill();
        x.stroke();
      }
      x.beginPath();
      x.arc(cx, cy + 1, sz * 0.17, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "badge") {
      // Small Future Gadget Lab lapel pin (Okabe)
      x.fillStyle = k.color;
      x.lineWidth = T * 0.55;
      x.beginPath();
      x.ellipse(X(k.ang), Y(k.s), k.r * PX, (k.r * H) / len, 0, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "kimonoCollar") {
      // Traditional Japanese miko/shrine kosode V-overlap collar (Luka Urushibara)
      x.lineWidth = T * 0.78;
      // Inner red under-collar band
      x.fillStyle = k.inner;
      x.beginPath();
      x.moveTo(X(-0.56), Y(k.s1));
      x.lineTo(X(0.06), Y(k.s0));
      x.lineTo(X(0.56), Y(k.s1));
      x.lineTo(X(0.36), Y(k.s1));
      x.lineTo(X(0), Y(k.s0 + 0.14));
      x.lineTo(X(-0.36), Y(k.s1));
      x.closePath();
      x.fill();
      x.stroke();
      // Left-over-right crisp white kosode lapel fold
      x.fillStyle = k.outer;
      x.beginPath();
      x.moveTo(X(-0.62), Y(k.s1));
      x.lineTo(X(0.14), Y(k.s0 - 0.04));
      x.lineTo(X(0.04), Y(k.s0 - 0.12));
      x.lineTo(X(-0.76), Y(k.s1 - 0.08));
      x.closePath();
      x.fill();
      x.stroke();
      x.lineWidth = T;
    } else if (k.t === "tacticalVest") {
      // Contrasted charcoal SERN Rounder armored plate carrier, shoulder straps & ammo pouches
      const yTop = Y(1.06);
      const yBot = Y(0.34);
      x.fillStyle = k.color;
      x.fillRect(0, yTop, W, yBot - yTop);
      // Shoulder harness webbing straps (contrasted charcoal)
      x.lineWidth = T * 0.72;
      x.fillStyle = k.strap;
      for (const sg of [-1, 1]) {
        x.fillRect(X(sg * 0.52) - 18, Y(1.22), 36, Y(0.38) - Y(1.22));
        x.strokeRect(X(sg * 0.52) - 18, Y(1.22), 36, Y(0.38) - Y(1.22));
      }
      // Front chest tactical armor plate with subtle top bevel highlight for dark-room readability
      x.fillStyle = k.color;
      x.beginPath();
      x.roundRect(X(-0.68), Y(0.98), X(0.68) - X(-0.68), Y(0.56) - Y(0.98), 10);
      x.fill();
      x.stroke();
      x.strokeStyle = "rgba(176, 192, 222, 0.28)";
      x.lineWidth = T * 0.34;
      x.beginPath();
      x.moveTo(X(-0.62), Y(0.96));
      x.lineTo(X(0.62), Y(0.96));
      x.stroke();
      // Horizontal MOLLE webbing lines (dark recess + faint charcoal stitch highlight)
      for (const s of [0.88, 0.78, 0.68]) {
        x.strokeStyle = "rgba(14, 16, 24, 0.84)";
        x.lineWidth = T * 0.44;
        x.beginPath();
        x.moveTo(X(-0.6), Y(s));
        x.lineTo(X(0.6), Y(s));
        x.stroke();
        x.strokeStyle = "rgba(156, 170, 198, 0.22)";
        x.lineWidth = T * 0.22;
        x.beginPath();
        x.moveTo(X(-0.58), Y(s) - 3);
        x.lineTo(X(0.58), Y(s) - 3);
        x.stroke();
      }
      // Three utility magazine pouches along waist with crisp flap bevels
      x.strokeStyle = INK;
      x.lineWidth = T * 0.65;
      x.fillStyle = k.pouch;
      for (const ang of [-0.46, 0, 0.46]) {
        const pw = 0.17 * PX;
        const ph = Y(0.36) - Y(0.58);
        x.beginPath();
        x.roundRect(X(ang) - pw / 2, Y(0.58), pw, ph, 6);
        x.fill();
        x.stroke();
        // Pouch flap seam + subtle top highlight
        x.beginPath();
        x.moveTo(X(ang) - pw / 2, Y(0.51));
        x.lineTo(X(ang) + pw / 2, Y(0.51));
        x.stroke();
        x.strokeStyle = "rgba(176, 192, 222, 0.26)";
        x.lineWidth = T * 0.26;
        x.beginPath();
        x.moveTo(X(ang) - pw * 0.4, Y(0.565));
        x.lineTo(X(ang) + pw * 0.4, Y(0.565));
        x.stroke();
        x.strokeStyle = INK;
        x.lineWidth = T * 0.65;
      }
      x.lineWidth = T;
    } else if (k.t === "maidApron") {
      // Frilly white Akihabara maid cafe bib apron with pink ribbon straps (Faris NyanNyan)
      x.lineWidth = T * 0.72;
      // White shoulder frill straps
      x.fillStyle = k.color;
      for (const sg of [-1, 1]) {
        x.fillRect(X(sg * 0.44) - 16, Y(1.18), 32, Y(0.5) - Y(1.18));
        x.strokeRect(X(sg * 0.44) - 16, Y(1.18), 32, Y(0.5) - Y(1.18));
      }
      // Scalloped front apron bib
      x.beginPath();
      x.roundRect(X(-0.52), Y(0.94), X(0.52) - X(-0.52), Y(0.36) - Y(0.94), 12);
      x.fill();
      x.stroke();
      // Pink satin waist sash
      x.fillStyle = k.ribbon;
      x.fillRect(0, Y(0.46), W, Y(0.35) - Y(0.46));
      x.beginPath();
      x.moveTo(-9, Y(0.46));
      x.lineTo(W + 9, Y(0.46));
      x.moveTo(-9, Y(0.35));
      x.lineTo(W + 9, Y(0.35));
      x.stroke();
      x.lineWidth = T;
    }
  }
  // Subtle low-opacity fabric fold shadows (waist gathers, vertical drape pleats, and hem grounding)
  x.save();
  // 1. Lower hem shadow gradient
  const hemGrad = x.createLinearGradient(0, Y(len * 0.18), 0, H);
  hemGrad.addColorStop(0, "rgba(42, 24, 38, 0)");
  hemGrad.addColorStop(1, "rgba(42, 24, 38, 0.095)");
  x.fillStyle = hemGrad;
  x.fillRect(0, Y(len * 0.18), W, H - Y(len * 0.18));

  // 2. Soft waist gather creases & subtle vertical fabric fold shadows
  const waistY = Y(len * 0.34);
  const waistGrad = x.createLinearGradient(0, waistY - 46, 0, waistY + 46);
  waistGrad.addColorStop(0, "rgba(42, 24, 38, 0)");
  waistGrad.addColorStop(0.5, "rgba(42, 24, 38, 0.055)");
  waistGrad.addColorStop(1, "rgba(42, 24, 38, 0)");
  x.fillStyle = waistGrad;
  x.fillRect(0, waistY - 46, W, 92);

  x.lineCap = "round";
  const foldAngles = [-2.4, -1.65, -0.95, -0.35, 0.35, 0.95, 1.65, 2.4];
  for (let i = 0; i < foldAngles.length; i++) {
    const a = foldAngles[i];
    const fx = X(a);
    const sway = (i % 2 === 0 ? 1 : -1) * 14;
    x.strokeStyle = i % 2 === 0 ? "rgba(42, 24, 38, 0.055)" : "rgba(42, 24, 38, 0.04)";
    x.lineWidth = 10 + (i % 3) * 4;
    x.beginPath();
    x.moveTo(fx, waistY - 38);
    x.quadraticCurveTo(fx + sway, waistY + 28, fx + sway * 0.45, Y(len * 0.04));
    x.stroke();

    // Faint side waist tension pinch crease
    x.strokeStyle = "rgba(42, 24, 38, 0.05)";
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(fx - 26, waistY - 6);
    x.quadraticCurveTo(fx, waistY + 9, fx + 26, waistY - 4);
    x.stroke();
  }

  // 3. Faint deterministic textile weave noise (warp & weft micro-threads)
  let seed = 1337 + Math.round(len * 100) + layers.length * 31;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < H; y += 4) {
    const alpha = 0.014 + nextRand() * 0.016;
    x.fillStyle = y % 8 === 0 ? `rgba(255, 248, 242, ${alpha.toFixed(3)})` : `rgba(42, 24, 38, ${alpha.toFixed(3)})`;
    x.fillRect(0, y, W, 1);
  }
  for (let px = 0; px < W; px += 4) {
    const alpha = 0.012 + nextRand() * 0.015;
    x.fillStyle = px % 8 === 0 ? `rgba(255, 248, 242, ${alpha.toFixed(3)})` : `rgba(42, 24, 38, ${alpha.toFixed(3)})`;
    x.fillRect(px, 0, 1, H);
  }
  x.restore();

  return canvasTex(c, true);
}

/** Soft radial blob for ground contact shadows. */
export function blobTex(): THREE.Texture {
  const c = canvas2d(128, 128);
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type Mark =
  | { t: "glasses"; color?: string }
  | { t: "stubble" }
  | { t: "mustache" }
  | { t: "balaclava" };

type Ctx = CanvasRenderingContext2D;

/** Tapered pressure brush stroke (character_sheet.md §3). */
function penStroke(x: Ctx, ax: number, ay: number, cx: number, cy: number, bx: number, by: number, w: number) {
  let nx = -(by - ay);
  let ny = bx - ax;
  const l = Math.hypot(nx, ny) || 1;
  nx /= l;
  ny /= l;
  x.beginPath();
  x.moveTo(ax, ay);
  x.quadraticCurveTo(cx + nx * w, cy + ny * w, bx, by);
  x.quadraticCurveTo(cx - nx * w, cy - ny * w, ax, ay);
  x.closePath();
  x.fill();
  x.save();
  x.lineWidth = w * 0.45;
  x.beginPath();
  x.moveTo(ax, ay);
  x.quadraticCurveTo(cx, cy, bx, by);
  x.stroke();
  x.restore();
}

/** Draws a crisp 4-point anime sparkle star at (cx, cy). */
function drawAnimeStar(x: Ctx, cx: number, cy: number, r: number) {
  const ri = r * 0.28;
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : ri;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) x.moveTo(px, py);
    else x.lineTo(px, py);
  }
  x.closePath();
  x.fill();
}

/** Draws the 2D face feature canvas projected cleanly onto the conforming 3D head surface.
 *  Full anime expression support: brow weights, lower-lid squints, star eyes, shock pupils, gloom lines, anger vein, & anime mouths. */
export function drawFace(face: Face, dx: number, dy: number, comp: number, skin: string, mark?: Mark): HTMLCanvasElement {
  const N = 512;
  const c = canvas2d(N, N);
  const x = c.getContext("2d")!;
  const k = N / 1.05;
  x.translate(N / 2, N / 2);
  x.scale(k, k);
  x.save();
  x.lineCap = "round";
  x.lineJoin = "round";
  x.strokeStyle = FACE_INK;
  x.fillStyle = FACE_INK;

  const ey = (face.eyesY ?? -0.01) + dy;
  const sep = 0.285 * comp;
  const blink = Math.min(1, Math.max(0, face.blink ?? 0));
  const lowerLid = Math.min(0.65, Math.max(0, face.lowerLid ?? 0));

  // Faceless tactical balaclava & dark visor mask (SERN Rounders)
  if (mark && mark.t === "balaclava") {
    x.save();
    // Subtle dark tactical eye-slit goggle frame with menacing steel reflection
    const gx = dx;
    const gy = ey + 0.005;
    const vw = 0.34 * comp;
    const vh = 0.088;
    const vg = x.createLinearGradient(gx - vw, gy - vh, gx + vw, gy + vh);
    vg.addColorStop(0, "#0A0D16");
    vg.addColorStop(0.38, "#1A263D");
    vg.addColorStop(0.52, "#5D7DA8");
    vg.addColorStop(0.68, "#141D2E");
    vg.addColorStop(1, "#090C14");
    x.fillStyle = vg;
    x.strokeStyle = "#0F1016";
    x.lineWidth = 0.022;
    x.beginPath();
    x.roundRect(gx - vw, gy - vh, vw * 2, vh * 2, 0.042);
    x.fill();
    x.stroke();

    // Sharp diagonal specular visor glint
    x.strokeStyle = "rgba(186, 218, 255, 0.52)";
    x.lineWidth = 0.015;
    x.beginPath();
    x.moveTo(gx - vw * 0.55, gy - vh * 0.55);
    x.lineTo(gx - vw * 0.1, gy + vh * 0.55);
    x.moveTo(gx - vw * 0.25, gy - vh * 0.55);
    x.lineTo(gx + vw * 0.04, gy + vh * 0.55);
    x.stroke();

    // Subtle knit respirator / mouth-guard seam lines on lower ski mask
    x.strokeStyle = "rgba(92, 102, 126, 0.32)";
    x.lineWidth = 0.011;
    for (const oy of [0.15, 0.19, 0.23]) {
      x.beginPath();
      x.moveTo(dx - 0.1 * comp, ey + oy);
      x.lineTo(dx + 0.1 * comp, ey + oy);
      x.stroke();
    }
    x.restore();
    x.restore();
    return c;
  }

  // Pale terror wash for Past-Self Pure Horror (drains warmth from face in fast-cut shock!)
  if (face.paleTerror) {
    x.save();
    const pg = x.createRadialGradient(dx, ey + 0.04, 0.04, dx, ey + 0.04, 0.44);
    pg.addColorStop(0, "rgba(222, 232, 248, 0.58)");
    pg.addColorStop(0.62, "rgba(182, 198, 230, 0.4)");
    pg.addColorStop(1, "rgba(140, 156, 200, 0)");
    x.fillStyle = pg;
    x.beginPath();
    x.ellipse(dx, ey + 0.04, 0.42 * comp, 0.44, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  // Classic anime forehead gloom / dread vertical shadow lines (Panic / Defeat / Horror)
  if (face.gloomShade) {
    x.save();
    const gg = x.createLinearGradient(0, ey - 0.29, 0, ey - 0.03);
    gg.addColorStop(0, "rgba(56, 72, 128, 0.44)");
    gg.addColorStop(0.7, "rgba(74, 92, 148, 0.18)");
    gg.addColorStop(1, "rgba(74, 92, 148, 0)");
    x.fillStyle = gg;
    x.fillRect(dx - 0.36 * comp, ey - 0.29, 0.72 * comp, 0.26);
    x.strokeStyle = "rgba(46, 56, 102, 0.45)";
    x.lineWidth = 0.008;
    for (let i = -7; i <= 7; i++) {
      const lx = dx + i * 0.044 * comp;
      const len = 0.14 + (Math.abs(i) % 3) * 0.035;
      x.beginPath();
      x.moveTo(lx, ey - 0.27);
      x.lineTo(lx, ey - 0.27 + len);
      x.stroke();
    }
    x.restore();
  }

  // Soft radial peach-rose cheek blush (adorable on Mayuri & warm/flustered on Kurisu)
  if (face.blush && face.blush > 0.01) {
    x.save();
    for (const side of [-1, 1]) {
      const bx = dx + side * sep * 0.72;
      const by = ey + 0.112;
      const bg = x.createRadialGradient(bx, by, 0.006, bx, by, 0.092);
      bg.addColorStop(0, `rgba(248, 118, 144, ${0.58 * face.blush})`);
      bg.addColorStop(0.58, `rgba(248, 136, 158, ${0.3 * face.blush})`);
      bg.addColorStop(1, "rgba(248, 136, 158, 0)");
      x.fillStyle = bg;
      x.beginPath();
      x.ellipse(bx, by, 0.092 * comp, 0.05, 0, 0, Math.PI * 2);
      x.fill();
    }
    // Delicate anime blush hash marks when intensely flustered (tsundere mode)
    if (face.blush > 0.7) {
      x.strokeStyle = `rgba(218, 82, 106, ${0.56 * face.blush})`;
      x.lineWidth = 0.0085;
      for (const side of [-1, 1]) {
        const bx = dx + side * sep * 0.72;
        const by = ey + 0.112;
        for (const ox of [-0.032, 0, 0.032]) {
          x.beginPath();
          x.moveTo(bx + ox * comp - 0.008, by + 0.017);
          x.lineTo(bx + ox * comp + 0.008, by - 0.017);
          x.stroke();
        }
      }
    }
    x.restore();
  }

  // Subtle anime nose styling (sharp slender bridge line for Okabe like photo; cute button glint for girls)
  const nose = face.noseStyle ?? (face.cuteNose ? "cute" : undefined);
  if (nose === "cute") {
    x.save();
    x.strokeStyle = "rgba(92, 54, 68, 0.36)";
    x.lineWidth = 0.011;
    x.beginPath();
    x.moveTo(dx - 0.005, ey + 0.082);
    x.quadraticCurveTo(dx + 0.006, ey + 0.091, dx - 0.002, ey + 0.099);
    x.stroke();
    x.restore();
  } else if (nose === "anime") {
    x.save();
    x.strokeStyle = "rgba(72, 46, 54, 0.44)";
    x.lineWidth = 0.011;
    x.beginPath();
    x.moveTo(dx + 0.004, ey + 0.025);
    x.lineTo(dx - 0.006, ey + 0.096);
    x.lineTo(dx + 0.01, ey + 0.106);
    x.stroke();
    x.restore();
  }

  const browW = face.browWeight === "thick" ? 0.031 : face.browWeight === "delicate" ? 0.017 : 0.024;

  for (const side of [-1, 1]) {
    const ex = dx + (side * sep) / 2;
    x.save();
    x.translate(ex, ey);
    x.scale(comp, 1);
    const ab = 1 - blink;

    if (face.brows) {
      const asym = face.brows.asym ?? 0;
      const bh = face.brows.height + (side === 1 ? asym : -asym * 0.4);
      x.save();
      x.translate(0, -0.118 - bh);
      x.rotate(side * face.brows.ang + (side === 1 ? -asym * 1.4 : 0));
      if (face.browWeight === "thick") {
        // Bold straight expressive anime male eyebrows (Okabe photo reference!)
        penStroke(x, -0.092, 0.005, 0, -0.008, 0.092, 0.004, browW);
      } else {
        penStroke(x, -0.086, 0.006, 0, -0.016, 0.086, 0.006, browW);
      }
      x.restore();
    }

    const kind = blink > 0.92 ? "line" : face.eyes;
    const mi = face.look ?? [0, 0];

    // Organic anime under-eye exhaustion shading & shallow crescent creases (Frantic Desperation / Hollow Defeat)
    if (face.eyeBags && kind !== "closed") {
      x.save();
      const bagY = 0.068;
      const gBag = x.createRadialGradient(0, bagY, 0.01, 0, bagY, 0.095);
      gBag.addColorStop(0, "rgba(74, 52, 92, 0.34)");
      gBag.addColorStop(0.65, "rgba(74, 52, 92, 0.14)");
      gBag.addColorStop(1, "rgba(74, 52, 92, 0)");
      x.fillStyle = gBag;
      x.beginPath();
      x.ellipse(0, bagY + 0.006, 0.092, 0.036, 0, 0, Math.PI * 2);
      x.fill();

      x.strokeStyle = "rgba(58, 38, 72, 0.54)";
      x.lineWidth = 0.011;
      x.beginPath();
      x.moveTo(-0.074, bagY - 0.008);
      x.quadraticCurveTo(0, bagY + 0.022, 0.074, bagY - 0.008);
      x.stroke();

      x.strokeStyle = "rgba(58, 38, 72, 0.32)";
      x.lineWidth = 0.008;
      x.beginPath();
      x.moveTo(-0.052, bagY + 0.014);
      x.quadraticCurveTo(0, bagY + 0.034, 0.052, bagY + 0.014);
      x.stroke();
      x.restore();
    }

    if (kind === "closed") {
      // Completely closed, relaxed/slack downward-curved lash line (Kurisu Unconscious Stillness — reads clearly from distance!)
      penStroke(x, -0.098, -0.004, 0, 0.042, 0.098, -0.004, 0.026);
      if (face.eyelash === "elegant" || face.eyelash === "cute") {
        penStroke(x, side * 0.092, -0.004, side * 0.108, 0.012, side * 0.122, 0.02, 0.012);
      }
    } else if (kind === "moon" || kind === "line") {
      penStroke(x, -0.096, 0, 0, -0.006, 0.096, 0, 0.032);
      if (kind === "moon") {
        x.fillStyle = face.irisColor ?? FACE_INK;
        x.beginPath();
        x.ellipse(mi[0] * 0.018, 0.004, 0.068, 0.1 * (face.lid ?? 0.75) * ab, 0, 0, Math.PI);
        x.fill();
        if (face.irisColor) {
          x.fillStyle = FACE_INK;
          x.beginPath();
          x.ellipse(mi[0] * 0.022, 0.012, 0.034, 0.052 * (face.lid ?? 0.75) * ab, 0, 0, Math.PI);
          x.fill();
          x.fillStyle = "#ffffff";
          x.beginPath();
          x.arc(-0.022 + mi[0] * 0.016, 0.024 * ab, 0.014, 0, Math.PI * 2);
          x.fill();
        }
        x.fillStyle = FACE_INK;
      }
    } else if (kind === "sharp") {
      const isElegant = face.eyelash === "elegant";
      const ry = (isElegant ? 0.104 : 0.086) * (face.lid ?? 0.82) * Math.max(ab, 0.08);
      const rx = isElegant ? 0.092 : 0.086;
      const lidY = ry * (1.05 - lowerLid * 1.12);
      x.save();
      // Build exact eye aperture path (cleanly cropped by curved lower eyelid so canvas stays 100% transparent below!)
      const traceEyeAperture = () => {
        x.beginPath();
        if (lowerLid > 0.02) {
          x.moveTo(-rx, 0.006);
          x.ellipse(0, 0.006, rx, ry, 0, Math.PI, Math.PI * 2, false);
          x.lineTo(rx, lidY + 0.01);
          x.quadraticCurveTo(0, lidY - 0.014, -rx, lidY + 0.01);
          x.closePath();
        } else {
          x.ellipse(0, 0.006, rx, ry, 0, 0, Math.PI * 2);
        }
      };
      x.fillStyle = "#FCFBF9";
      traceEyeAperture();
      x.fill();
      x.save();
      traceEyeAperture();
      x.clip();
      const ix = 0.026 * mi[0];
      const iy = 0.005 + 0.018 * mi[1];
      const ir = face.shockShrink ? 0.036 : isElegant ? 0.066 : 0.055;
      // Multi-tone anime iris gradient matched to each character's exact eye palette
      const ig = x.createLinearGradient(ix, iy - ir, ix, iy + ir);
      if (face.irisColor === "#6A7EE0") {
        // Kurisu Makise: luminous periwinkle-violet
        ig.addColorStop(0, "#2D3678");
        ig.addColorStop(0.44, "#6A7EE0");
        ig.addColorStop(0.8, "#99B3FF");
        ig.addColorStop(1, "#D2E4FF");
      } else if (face.irisColor === "#8E7D3E") {
        // Okabe Rintarou: golden-olive hazel
        ig.addColorStop(0, "#3D3418");
        ig.addColorStop(0.45, "#8E7D3E");
        ig.addColorStop(0.85, "#B9A554");
        ig.addColorStop(1, "#D8C87A");
      } else if (face.irisColor === "#4A3E4C" || face.irisColor === "#463A44") {
        // Moeka Kiryu: quiet guarded dark smoky-plum eyes
        ig.addColorStop(0, "#1E1922");
        ig.addColorStop(0.48, "#4A3E4C");
        ig.addColorStop(0.85, "#6D5E70");
        ig.addColorStop(1, "#9A8B9C");
      } else if (face.irisColor === "#3A2D26") {
        // Mr. Braun: intense deep dark-umber eyes
        ig.addColorStop(0, "#1B1410");
        ig.addColorStop(0.55, "#3A2D26");
        ig.addColorStop(1, "#624C40");
      } else if (face.irisColor === "#543B2E" || face.irisColor === "#5A3F32") {
        // Luka Urushibara: soft glossy dark-brown eyes
        ig.addColorStop(0, "#261812");
        ig.addColorStop(0.46, "#543B2E");
        ig.addColorStop(0.84, "#8E654E");
        ig.addColorStop(1, "#C99F84");
      } else if (face.irisColor === "#7C64E8") {
        // Faris NyanNyan: sparkling violet-blue
        ig.addColorStop(0, "#362078");
        ig.addColorStop(0.44, "#7C64E8");
        ig.addColorStop(0.82, "#B79EFF");
        ig.addColorStop(1, "#E8DEFF");
      } else {
        ig.addColorStop(0, "#2E1A14");
        ig.addColorStop(0.55, face.irisColor ?? "#6A422B");
        ig.addColorStop(1, "#A06E48");
      }
      x.fillStyle = ig;
      x.beginPath();
      x.arc(ix, iy, ir, 0, Math.PI * 2);
      x.fill();
      // Upper iris shadow crescent
      x.fillStyle = "rgba(28, 16, 34, 0.34)";
      x.beginPath();
      x.ellipse(ix, iy - ir * 0.45, ir * 0.95, ir * 0.46, 0, 0, Math.PI * 2);
      x.fill();
      // Pupil (pinprick when shocked)
      x.fillStyle = FACE_INK;
      x.beginPath();
      x.arc(ix * 1.08, iy + 0.002, face.shockShrink ? 0.015 : isElegant ? 0.032 : 0.028, 0, Math.PI * 2);
      x.fill();
      // Catchlights or sparkling anime star eyes!
      if (face.starEyes) {
        x.fillStyle = "#FFF9D8";
        drawAnimeStar(x, ix, iy, ir * 0.72);
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(ix - 0.028, iy - 0.03, 0.016, 0, Math.PI * 2);
        x.fill();
      } else if (!face.shockShrink) {
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(ix - 0.023, iy - 0.024, isElegant ? 0.02 : 0.014, 0, Math.PI * 2);
        x.fill();
        if (isElegant) {
          x.beginPath();
          x.arc(ix + 0.024, iy + 0.024, 0.011, 0, Math.PI * 2);
          x.fill();
        }
      }
      x.restore();

      // Lower eyelid contour line (100% transparent below!)
      if (lowerLid > 0.02) {
        x.strokeStyle = "rgba(50, 29, 38, 0.72)";
        x.lineWidth = 0.013;
        x.beginPath();
        x.moveTo(-rx * 0.86, lidY + 0.008);
        x.quadraticCurveTo(0, lidY - 0.014, rx * 0.86, lidY + 0.008);
        x.stroke();
      } else if (isElegant) {
        x.strokeStyle = "rgba(50, 29, 38, 0.5)";
        x.lineWidth = 0.011;
        x.beginPath();
        x.arc(0, 0.006, rx * 0.92, 0.24 * Math.PI, 0.76 * Math.PI);
        x.stroke();
      } else {
        x.strokeStyle = "rgba(43, 24, 32, 0.56)";
        x.lineWidth = 0.011;
        x.beginPath();
        x.arc(0, 0.006, rx * 0.88, 0.3 * Math.PI, 0.72 * Math.PI);
        x.stroke();
      }

      // Upper lash line with graceful winged outer flick for Kurisu
      x.fillStyle = FACE_INK;
      penStroke(x, -0.1, -0.022 + side * 0.012, 0, -0.062, 0.1, -0.022 - side * 0.012, isElegant ? 0.028 : 0.027);
      if (isElegant) {
        const ox = side * 0.096;
        const oy = -0.028;
        penStroke(x, ox, oy, ox + side * 0.022, oy - 0.013, ox + side * 0.036, oy - 0.028, 0.014);
        penStroke(x, ox * 0.92, oy + 0.016, ox + side * 0.014, oy + 0.012, ox + side * 0.024, oy + 0.005, 0.009);
      }
      x.restore();
    } else if (kind === "chevron") {
      // Classic ecstatic anime `> <` happy/flustered squint eyes!
      penStroke(x, side * 0.088, -0.072 * ab, side * 0.005, -0.036 * ab, -side * 0.078, 0, 0.028);
      penStroke(x, -side * 0.078, 0, side * 0.005, 0.036 * ab, side * 0.088, 0.072 * ab, 0.028);
    } else if (kind === "O") {
      // Dramatic anime shock/wide-eyed reaction (with trembling concentric ring when shockShrink is on)
      x.lineWidth = 0.018;
      x.fillStyle = "#FCFBF9";
      x.beginPath();
      x.ellipse(0, 0, 0.082, 0.108 * Math.max(ab, 0.1), 0, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      if (face.shockShrink) {
        x.strokeStyle = "rgba(43, 24, 32, 0.45)";
        x.lineWidth = 0.008;
        x.beginPath();
        x.arc(mi[0] * 0.012, 0.004 * ab, 0.042, 0, Math.PI * 2);
        x.stroke();
        x.fillStyle = FACE_INK;
        x.beginPath();
        x.arc(mi[0] * 0.012, 0.004 * ab, 0.018, 0, Math.PI * 2);
        x.fill();
      } else {
        x.fillStyle = face.irisColor ?? FACE_INK;
        x.beginPath();
        x.ellipse(mi[0] * 0.016, 0.008 * ab, 0.044, 0.052 * ab, 0, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = FACE_INK;
        x.beginPath();
        x.arc(mi[0] * 0.018, 0.008 * ab, 0.022 * ab, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(mi[0] * 0.014 - 0.016, -0.014 * ab, 0.012, 0, Math.PI * 2);
        x.fill();
      }
    } else if (kind === "arc") {
      // Joyful curved anime happy smile eyes `^ ^`
      penStroke(x, -0.092, 0.032 * ab, 0, -0.106 * ab, 0.092, 0.032 * ab, 0.03);
      if (face.eyelash === "cute" || face.eyelash === "elegant") {
        penStroke(x, side * 0.086, 0.022 * ab, side * 0.104, 0.009 * ab, side * 0.118, -0.008 * ab, 0.013);
      }
    } else if (kind === "big") {
      // Extra-cute sparkling anime eyes (Mayuri Shiina!)
      const ry = 0.116 * (face.lid ?? 1) * Math.max(ab, 0.08);
      const rx = 0.098;
      const lidY = ry * (1.02 - lowerLid * 1.02);
      const traceBigAperture = () => {
        x.beginPath();
        if (lowerLid > 0.02) {
          x.moveTo(-rx, 0.004);
          x.ellipse(0, 0.004, rx, ry, 0, Math.PI, Math.PI * 2, false);
          x.lineTo(rx, lidY + 0.008);
          x.quadraticCurveTo(0, lidY - 0.014, -rx, lidY + 0.008);
          x.closePath();
        } else {
          x.ellipse(0, 0.004, rx, ry, 0, 0, Math.PI * 2);
        }
      };
      x.save();
      x.lineWidth = 0.014;
      x.fillStyle = "#FDFEFF";
      traceBigAperture();
      x.fill();
      x.save();
      traceBigAperture();
      x.clip();
      const ix = 0.024 * mi[0];
      const iy = 0.008 + 0.024 * mi[1];
      const ir = face.shockShrink ? 0.042 : 0.078;
      // 3-tone radiant anime iris gradient matched to character's exact irisColor
      const bg = x.createLinearGradient(ix, iy - ir, ix, iy + ir);
      if (face.irisColor === "#543B2E" || face.irisColor === "#5A3F32") {
        // Luka Urushibara: large soft dark-brown anime eyes
        bg.addColorStop(0, "#241610");
        bg.addColorStop(0.42, "#543B2E");
        bg.addColorStop(0.76, "#8F654E");
        bg.addColorStop(1, "#D8B498");
      } else if (face.irisColor === "#7C64E8") {
        // Faris NyanNyan: large sparkling violet-blue anime eyes
        bg.addColorStop(0, "#331D78");
        bg.addColorStop(0.42, "#7C64E8");
        bg.addColorStop(0.76, "#B99EFF");
        bg.addColorStop(1, "#ECE2FF");
      } else {
        // Mayuri Shiina: large sparkling cerulean sky-blue anime eyes
        bg.addColorStop(0, "#1E4FA8");
        bg.addColorStop(0.42, face.irisColor ?? "#3DA5F2");
        bg.addColorStop(0.76, "#7ED7FF");
        bg.addColorStop(1, "#C9F3FF");
      }
      x.fillStyle = bg;
      x.beginPath();
      x.arc(ix, iy, ir, 0, Math.PI * 2);
      x.fill();
      x.fillStyle =
        face.irisColor === "#543B2E"
          ? "rgba(28, 16, 12, 0.36)"
          : face.irisColor === "#7C64E8"
            ? "rgba(42, 22, 108, 0.36)"
            : "rgba(26, 48, 118, 0.36)";
      x.beginPath();
      x.ellipse(ix, iy - ir * 0.48, ir * 0.96, ir * 0.44, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle =
        face.irisColor === "#543B2E"
          ? "rgba(244, 214, 188, 0.65)"
          : face.irisColor === "#7C64E8"
            ? "rgba(235, 222, 255, 0.72)"
            : "rgba(204, 248, 255, 0.72)";
      x.beginPath();
      x.ellipse(ix, iy + ir * 0.56, ir * 0.55, ir * 0.24, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = FACE_INK;
      x.beginPath();
      x.arc(ix * 1.15, iy + 0.002, face.shockShrink ? 0.018 : 0.04, 0, Math.PI * 2);
      x.fill();
      if (face.starEyes) {
        x.fillStyle = "#FFF9D8";
        drawAnimeStar(x, ix, iy + 0.004, 0.056);
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(ix - 0.032, iy - 0.038, 0.022, 0, Math.PI * 2);
        x.fill();
      } else {
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(ix - 0.029, iy - 0.036, 0.026, 0, Math.PI * 2);
        x.fill();
        x.beginPath();
        x.arc(ix + 0.03, iy + 0.028, 0.014, 0, Math.PI * 2);
        x.fill();
        x.beginPath();
        x.arc(ix + 0.026, iy - 0.022, 0.009, 0, Math.PI * 2);
        x.fill();
      }
      x.restore();
      x.strokeStyle = "rgba(50, 29, 38, 0.65)";
      traceBigAperture();
      x.stroke();
      x.fillStyle = FACE_INK;
      penStroke(x, -0.102, -ry * 0.58, 0, -ry * 1.08, 0.102, -ry * 0.58, 0.028);
      const ox = side * 0.098;
      const oy = -ry * 0.54;
      penStroke(x, ox, oy, ox + side * 0.018, oy - 0.016, ox + side * 0.032, oy - 0.034, 0.015);
      penStroke(x, ox * 0.96, oy + 0.024, ox + side * 0.015, oy + 0.014, ox + side * 0.026, oy + 0.002, 0.011);
      x.restore();
    }

    // Glistening emotional tears along lower lash line (Mayuri Quiet Dread)
    if (face.tears && kind !== "closed") {
      x.save();
      x.fillStyle = "rgba(186, 232, 255, 0.86)";
      x.beginPath();
      x.ellipse(0, 0.095, 0.072, 0.022, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#FFFFFF";
      x.beginPath();
      x.arc(-0.028, 0.093, 0.014, 0, Math.PI * 2);
      x.arc(0.024, 0.096, 0.009, 0, Math.PI * 2);
      x.fill();
      // Small glistening teardrop perched at outer lower lid
      const tx = side * 0.068;
      const ty = 0.118;
      x.fillStyle = "rgba(164, 224, 255, 0.85)";
      x.strokeStyle = "rgba(43, 24, 32, 0.55)";
      x.lineWidth = 0.009;
      x.beginPath();
      x.moveTo(tx, ty - 0.026);
      x.bezierCurveTo(tx + 0.022, ty + 0.004, tx + 0.02, ty + 0.032, tx, ty + 0.032);
      x.bezierCurveTo(tx - 0.02, ty + 0.032, tx - 0.022, ty + 0.004, tx, ty - 0.026);
      x.closePath();
      x.fill();
      x.stroke();
      x.restore();
    }
    x.restore();
  }

  // Sleek rectangular wire-rimmed glasses (Daru) — curved smoothly onto the 3D face surface
  if (mark && mark.t === "glasses") {
    x.save();
    const gw = 0.128 * comp;
    const gh = 0.066;
    const gy = ey + 0.008;
    const lx = dx - sep / 2;
    const rx = dx + sep / 2;
    for (const cx of [lx, rx]) {
      x.fillStyle = "rgba(225, 240, 255, 0.28)";
      x.beginPath();
      x.roundRect(cx - gw, gy - gh, gw * 2, gh * 2, 0.016);
      x.fill();
      x.strokeStyle = "rgba(255, 255, 255, 0.72)";
      x.lineWidth = 0.01;
      x.beginPath();
      x.moveTo(cx - gw * 0.58, gy - gh * 0.52);
      x.lineTo(cx - gw * 0.22, gy + gh * 0.45);
      x.stroke();
    }
    x.strokeStyle = mark.color ?? "#3A3742";
    x.lineWidth = 0.013;
    for (const cx of [lx, rx]) {
      x.beginPath();
      x.roundRect(cx - gw, gy - gh, gw * 2, gh * 2, 0.016);
      x.stroke();
    }
    x.beginPath();
    x.moveTo(lx + gw, gy - 0.008);
    x.quadraticCurveTo(dx, gy - 0.025, rx - gw, gy - 0.008);
    x.moveTo(lx - gw, gy - 0.012);
    x.lineTo(lx - gw - 0.14 * comp, gy - 0.032);
    x.moveTo(rx + gw, gy - 0.012);
    x.lineTo(rx + gw + 0.14 * comp, gy - 0.032);
    x.stroke();
    x.restore();
  }

  // Classic red anime anger/tsundere pop vein on upper temple
  if (face.angerVein) {
    x.save();
    const vx = dx - 0.29 * comp;
    const vy = ey - 0.155;
    const r = 0.038;
    x.strokeStyle = "#D63846";
    x.lineWidth = 0.016;
    for (let q = 0; q < 4; q++) {
      const a0 = (q * Math.PI) / 2 + 0.22;
      const a1 = a0 + Math.PI / 2 - 0.44;
      const cx = vx + Math.cos(a0 + 0.55) * r * 1.1;
      const cy = vy + Math.sin(a0 + 0.55) * r * 1.1;
      x.beginPath();
      x.arc(cx, cy, r * 0.65, a0 + Math.PI * 0.85, a1 + Math.PI * 1.15);
      x.stroke();
    }
    x.restore();
  }

  // Cartoon/anime sweat drop on temple (panic / flustered)
  if (face.sweat) {
    x.save();
    const sx = dx + 0.305 * comp;
    const sy = ey - 0.115;
    x.fillStyle = "#8ED7F8";
    x.strokeStyle = FACE_INK;
    x.lineWidth = 0.016;
    x.beginPath();
    x.moveTo(sx, sy - 0.065);
    x.bezierCurveTo(sx + 0.048, sy, sx + 0.046, sy + 0.062, sx, sy + 0.062);
    x.bezierCurveTo(sx - 0.046, sy + 0.062, sx - 0.048, sy, sx, sy - 0.065);
    x.closePath();
    x.fill();
    x.stroke();
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.arc(sx - 0.014, sy + 0.012, 0.011, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  // Expressive Anime Mouths
  const w0: Record<string, number> = {
    smirk: 0.11,
    line: 0.105,
    wavy: 0.2,
    teeth: 0.24,
    o: 0.078,
    laugh: 0.23,
    smile: 0.165,
    frown: 0.125,
    openSmile: 0.2,
    cat: 0.155,
    pout: 0.095,
    grit: 0.23,
    gasp: 0.175,
    slack: 0.098,
    talk: 1,
  };
  const w = (w0[face.mouth] ?? 0.12) * (face.mouthScale ?? 1);
  const open = face.mouthOpen ?? 1;
  x.save();
  x.translate(dx + (face.mouthX ?? 0) * comp, 0.168 + dy * 1.1);
  x.rotate(face.mouthTilt ?? 0);
  x.scale(comp, 1);

  x.fillStyle = "#7D2C3A";
  x.lineWidth = 0.02;
  if (face.mouth === "smirk") {
    x.fillStyle = FACE_INK;
    penStroke(x, -w / 2, 0.014, 0, 0.008, w / 2, -0.026, 0.022);
  } else if (face.mouth === "line") {
    x.fillStyle = FACE_INK;
    penStroke(x, -w / 2, 0, 0, 0.003, w / 2, 0, 0.021);
  } else if (face.mouth === "smile") {
    x.fillStyle = FACE_INK;
    penStroke(x, -w / 2, -0.01, 0, 0.056, w / 2, -0.014, 0.022);
  } else if (face.mouth === "frown") {
    x.fillStyle = FACE_INK;
    penStroke(x, -w / 2, 0.018, 0, -0.032, w / 2, 0.018, 0.022);
  } else if (face.mouth === "pout") {
    // Adorable anime tsundere side-pout
    x.fillStyle = FACE_INK;
    penStroke(x, -w * 0.45, 0.012, -w * 0.06, -0.028, w * 0.48, 0.006, 0.022);
    x.strokeStyle = "rgba(92, 54, 68, 0.45)";
    x.lineWidth = 0.01;
    x.beginPath();
    x.moveTo(-w * 0.22, 0.034);
    x.quadraticCurveTo(0, 0.024, w * 0.22, 0.034);
    x.stroke();
  } else if (face.mouth === "cat") {
    // Classic cute `:3` / `ω` anime cat smile
    x.strokeStyle = FACE_INK;
    x.lineWidth = 0.022;
    x.beginPath();
    x.moveTo(-w / 2, -0.004);
    x.quadraticCurveTo(-w / 4, 0.044, 0, 0.006);
    x.quadraticCurveTo(w / 4, 0.044, w / 2, -0.004);
    x.stroke();
  } else if (face.mouth === "openSmile") {
    // Cheerful anime `D` open smile with rosy interior, bright pink tongue & crisp upper tooth glint
    const depth = 0.135 * open;
    const shape = () => {
      x.beginPath();
      x.moveTo(-w / 2, -0.014);
      x.quadraticCurveTo(0, 0.004, w / 2, -0.014);
      x.quadraticCurveTo(w * 0.36, depth, 0, depth);
      x.quadraticCurveTo(-w * 0.36, depth, -w / 2, -0.014);
      x.closePath();
    };
    x.fillStyle = "#8C3142";
    shape();
    x.fill();
    x.save();
    shape();
    x.clip();
    // Cute pink tongue curve at bottom
    x.fillStyle = "#F598A8";
    x.beginPath();
    x.ellipse(0, depth * 0.92, w * 0.34, depth * 0.48, 0, 0, Math.PI * 2);
    x.fill();
    // Subtle white upper tooth edge
    x.fillStyle = "#FFFFFF";
    x.fillRect(-w * 0.42, -0.022, w * 0.84, 0.024);
    x.restore();
    x.strokeStyle = FACE_INK;
    x.lineWidth = 0.018;
    shape();
    x.stroke();
  } else if (face.mouth === "grit") {
    // Dramatic anime clenched teeth / Hououin Kyouma fierce grin
    const h = 0.088 * open;
    x.fillStyle = "#FFFDFB";
    x.strokeStyle = FACE_INK;
    x.lineWidth = 0.02;
    x.beginPath();
    x.moveTo(-w / 2, -0.016);
    x.quadraticCurveTo(0, 0.008, w / 2, -0.022);
    x.quadraticCurveTo(w * 0.42, h, 0, h * 0.88);
    x.quadraticCurveTo(-w * 0.42, h, -w / 2, -0.016);
    x.closePath();
    x.fill();
    x.stroke();
    // Middle bite seam + vertical tooth dividers
    x.lineWidth = 0.01;
    x.beginPath();
    x.moveTo(-w * 0.44, h * 0.36);
    x.quadraticCurveTo(0, h * 0.46, w * 0.44, h * 0.34);
    for (const f of [-0.24, 0, 0.24]) {
      x.moveTo(w * f, -0.01);
      x.lineTo(w * f, h * 0.82);
    }
    x.stroke();
  } else if (face.mouth === "wavy") {
    x.beginPath();
    x.moveTo(-w / 2, 0.01);
    x.bezierCurveTo(-w * 0.3, -0.045, -w * 0.15, -0.045, 0, 0);
    x.bezierCurveTo(w * 0.15, 0.045, w * 0.3, 0.045, w / 2, -0.01);
    x.stroke();
  } else if (face.mouth === "o") {
    x.fillStyle = "#8C3142";
    x.beginPath();
    x.ellipse(0, 0.014, w / 2, 0.056 * open, 0, 0, Math.PI * 2);
    x.fill();
    x.stroke();
  } else if (face.mouth === "gasp") {
    // Trembling wide-open raw terror mid-gasp (Okabe Past-Self Pure Horror!)
    const h = 0.14 * open;
    x.fillStyle = "#5B1E2A";
    x.strokeStyle = FACE_INK;
    x.lineWidth = 0.02;
    x.beginPath();
    x.moveTo(-w * 0.44, 0.022);
    x.quadraticCurveTo(-w * 0.36, -0.044, 0, -0.036);
    x.quadraticCurveTo(w * 0.36, -0.044, w * 0.44, 0.022);
    x.quadraticCurveTo(w * 0.38, h, 0, h * 0.86);
    x.quadraticCurveTo(-w * 0.38, h, -w * 0.44, 0.022);
    x.closePath();
    x.fill();
    // Subtle trembling tooth edge inside horror gasp
    x.fillStyle = "#FFFDFB";
    x.fillRect(-w * 0.26, -0.032, w * 0.52, 0.02);
    x.stroke();
  } else if (face.mouth === "slack") {
    // Completely relaxed, neutral slightly-parted lips (Kurisu Unconscious Stillness)
    x.strokeStyle = "rgba(43, 24, 32, 0.72)";
    x.lineWidth = 0.016;
    x.beginPath();
    x.moveTo(-w * 0.46, 0.008);
    x.quadraticCurveTo(0, 0.016, w * 0.46, 0.008);
    x.stroke();
  } else if (face.mouth === "teeth" || face.mouth === "laugh") {
    const depth = (face.mouth === "laugh" ? 0.175 : 0.12) * open;
    const shape = () => {
      x.beginPath();
      x.moveTo(-w / 2, -0.012);
      x.quadraticCurveTo(0, 0.01, w / 2, -0.024);
      x.quadraticCurveTo(w * 0.32, depth, -w * 0.04, depth * 0.9);
      x.quadraticCurveTo(-w * 0.38, depth * 0.68, -w / 2, -0.012);
      x.closePath();
    };
    x.fillStyle = "#7D2C3A";
    shape();
    x.fill();
    x.save();
    shape();
    x.clip();
    if (face.mouth === "laugh") {
      x.fillStyle = "#F09AA4";
      x.beginPath();
      x.ellipse(w * 0.04, depth * 0.98, w * 0.32, depth * 0.42, 0, 0, Math.PI * 2);
      x.fill();
    }
    x.fillStyle = "#FFFDFB";
    const toothH = face.mouth === "laugh" ? 0.026 : 0.046;
    x.beginPath();
    x.moveTo(-w / 2, -0.04);
    x.lineTo(w / 2, -0.05);
    x.lineTo(w / 2, toothH - 0.012);
    x.quadraticCurveTo(0, toothH + 0.02, -w / 2, toothH);
    x.closePath();
    x.fill();
    if (face.mouth === "teeth") {
      x.lineWidth = 0.009;
      for (let i = -1; i <= 2; i++) {
        x.beginPath();
        x.moveTo((i * w) / 5.2, -0.03);
        x.lineTo((i * w) / 5.2, toothH + 0.03);
        x.stroke();
      }
    }
    x.restore();
    x.lineWidth = 0.02;
    shape();
    x.stroke();
  } else if (face.mouth === "talk") {
    // Parametric anime lip-sync viseme mouth driven by face.talk { w, h, teeth, tongue, round }
    const tk = face.talk ?? { w: 0.14, h: 0.065, teeth: 0.35, tongue: 0.4, round: 0.45 };
    const ms = face.mouthScale ?? 1;
    const tw = Math.max(0.032, tk.w * ms);
    const th = Math.max(0, tk.h * open * ms);
    const round = Math.min(1, Math.max(0, tk.round ?? 0.45));
    if (th < 0.014) {
      x.fillStyle = FACE_INK;
      penStroke(x, -tw / 2, 0.002, 0, 0.005, tw / 2, 0.002, 0.021);
    } else {
      const topY = -0.012 - th * 0.24 * round;
      const botY = 0.012 + th * (1.0 - 0.18 * round);
      const cornerY = -0.008 * (1 - round) + (topY + botY) * 0.5 * round;
      const talkPath = () => {
        x.beginPath();
        x.moveTo(-tw / 2, cornerY);
        x.quadraticCurveTo(0, topY, tw / 2, cornerY);
        x.quadraticCurveTo(tw * (0.36 + 0.14 * round), botY, 0, botY);
        x.quadraticCurveTo(-tw * (0.36 + 0.14 * round), botY, -tw / 2, cornerY);
        x.closePath();
      };
      x.fillStyle = "#842E3E";
      talkPath();
      x.fill();
      x.save();
      talkPath();
      x.clip();
      const tongueAmt = Math.min(1, Math.max(0, tk.tongue ?? 0));
      if (tongueAmt > 0.04) {
        x.fillStyle = "#F598A8";
        x.beginPath();
        x.ellipse(0, botY - th * 0.04, tw * 0.34, Math.max(0.012, th * 0.52 * tongueAmt), 0, 0, Math.PI * 2);
        x.fill();
      }
      const teethAmt = Math.min(1, Math.max(0, tk.teeth ?? 0));
      if (teethAmt > 0.04) {
        x.fillStyle = "#FFFDFB";
        x.fillRect(-tw * 0.44, topY - 0.012, tw * 0.88, 0.014 + th * 0.28 * teethAmt);
      }
      x.restore();
      x.strokeStyle = FACE_INK;
      x.lineWidth = 0.019;
      talkPath();
      x.stroke();
    }
  }
  x.restore();

  // Faint scruffy chin stubble (Okabe Rintarou — matches reference photo!)
  if (mark && mark.t === "stubble") {
    x.save();
    x.strokeStyle = "rgba(43, 28, 34, 0.56)";
    x.lineWidth = 0.01;
    const cx = dx;
    const cy = 0.335 + dy * 0.9;
    const ticks: [number, number, number][] = [
      [-0.078, -0.01, -0.2],
      [-0.042, 0.004, -0.08],
      [-0.01, 0.011, 0.02],
      [0.024, 0.009, 0.06],
      [0.056, 0.002, 0.14],
      [0.082, -0.012, 0.24],
      [-0.024, -0.016, 0.04],
      [0.026, -0.015, -0.05],
    ];
    for (const [tx, ty, ang] of ticks) {
      x.save();
      x.translate(cx + tx * comp, cy + ty);
      x.rotate(ang);
      x.beginPath();
      x.moveTo(0, -0.011);
      x.lineTo(0, 0.011);
      x.stroke();
      x.restore();
    }
    x.restore();
  }

  x.restore();
  return c;
}

const faceTexCache = new Map<string, THREE.Texture>();

export function faceTexCacheKey(
  face: Face,
  dx: number,
  dy: number,
  comp: number,
  skin: string,
  mark?: Mark
): string {
  return JSON.stringify([
    face.eyes,
    face.lid ?? 0,
    face.lowerLid ?? 0,
    Math.round((face.blink ?? 0) * 10),
    face.irisColor ?? "",
    face.eyelash ?? "",
    face.noseStyle ?? "",
    Boolean(face.cuteNose),
    face.browWeight ?? "",
    face.mouth,
    face.mouthScale ?? 1,
    face.mouthTilt ?? 0,
    face.mouthX ?? 0,
    face.mouthOpen ?? 1,
    face.talk
      ? [
          Math.round(face.talk.w * 100),
          Math.round(face.talk.h * 100),
          Math.round((face.talk.teeth ?? 0) * 20),
          Math.round((face.talk.tongue ?? 0) * 20),
          Math.round((face.talk.round ?? 0.45) * 20),
        ]
      : null,
    face.brows ?? null,
    face.eyesY ?? 0,
    face.blush ?? 0,
    Boolean(face.sweat),
    Boolean(face.starEyes),
    Boolean(face.shockShrink),
    Boolean(face.angerVein),
    Boolean(face.gloomShade),
    Boolean(face.eyeBags),
    Boolean(face.tears),
    Boolean(face.paleTerror),
    face.look ?? null,
    Math.round(dx * 50),
    Math.round(dy * 50),
    Math.round(comp * 50),
    skin,
    mark ?? null,
  ]);
}

export function faceTex(face: Face, dx: number, dy: number, comp: number, skin: string, mark?: Mark): THREE.Texture {
  const key = faceTexCacheKey(face, dx, dy, comp, skin, mark);
  const hit = faceTexCache.get(key);
  if (hit) return hit;

  // Keep cache bounded so memory stays tidy
  if (faceTexCache.size > 180) {
    const oldest = faceTexCache.keys().next().value;
    if (oldest) {
      faceTexCache.get(oldest)?.dispose();
      faceTexCache.delete(oldest);
    }
  }

  const t = new THREE.CanvasTexture(drawFace(face, dx, dy, comp, skin, mark));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  faceTexCache.set(key, t);
  return t;
}

export interface Lamp {
  pos: [number, number, number];
  color: string;
  strength: number;
  reach: number;
}

export interface SiteLight {
  color?: string;
  ambient?: string;
  skyColor?: string;
  groundColor?: string;
  fogColor?: string;
  fogDensity?: number;
  lightDir?: [number, number, number];
  lamps?: Lamp[];
}

export function applySiteLight(_obj: THREE.Object3D, _l?: SiteLight) {
  // Character PBR materials respond natively to Three.js scene lights and scene.fog.
}
