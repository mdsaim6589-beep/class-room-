// Cartoon Shorts Kit · Painted 3D Hand Props with Plum Ink Shells
// Retro Japanese flip phone with detailed inner D-Mail LCD, keypad, metallic outer sub-screen, camera lens, and open/closed states.
import * as THREE from "three";
import { paintMat, inkMat, INK } from "./paint";
import type { HeldPropKind, V3 } from "./skeleton";

const cache = new Map<string, THREE.Object3D>();
let lcdTexCache: THREE.CanvasTexture | null = null;
let keypadTexCache: THREE.CanvasTexture | null = null;
let outerSubTexCache: THREE.CanvasTexture | null = null;

function getLcdTex(): THREE.CanvasTexture {
  if (lcdTexCache) return lcdTexCache;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#8DF2C4";
  ctx.fillRect(0, 0, 128, 192);
  // Subtle top status bar
  ctx.fillStyle = "#2E6A56";
  ctx.fillRect(0, 0, 128, 26);
  // Signal bars + battery
  ctx.fillStyle = "#B8FCE0";
  for (let i = 0; i < 4; i++) ctx.fillRect(10 + i * 7, 18 - i * 3, 5, 4 + i * 3);
  ctx.fillRect(96, 8, 22, 10);
  // D-MAIL text & worldline readout
  ctx.fillStyle = "#183F33";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.fillText("D-MAIL", 64, 72);
  ctx.font = "700 18px 'JetBrains Mono', monospace";
  ctx.fillText("1.048596", 64, 112);
  ctx.fillStyle = "rgba(24, 63, 51, 0.25)";
  ctx.fillRect(16, 134, 96, 6);
  ctx.fillRect(24, 148, 80, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  lcdTexCache = t;
  return t;
}

function getKeypadTex(): THREE.CanvasTexture {
  if (keypadTexCache) return keypadTexCache;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#3E4554";
  ctx.fillRect(0, 0, 128, 192);
  // Silver D-pad navigation ring
  ctx.fillStyle = "#CBD4E2";
  ctx.beginPath();
  ctx.arc(64, 42, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5C6578";
  ctx.beginPath();
  ctx.arc(64, 42, 9, 0, Math.PI * 2);
  ctx.fill();
  // 3x4 numeric key buttons
  ctx.fillStyle = "#C3CCD9";
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillRect(14 + col * 36, 82 + r * 24, 28, 16);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  keypadTexCache = t;
  return t;
}

function getOuterSubTex(): THREE.CanvasTexture {
  if (outerSubTexCache) return outerSubTexCache;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1E2530";
  ctx.fillRect(0, 0, 128, 96);
  ctx.strokeStyle = "#8B95A6";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 120, 88);
  ctx.fillStyle = "#FFB964";
  ctx.font = "700 32px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("10:48", 64, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  outerSubTexCache = t;
  return t;
}

/** Retro Japanese flip phone (Okabe Rintarou).
 *  Local axes: +z = inner LCD screen & keypad face, -z = metallic outer cover (camera + sub-clock), +y = top hinge/lid.
 *  Origin = grip point where the hand holds the lower body. */
export function flipPhone(light: V3, closed = false): THREE.Object3D {
  const k = `flipPhone|${closed ? "C" : "O"}|${light.map((n) => Math.round(n * 20)).join(",")}`;
  const hit = cache.get(k);
  if (hit) return hit.clone();

  const g = new THREE.Group();
  const bodyMat = paintMat({ color: "#4D5566", roughness: 0.58, metalness: 0.2, envMapIntensity: 0.25, light });
  const silverMat = paintMat({ color: "#CBD3DF", roughness: 0.58, metalness: 0.2, envMapIntensity: 0.25, light });
  const darkPartMat = paintMat({ color: "#282028", roughness: 0.58, metalness: 0.2, envMapIntensity: 0.25, light });
  const inner = inkMat(INK, THREE.BackSide);

  const addBox = (parent: THREE.Object3D, w: number, h: number, d: number, pos: V3, mat: THREE.Material, T = 0.02) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(...pos);
    const o = new THREE.Mesh(new THREE.BoxGeometry(w + T * 2, h + T * 2, d + T * 2), inner);
    o.position.set(...pos);
    parent.add(o, m);
  };

  // Lower keypad half (held securely in palm)
  addBox(g, 0.138, 0.235, 0.052, [0, 0.02, 0], bodyMat);
  const keypad = new THREE.Mesh(
    new THREE.PlaneGeometry(0.104, 0.165),
    new THREE.MeshStandardMaterial({
      map: getKeypadTex(),
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.12,
    })
  );
  keypad.position.set(0, 0.015, 0.028);
  g.add(keypad);

  // Metallic cylindrical hinge
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.148, 12).rotateZ(Math.PI / 2), silverMat);
  hinge.position.set(0, 0.142, 0);
  const hingeInk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 12).rotateZ(Math.PI / 2), inner);
  hingeInk.position.copy(hinge.position);
  g.add(hingeInk, hinge);

  // Upper clamshell flip lid (open toward +z user face, OR folded neatly closed over the keypad)
  const lid = new THREE.Group();
  lid.position.set(0, 0.146, closed ? 0.024 : 0);
  lid.rotation.x = closed ? Math.PI - 0.06 : 0.28;
  addBox(lid, 0.138, 0.245, 0.044, [0, 0.122, 0], bodyMat);

  // Inner glowing D-MAIL LCD screen (+z)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.104, 0.162),
    new THREE.MeshBasicMaterial({ map: getLcdTex(), toneMapped: false })
  );
  screen.position.set(0, 0.125, 0.024);
  lid.add(screen);

  // Outer cover sub-display + silver camera lens (-z) — visible when held to ear or closed!
  const outerSub = new THREE.Mesh(
    new THREE.PlaneGeometry(0.088, 0.052),
    new THREE.MeshBasicMaterial({ map: getOuterSubTex(), toneMapped: false })
  );
  outerSub.position.set(0, 0.125, -0.024);
  outerSub.rotation.y = Math.PI;
  const camRing = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12).rotateX(Math.PI / 2), silverMat);
  camRing.position.set(0, 0.195, -0.023);
  const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 12).rotateX(Math.PI / 2), darkPartMat);
  camLens.position.set(0, 0.195, -0.024);
  lid.add(outerSub, camRing, camLens);

  // Stubby retro external antenna
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.115, 8), darkPartMat);
  ant.position.set(0.05, 0.295, -0.008);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), darkPartMat);
  tip.position.set(0.05, 0.352, -0.008);
  lid.add(ant, tip);

  g.add(lid);
  g.scale.setScalar(0.86);
  cache.set(k, g);
  return g.clone();
}

export function notebook(light: V3): THREE.Object3D {
  const k = `notebook|${light.map((n) => Math.round(n * 20)).join(",")}`;
  const hit = cache.get(k);
  if (hit) return hit.clone();

  const g = new THREE.Group();
  const cover = paintMat({ color: "#8C3B32", roughness: 0.9, metalness: 0.0, envMapIntensity: 0.12, light });
  const pages = paintMat({ color: "#FAF4E6", roughness: 0.94, metalness: 0.0, envMapIntensity: 0.08, light });
  const inner = inkMat(INK, THREE.BackSide);
  const T = 0.024;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.06), cover);
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.32 + T * 2, 0.42 + T * 2, 0.06 + T * 2), inner);
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.39, 0.048), pages);
  p.position.set(0.018, 0, 0);
  g.add(o, m, p);
  cache.set(k, g);
  return g.clone();
}

/** Retro Akihabara digital pager (Luka Urushibara — D-Mail timeline trigger!). */
export function pager(light: V3): THREE.Object3D {
  const k = `pager|${light.map((n) => Math.round(n * 20)).join(",")}`;
  const hit = cache.get(k);
  if (hit) return hit.clone();

  const g = new THREE.Group();
  const bodyMat = paintMat({ color: "#323A4A", roughness: 0.58, metalness: 0.2, envMapIntensity: 0.25, light });
  const inner = inkMat(INK, THREE.BackSide);
  const T = 0.02;

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.155, 0.068), bodyMat);
  const boxInk = new THREE.Mesh(new THREE.BoxGeometry(0.24 + T * 2, 0.155 + T * 2, 0.068 + T * 2), inner);
  g.add(boxInk, box);

  const scr = new THREE.Mesh(
    new THREE.PlaneGeometry(0.185, 0.072),
    new THREE.MeshBasicMaterial({ color: "#B8E8AE", toneMapped: false })
  );
  scr.position.set(0, 0.022, 0.036);
  g.add(scr);

  const btnMat = new THREE.MeshBasicMaterial({ color: "#E27D60", toneMapped: false });
  for (const bx of [-0.055, 0, 0.055]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, 0.01), btnMat);
    b.position.set(bx, -0.044, 0.036);
    g.add(b);
  }

  g.scale.setScalar(0.95);
  cache.set(k, g);
  return g.clone();
}

/** Bright cyan-glowing messaging flip phone (Moeka Kiryu — glued to her phone screen!). */
export function glowPhone(light: V3): THREE.Object3D {
  const base = flipPhone(light, false);
  // Add bright emissive screen glow panel in front of LCD so her texting focus reads instantly!
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.115, 0.175),
    new THREE.MeshBasicMaterial({ color: "#C8F5FF", toneMapped: false })
  );
  glow.position.set(0, 0.255, 0.055);
  glow.rotation.x = 0.28;
  base.add(glow);
  return base;
}

/** Compact matte-black suppressed tactical SMG/carbine (SERN Rounders — Scene 4A raid!). */
export function suppressedSmg(light: V3): THREE.Object3D {
  const k = `smg|${light.map((n) => Math.round(n * 20)).join(",")}`;
  const hit = cache.get(k);
  if (hit) return hit.clone();

  const g = new THREE.Group();
  const metal = paintMat({ color: "#2C303C", roughness: 0.58, metalness: 0.2, envMapIntensity: 0.25, light });
  const gripMat = paintMat({ color: "#1B1D24", roughness: 0.72, metalness: 0.1, envMapIntensity: 0.18, light });
  const inner = inkMat(INK, THREE.BackSide);
  const T = 0.019;

  const addPart = (geo: THREE.BufferGeometry, geoInk: THREE.BufferGeometry, pos: V3, mat: THREE.Material, rot?: V3) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    const o = new THREE.Mesh(geoInk, inner);
    o.position.set(...pos);
    if (rot) {
      m.rotation.set(...rot);
      o.rotation.set(...rot);
    }
    g.add(o, m);
  };

  // Main upper receiver pointing along +z
  addPart(new THREE.BoxGeometry(0.088, 0.125, 0.44), new THREE.BoxGeometry(0.088 + T * 2, 0.125 + T * 2, 0.44 + T * 2), [0, 0.08, 0.14], metal);
  // Cylindrical matte-black suppressor extending forward (+z)
  addPart(
    new THREE.CylinderGeometry(0.032, 0.032, 0.34, 12).rotateX(Math.PI / 2),
    new THREE.CylinderGeometry(0.032 + T, 0.032 + T, 0.34 + T * 2, 12).rotateX(Math.PI / 2),
    [0, 0.095, 0.51],
    gripMat
  );
  // Rear pistol grip (origin = hand grip!)
  addPart(new THREE.BoxGeometry(0.068, 0.16, 0.082), new THREE.BoxGeometry(0.068 + T * 2, 0.16 + T * 2, 0.082 + T * 2), [0, -0.02, 0], gripMat, [-0.22, 0, 0]);
  // Vertical box magazine
  addPart(new THREE.BoxGeometry(0.056, 0.22, 0.072), new THREE.BoxGeometry(0.056 + T * 2, 0.22 + T * 2, 0.072 + T * 2), [0, -0.06, 0.2], gripMat, [0.14, 0, 0]);
  // Compact reflex optic sight on top rail
  addPart(new THREE.BoxGeometry(0.062, 0.058, 0.11), new THREE.BoxGeometry(0.062 + T * 2, 0.058 + T * 2, 0.11 + T * 2), [0, 0.17, 0.13], metal);

  g.scale.setScalar(0.92);
  cache.set(k, g);
  return g.clone();
}

/** White classroom chalk stick held between teacher's gloved fingers while writing on the chalkboard. */
export function chalk(light: V3): THREE.Object3D {
  const k = `chalk|${light.map((n) => Math.round(n * 20)).join(",")}`;
  const hit = cache.get(k);
  if (hit) return hit.clone();

  const g = new THREE.Group();
  const chalkMat = paintMat({ color: "#FAF8F0", roughness: 0.94, metalness: 0.0, envMapIntensity: 0.08, light });
  const tipMat = new THREE.MeshBasicMaterial({ color: "#FFFFFF" });
  const inner = inkMat(INK, THREE.BackSide);
  const r = 0.022;
  const len = 0.22;
  const T = 0.011;

  // Oriented along +Z (extending out from fingertips toward the chalkboard)
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, len, 10).rotateX(Math.PI / 2), chalkMat);
  stick.position.set(0, 0, len * 0.32);
  const outline = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.85 + T, r + T, len + T * 1.5, 10).rotateX(Math.PI / 2),
    inner
  );
  outline.position.set(0, 0, len * 0.32);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(r * 0.9, 8, 8), tipMat);
  tip.position.set(0, 0, len * 0.82);

  g.add(outline, stick, tip);
  cache.set(k, g);
  return g.clone();
}

export function makeHeldProp(kind: HeldPropKind, light: V3, closed = false): THREE.Object3D {
  if (kind === "flipPhone") return flipPhone(light, closed);
  if (kind === "pager") return pager(light);
  if (kind === "glowPhone") return glowPhone(light);
  if (kind === "suppressedSmg") return suppressedSmg(light);
  if (kind === "chalk") return chalk(light);
  return notebook(light);
}

