import * as THREE from 'three';
import {
  getBangladeshiHair,
  getBangladeshiSkin,
  getStudentGender,
} from '../anime/oakridgeCast';
import { Archetype, EnvironmentMode, Gender, HairStyle, Student } from '../types/classroom';
import {
  getFacultyWalkPose,
  getStudentCoord,
  ROOM_BOUNDS,
} from '../utils/classroomCoords';
import {
  CharacterBodyProfile,
  getFacultyBodyProfile,
  getStudentBodyProfile,
} from './characterProfiles';
import { clamp, hash, hit, idle, INK_HEX, makeCanvas, periodicHit, wobble } from './ricksAnim';
import {
  evaluateStudentGesture,
  PuppetFace,
  StudentActivityKind,
} from './studentActivities';

export interface SculptedHeadRig {
  headPivot: THREE.Group;
  headMesh: THREE.Mesh;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouthMesh: THREE.Mesh;
  mouthTextures: Record<PuppetFace, THREE.CanvasTexture>;
  activeFace: PuppetFace;
  baseBrowY: number;
}

export interface ArticulatedStudentHandle {
  id: string;
  student: Student;
  gender: Gender;
  profile: CharacterBodyProfile;
  root: THREE.Group;
  torsoPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  headRig: SculptedHeadRig;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  leftHandMesh: THREE.Mesh;
  rightArmPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  rightHandMesh: THREE.Mesh;
  penMesh: THREE.Mesh;
  cueSprite: THREE.Sprite;
  cueType: 'zzz' | 'think' | 'laugh' | 'none';
  selectRing: THREE.Mesh;
  phase: number;
  bodyH: number;
  baseTorsoY: number;
  currentActivity: StudentActivityKind;
}

export interface ArticulatedFacultyHandle {
  id: 'joj' | 'thiory';
  profile: CharacterBodyProfile;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  headRig: SculptedHeadRig;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  leftHandMesh: THREE.Mesh;
  rightArmPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  rightHandMesh: THREE.Mesh;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  leftAnklePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  rightAnklePivot: THREE.Group;
  selectRing: THREE.Mesh;
}

const ALL_FACES: PuppetFace[] = [
  'calm',
  'thinking',
  'talking',
  'grin',
  'laugh',
  'sleeping',
  'angry',
  'shock',
  'smug',
];

function houseColorHex(archetype: Archetype): string {
  switch (archetype) {
    case 'good':
      return '#1D644B';
    case 'funny':
      return '#C47218';
    case 'quiet':
      return '#2E5C85';
    case 'brilliant':
      return '#982E2B';
  }
}

/**
 * Generates a subtle glossy anisotropic hair-strand texture (Blender stylized hair sheen).
 */
let _hairStrandBump: THREE.CanvasTexture | null = null;
function getHairStrandBump(): THREE.CanvasTexture {
  if (!_hairStrandBump) {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 4) {
      const lum = Math.floor(110 + hash(x * 7.3) * 55);
      g.fillStyle = `rgb(${lum},${lum},${lum})`;
      g.fillRect(x, 0, 3, 256);
    }
    // Bright horizontal hair-sheen band across crown
    const grad = g.createLinearGradient(0, 56, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 56, 256, 72);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    _hairStrandBump = tex;
  }
  return _hairStrandBump;
}

/**
 * Generates a painted multi-tone skin texture with warm cheeks & subtle lower-jaw shading
 * for Blender-like stylized 3D heads.
 */
function createFaceSkinTexture(skinHex: string, cheekFullness: number): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = skinHex;
  g.fillRect(0, 0, 256, 256);

  // Subtle warm subsurface lower-face tint
  const grad = g.createLinearGradient(0, 110, 0, 256);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(145, 76, 56, 0.22)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  // Soft rosy painted blush on front cheeks (SphereGeometry UV: front +Z is u=0.25 -> x=64? Wait:
  // we rotate head sphere so u=0.5 faces +Z, meaning front center is x=128!)
  const blushAlpha = 0.20 + cheekFullness * 0.22;
  for (const dx of [-34, 34]) {
    const rg = g.createRadialGradient(128 + dx, 142, 3, 128 + dx, 142, 24);
    rg.addColorStop(0, `rgba(236, 122, 118, ${blushAlpha})`);
    rg.addColorStop(1, 'rgba(236, 122, 118, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(128 + dx, 142, 24, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates crisp 2D mouth expression textures applied onto a contoured 3D mouth surface.
 */
let _mouthCache: Record<PuppetFace, THREE.CanvasTexture> | null = null;
function getMouthTextures(): Record<PuppetFace, THREE.CanvasTexture> {
  if (_mouthCache) return _mouthCache;
  const out = {} as Record<PuppetFace, THREE.CanvasTexture>;

  for (const face of ALL_FACES) {
    const [c, g] = makeCanvas(128, 84);
    const cx = 64;
    const cy = 42;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    if (face === 'laugh') {
      // Big joyful laughing open mouth with teeth & warm tongue
      g.fillStyle = '#6D242E';
      g.beginPath();
      g.ellipse(cx, cy + 2, 34, 24, 0, 0, Math.PI);
      g.closePath();
      g.fill();
      g.fillStyle = '#FFFDF9';
      g.fillRect(cx - 28, cy + 2, 56, 8);
      g.fillStyle = '#DF6D77';
      g.beginPath();
      g.ellipse(cx, cy + 18, 16, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK_HEX;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx - 35, cy + 2);
      g.lineTo(cx + 35, cy + 2);
      g.stroke();
      g.beginPath();
      g.ellipse(cx, cy + 2, 34, 24, 0, 0, Math.PI);
      g.stroke();
    } else if (face === 'grin') {
      g.fillStyle = '#FFFDF9';
      g.beginPath();
      g.ellipse(cx, cy, 28, 16, 0, 0, Math.PI);
      g.closePath();
      g.fill();
      g.strokeStyle = INK_HEX;
      g.lineWidth = 5;
      g.stroke();
    } else if (face === 'talking') {
      g.fillStyle = '#752934';
      g.beginPath();
      g.ellipse(cx, cy + 2, 20, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFDF9';
      g.fillRect(cx - 14, cy - 10, 28, 6);
      g.strokeStyle = INK_HEX;
      g.lineWidth = 5;
      g.stroke();
    } else if (face === 'sleeping') {
      g.fillStyle = '#843841';
      g.beginPath();
      g.ellipse(cx + 4, cy + 2, 9, 11, 0.1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK_HEX;
      g.lineWidth = 4.5;
      g.stroke();
    } else if (face === 'shock') {
      g.fillStyle = '#5E2029';
      g.beginPath();
      g.ellipse(cx, cy + 2, 14, 19, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK_HEX;
      g.lineWidth = 5;
      g.stroke();
    } else if (face === 'angry') {
      g.strokeStyle = INK_HEX;
      g.lineWidth = 6.5;
      g.beginPath();
      g.moveTo(cx - 24, cy + 8);
      g.quadraticCurveTo(cx, cy - 6, cx + 24, cy + 8);
      g.stroke();
    } else if (face === 'thinking') {
      g.strokeStyle = INK_HEX;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx - 14, cy + 4);
      g.quadraticCurveTo(cx + 4, cy - 2, cx + 20, cy + 2);
      g.stroke();
    } else if (face === 'smug') {
      g.strokeStyle = INK_HEX;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx - 20, cy + 4);
      g.quadraticCurveTo(cx + 4, cy + 7, cx + 24, cy - 6);
      g.stroke();
    } else {
      // Calm warm smile
      g.strokeStyle = INK_HEX;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx - 18, cy);
      g.quadraticCurveTo(cx, cy + 12, cx + 18, cy);
      g.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    out[face] = tex;
  }

  _mouthCache = out;
  return out;
}

/**
 * Floating hand-drawn comic cue textures ('zzz' for sleepers, 'think' for thinkers, 'laugh' for laughs).
 */
let _cueCache: Record<'zzz' | 'think' | 'laugh', THREE.CanvasTexture> | null = null;
function getCueTexture(kind: 'zzz' | 'think' | 'laugh'): THREE.CanvasTexture {
  if (!_cueCache) {
    const makeCue = (draw: (g: CanvasRenderingContext2D) => void) => {
      const [c, g] = makeCanvas(192, 128);
      draw(g);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    _cueCache = {
      zzz: makeCue((g) => {
        g.font = 'bold 46px Georgia, serif';
        g.strokeStyle = INK_HEX;
        g.lineWidth = 8;
        g.fillStyle = '#FFE89E';
        g.strokeText('Z', 30, 96);
        g.fillText('Z', 30, 96);
        g.font = 'bold 54px Georgia, serif';
        g.strokeText('z', 78, 74);
        g.fillText('z', 78, 74);
        g.font = 'bold 38px Georgia, serif';
        g.strokeText('z', 126, 48);
        g.fillText('z', 126, 48);
      }),
      think: makeCue((g) => {
        g.fillStyle = '#FFFDF5';
        g.strokeStyle = INK_HEX;
        g.lineWidth = 6;
        g.beginPath();
        g.ellipse(104, 52, 44, 28, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(54, 88, 9, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(38, 108, 5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#2B567A';
        g.font = 'bold 38px Georgia, serif';
        g.textAlign = 'center';
        g.fillText('?', 104, 65);
      }),
      laugh: makeCue((g) => {
        g.font = 'bold 40px Georgia, serif';
        g.strokeStyle = INK_HEX;
        g.lineWidth = 7;
        g.fillStyle = '#FFF1B8';
        g.strokeText('Ha!', 46, 76);
        g.fillText('Ha!', 46, 76);
      }),
    };
  }
  return _cueCache[kind];
}

/**
 * Builds a single curved Blender-style sculpted hair lock using CatmullRomCurve3 + TubeGeometry.
 */
function buildHairLock(
  pts: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  castShadow: boolean,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, 12, radius, 8, false);
  // Gently taper the tip of each strand so locks feel organic & sculpted like Blender curve hair!
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const cPt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / 9);
    const t = ring / 12;
    const taper = t > 0.55 ? 1 - ((t - 0.55) / 0.45) * 0.72 : 0.72 + t * 0.5;
    curve.getPointAt(clamp(t, 0, 1), cPt);
    v.fromBufferAttribute(pos, i).sub(cPt).multiplyScalar(taper).add(cPt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds premium multi-strand Blender-like 3D sculpted hair around the head volume.
 */
function buildPremiumHair(
  headGroup: THREE.Group,
  style: HairStyle | 'joj' | 'thiory',
  gender: Gender,
  hairColorHex: string,
  ribbonColorHex: string,
  rx: number,
  ry: number,
  rz: number,
  castShadow: boolean,
) {
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColorHex,
    bumpMap: getHairStrandBump(),
    bumpScale: 0.012,
    roughness: 0.76,
    metalness: 0.02,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: '#C7CFD9',
    bumpMap: getHairStrandBump(),
    bumpScale: 0.008,
    roughness: 0.68,
    metalness: 0.05,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: ribbonColorHex,
    roughness: 0.58,
    metalness: 0.02,
  });

  // Base sculpted crown cap covering back & top cleanly (angled back so forehead & 3D eyebrows show clearly!)
  const crownGeo = new THREE.SphereGeometry(1, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const crown = new THREE.Mesh(crownGeo, hairMat);
  crown.scale.set(rx * 1.07, ry * 1.07, rz * 1.08);
  crown.position.set(0, ry * 0.14, -rz * 0.14);
  crown.rotation.x = -0.34;
  crown.castShadow = castShadow;
  headGroup.add(crown);

  // Back skull hair volume so hair never looks thin from behind
  const backCap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 14), hairMat);
  backCap.scale.set(rx * 1.04, ry * 0.94, rz * 0.88);
  backCap.position.set(0, 0, -rz * 0.28);
  backCap.castShadow = castShadow;
  headGroup.add(backCap);

  if (style === 'buzz') {
    // Crisp sculpted tapered buzz fade with subtle front hairline edge
    const edge = buildHairLock(
      [
        [-rx * 0.85, ry * 0.36, rz * 0.38],
        [0, ry * 0.54, rz * 0.72],
        [rx * 0.85, ry * 0.36, rz * 0.38],
      ],
      rx * 0.14,
      hairMat,
      castShadow,
    );
    headGroup.add(edge);
    return;
  }

  if (style === 'joj') {
    // Distinguished side-parted swept gentleman's hair + silver temple streaks + neat mustache
    for (const [x0, y0, z0, x1, y1, z1] of [
      [-rx * 0.72, ry * 0.78, rz * 0.25, rx * 0.78, ry * 0.62, rz * 0.56],
      [-rx * 0.52, ry * 0.92, rz * 0.12, rx * 0.86, ry * 0.54, rz * 0.38],
      [-rx * 0.86, ry * 0.52, rz * 0.42, -rx * 0.94, ry * 0.05, rz * 0.15],
    ]) {
      headGroup.add(
        buildHairLock(
          [
            [x0, y0, z0],
            [(x0 + x1) * 0.5, Math.max(y0, y1) + ry * 0.16, (z0 + z1) * 0.5 + rz * 0.18],
            [x1, y1, z1],
          ],
          rx * 0.20,
          hairMat,
          castShadow,
        ),
      );
    }
    // Distinguished silver temple sideburns
    for (const sx of [-1, 1]) {
      const temple = new THREE.Mesh(new THREE.CapsuleGeometry(rx * 0.12, ry * 0.38, 4, 8), silverMat);
      temple.position.set(sx * rx * 0.96, ry * 0.08, rz * 0.12);
      temple.rotation.z = sx * 0.12;
      headGroup.add(temple);
    }
    // Distinguished trimmed gentleman mustache
    const stache = buildHairLock(
      [
        [-rx * 0.36, -ry * 0.25, rz * 0.92],
        [0, -ry * 0.20, rz * 1.04],
        [rx * 0.36, -ry * 0.25, rz * 0.92],
      ],
      rx * 0.085,
      hairMat,
      false,
    );
    headGroup.add(stache);
    return;
  }

  if (style === 'thiory') {
    // Dramatic windswept professor hair with energetic front wave locks
    const locks: Array<Array<[number, number, number]>> = [
      [
        [-rx * 0.55, ry * 0.85, rz * 0.15],
        [-rx * 0.15, ry * 1.15, rz * 0.45],
        [rx * 0.65, ry * 0.82, rz * 0.52],
      ],
      [
        [rx * 0.20, ry * 0.96, rz * 0.10],
        [rx * 0.72, ry * 1.06, rz * 0.34],
        [rx * 0.98, ry * 0.45, rz * 0.28],
      ],
      [
        [-rx * 0.75, ry * 0.74, rz * 0.20],
        [-rx * 0.96, ry * 0.58, rz * 0.35],
        [-rx * 1.02, ry * 0.06, rz * 0.18],
      ],
      // Stray dramatic forehead tuft (strictly above eyebrows)
      [
        [-rx * 0.26, ry * 0.96, rz * 0.42],
        [rx * 0.08, ry * 0.88, rz * 0.78],
        [rx * 0.44, ry * 0.72, rz * 0.68],
      ],
    ];
    for (const pts of locks) {
      headGroup.add(buildHairLock(pts, rx * 0.20, hairMat, castShadow));
    }
    return;
  }

  if (gender === 'female') {
    // Side-parted sculpted forehead bangs framing cleanly ABOVE 3D eyebrows
    const bangLeft = buildHairLock(
      [
        [-rx * 0.24, ry * 0.98, rz * 0.36],
        [-rx * 0.72, ry * 0.80, rz * 0.62],
        [-rx * 1.02, ry * 0.16, rz * 0.36],
      ],
      rx * 0.21,
      hairMat,
      castShadow,
    );
    const bangRight = buildHairLock(
      [
        [-rx * 0.18, ry * 1.00, rz * 0.40],
        [rx * 0.48, ry * 0.86, rz * 0.68],
        [rx * 1.00, ry * 0.18, rz * 0.38],
      ],
      rx * 0.22,
      hairMat,
      castShadow,
    );
    headGroup.add(bangLeft, bangRight);

    if (style === 'bun') {
      // Sculpted high braided top bun + silk ribbon wrap
      const bun = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.48, 16, 14), hairMat);
      bun.position.set(0, ry * 1.12, -rz * 0.32);
      bun.castShadow = castShadow;
      headGroup.add(bun);
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(rx * 0.42, rx * 0.09, 8, 20), ribbonMat);
      wrap.position.set(0, ry * 0.94, -rz * 0.26);
      wrap.rotation.x = Math.PI * 0.44;
      headGroup.add(wrap);
    } else if (style === 'ponytail') {
      // Sculpted ribbon bow + flowing curved multi-strand ponytail
      const tie = new THREE.Mesh(new THREE.TorusGeometry(rx * 0.24, rx * 0.08, 8, 16), ribbonMat);
      tie.position.set(0, ry * 0.32, -rz * 0.96);
      headGroup.add(tie);
      for (const sx of [-0.14, 0, 0.14]) {
        headGroup.add(
          buildHairLock(
            [
              [sx * rx, ry * 0.30, -rz * 0.98],
              [sx * rx * 1.6, -ry * 0.18, -rz * 1.24],
              [sx * rx * 1.2, -ry * 1.08, -rz * 0.92],
            ],
            rx * 0.24,
            hairMat,
            castShadow,
          ),
        );
      }
    } else if (style === 'bob') {
      // Glossy inward-curved chin-length bob locks all around back & sides
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * 0.22 + (i / 5) * Math.PI * 0.56; // Back & sides arc
        for (const side of [-1, 1]) {
          const ang = side * a;
          const x = Math.sin(ang) * rx * 1.05;
          const z = -Math.cos(ang) * rz * 1.02;
          headGroup.add(
            buildHairLock(
              [
                [x * 0.75, ry * 0.65, z * 0.75],
                [x * 1.12, -ry * 0.15, z * 1.08],
                [x * 0.88, -ry * 0.78, z * 0.88],
              ],
              rx * 0.25,
              hairMat,
              castShadow,
            ),
          );
        }
      }
    } else {
      // Long flowing layered hair curtain cascading past shoulders!
      for (let i = -2; i <= 2; i++) {
        const x = i * rx * 0.42;
        const zBack = -rz * (0.98 - Math.abs(i) * 0.14);
        headGroup.add(
          buildHairLock(
            [
              [x * 0.78, ry * 0.68, zBack * 0.75],
              [x * 1.08, -ry * 0.22, zBack * 1.08],
              [x * 1.02, -ry * 1.35, zBack * 0.96],
            ],
            rx * 0.27,
            hairMat,
            castShadow,
          ),
        );
      }
      // Side framing locks tucking softly beside cheeks
      for (const sx of [-1, 1]) {
        headGroup.add(
          buildHairLock(
            [
              [sx * rx * 0.85, ry * 0.55, rz * 0.25],
              [sx * rx * 1.06, -ry * 0.25, rz * 0.18],
              [sx * rx * 0.92, -ry * 1.08, -rz * 0.06],
            ],
            rx * 0.21,
            hairMat,
            castShadow,
          ),
        );
      }
    }
    return;
  }

  // --- PREMIUM BOYS' 3D SCULPTED HAIRSTYLES ---
  if (style === 'spiky') {
    // Swept textured crown + dynamic sculpted locks above hairline
    const spikeDirs: Array<[number, number, number]> = [
      [-0.68, 1.24, 0.32],
      [-0.28, 1.38, 0.44],
      [0.14, 1.40, 0.34],
      [0.54, 1.28, 0.38],
      [-0.82, 0.98, -0.10],
      [0.82, 0.98, -0.10],
      [0.0, 1.26, -0.42],
    ];
    for (const [dx, dy, dz] of spikeDirs) {
      headGroup.add(
        buildHairLock(
          [
            [dx * rx * 0.30, ry * 0.72, dz * rz * 0.28],
            [dx * rx * 0.70, dy * ry * 0.80, dz * rz * 0.62],
            [dx * rx * 1.06, dy * ry, dz * rz * 0.88],
          ],
          rx * 0.20,
          hairMat,
          castShadow,
        ),
      );
    }
  } else if (style === 'curly') {
    // Plush sculpted matte-textured curly crown (nested organic volume instead of loose bubbles!)
    const curlyCore = new THREE.Mesh(new THREE.SphereGeometry(rx * 1.06, 18, 14), hairMat);
    curlyCore.scale.set(1.06, 0.92, 1.04);
    curlyCore.position.set(0, ry * 0.42, -rz * 0.14);
    curlyCore.castShadow = castShadow;
    headGroup.add(curlyCore);

    const curlPts: Array<[number, number, number, number]> = [
      [-0.68, 0.74, 0.32, 0.34],
      [-0.26, 0.90, 0.44, 0.36],
      [0.24, 0.90, 0.44, 0.36],
      [0.68, 0.74, 0.32, 0.34],
      [-0.92, 0.44, 0.04, 0.33],
      [0.92, 0.44, 0.04, 0.33],
      [-0.56, 1.06, -0.06, 0.38],
      [0.0, 1.12, -0.12, 0.40],
      [0.56, 1.06, -0.06, 0.38],
      [-0.64, 0.76, -0.62, 0.36],
      [0.0, 0.80, -0.74, 0.38],
      [0.64, 0.76, -0.62, 0.36],
      [-0.78, 0.32, -0.58, 0.32],
      [0.78, 0.32, -0.58, 0.32],
    ];
    for (const [cx, cy, cz, cr] of curlPts) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(rx * cr, 1), hairMat);
      puff.position.set(cx * rx, cy * ry, cz * rz);
      puff.rotation.set(cx * 2.1, cy * 1.7, cz * 1.3);
      puff.castShadow = castShadow;
      headGroup.add(puff);
    }
  } else {
    // Stylish layered parted / wavy / neat boy hair with swept forehead pompadour & side locks
    const sideLocks: Array<Array<[number, number, number]>> = [
      // Swept main front wave
      [
        [-rx * 0.65, ry * 0.80, rz * 0.30],
        [-rx * 0.05, ry * 1.04, rz * 0.68],
        [rx * 0.74, ry * 0.68, rz * 0.62],
      ],
      // Secondary crown wave
      [
        [-rx * 0.42, ry * 0.96, rz * 0.02],
        [rx * 0.18, ry * 1.10, rz * 0.32],
        [rx * 0.88, ry * 0.58, rz * 0.36],
      ],
      // Left fringe taper
      [
        [-rx * 0.68, ry * 0.76, rz * 0.34],
        [-rx * 0.92, ry * 0.54, rz * 0.48],
        [-rx * 1.00, ry * 0.10, rz * 0.20],
      ],
      // Right temple taper
      [
        [rx * 0.72, ry * 0.72, rz * 0.30],
        [rx * 0.94, ry * 0.48, rz * 0.40],
        [rx * 1.00, ry * 0.08, rz * 0.18],
      ],
    ];
    for (const pts of sideLocks) {
      headGroup.add(buildHairLock(pts, rx * 0.22, hairMat, castShadow));
    }
  }
}

/**
 * Builds a true Blender-like sculpted 3D character head with:
 * - Real-life face shape & cheek fullness
 * - 3D sculpted nose & ears
 * - Detailed 3D glossy eyeballs + animated blinking/squinting eyelids
 * - Detailed 3D articulated eyebrows
 * - Swappable expressive mouth
 * - Premium multi-strand 3D sculpted hair
 * - Optional sculpted 3D glasses
 */
function buildSculptedHead(opts: {
  skinHex: string;
  hairHex: string;
  hairStyle: HairStyle | 'joj' | 'thiory';
  gender: Gender;
  profile: CharacterBodyProfile;
  glasses?: boolean;
  glassStyle?: 'rect' | 'round';
  ribbonColor: string;
  baseRadius: number;
  castShadow: boolean;
}): SculptedHeadRig {
  const { profile, baseRadius } = opts;
  const rx = baseRadius * profile.headWidthScale;
  const ry = baseRadius * 1.08 * profile.headHeightScale;
  const rz = baseRadius * 1.02;

  const headPivot = new THREE.Group();

  const skinTex = createFaceSkinTexture(opts.skinHex, profile.cheekFullness);
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skinTex,
    roughness: 0.66,
    metalness: 0.0,
  });
  const solidSkinMat = new THREE.MeshStandardMaterial({
    color: opts.skinHex,
    roughness: 0.66,
  });

  // 1. Main Sculpted Cranium/Face Volume (rotated so UV u=0.5 faces +Z front)
  const headGeo = new THREE.SphereGeometry(1, 24, 18);
  headGeo.rotateY(-Math.PI / 2);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.scale.set(rx, ry, rz);
  headMesh.castShadow = opts.castShadow;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Sculpted cheeks for chubby/round real-life face variation
  if (profile.cheekFullness > 0.26) {
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.42, 12, 10), solidSkinMat);
      cheek.position.set(sx * rx * 0.56, -ry * 0.24, rz * 0.58);
      cheek.scale.set(1.05, 0.85, 0.72);
      headPivot.add(cheek);
    }
  }

  // Sculpted jawline contour for square-jawed characters
  if (profile.faceShape === 'square') {
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(rx * 1.38, ry * 0.52, rz * 0.92), solidSkinMat);
    jaw.position.set(0, -ry * 0.44, rz * 0.16);
    headPivot.add(jaw);
  }

  // 2. Sculpted 3D Ears (outer + subtle inner shell)
  const innerEarMat = new THREE.MeshStandardMaterial({ color: '#B57B63', roughness: 0.78 });
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.22, 10, 8), solidSkinMat);
    ear.scale.set(0.48, 1.05, 0.72);
    ear.position.set(sx * rx * 0.96, -ry * 0.02, -rz * 0.04);
    headPivot.add(ear);
    const dimple = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.11, 8, 6), innerEarMat);
    dimple.scale.set(0.35, 0.85, 0.55);
    dimple.position.set(sx * rx * 1.0, -ry * 0.02, rz * 0.01);
    headPivot.add(dimple);
  }

  // 3. Sculpted 3D Nose varied per character
  const nose = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.14, 10, 8), solidSkinMat);
  if (profile.noseStyle === 'button') {
    nose.scale.set(0.92, 0.82, 0.95);
    nose.position.set(0, -ry * 0.07, rz * 0.98);
  } else if (profile.noseStyle === 'wide') {
    nose.scale.set(1.38, 0.92, 0.95);
    nose.position.set(0, -ry * 0.08, rz * 0.98);
  } else if (profile.noseStyle === 'prominent') {
    nose.scale.set(0.88, 1.42, 1.32);
    nose.position.set(0, -ry * 0.06, rz * 1.02);
  } else {
    nose.scale.set(0.86, 1.12, 1.08);
    nose.position.set(0, -ry * 0.07, rz * 1.00);
  }
  headPivot.add(nose);

  // 4. Detailed 3D Glossy Eyeballs + Irises + Catchlights + Articulated Blinking Eyelids
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.14, metalness: 0.02 });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#2F1D14', roughness: 0.18 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#0E0B0C', roughness: 0.1 });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const lashMat = new THREE.MeshStandardMaterial({ color: INK_HEX, roughness: 0.6 });

  const eyeR = rx * 0.195;
  const eyeX = rx * 0.36;
  const eyeY = ry * 0.11;
  const eyeZ = rz * 0.84;

  const makeEye = (sx: -1 | 1): THREE.Mesh => {
    const g = new THREE.Group();
    g.position.set(sx * eyeX, eyeY, eyeZ);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 14, 12), scleraMat);
    sclera.scale.set(0.95, 1.08, 0.68);
    g.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.56, 12, 10), irisMat);
    iris.scale.set(1, 1.06, 0.45);
    iris.position.set(0, -eyeR * 0.04, eyeR * 0.56);
    g.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.32, 10, 8), pupilMat);
    pupil.scale.set(1, 1.05, 0.35);
    pupil.position.set(0, -eyeR * 0.04, eyeR * 0.72);
    g.add(pupil);

    // Glossy white catchlight dot
    const catchDot = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.14, 6, 6), catchMat);
    catchDot.position.set(-eyeR * 0.18, eyeR * 0.18, eyeR * 0.80);
    g.add(catchDot);

    // Articulated upper eyelid hemisphere rotating around X to blink/close cleanly!
    const lidGeo = new THREE.SphereGeometry(eyeR * 1.12, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const lid = new THREE.Mesh(lidGeo, solidSkinMat);
    lid.scale.set(0.98, 1.12, 0.78);
    lid.rotation.x = -0.78; // Open position (rotates forward to +0.25 when closed!)
    // Dark lash rim along eyelid front edge
    const lash = new THREE.Mesh(
      new THREE.TorusGeometry(eyeR * 1.06, eyeR * 0.11, 6, 14, Math.PI),
      lashMat,
    );
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    g.add(lid);

    headPivot.add(g);
    return lid;
  };

  const leftLid = makeEye(-1);
  const rightLid = makeEye(1);

  // 5. Detailed Sculpted 3D Articulated Eyebrows (crisp curved 3D ridges that furrow, arch, and lift!)
  const browMat = new THREE.MeshStandardMaterial({
    color: opts.hairHex,
    roughness: 0.78,
  });
  const baseBrowY = eyeY + eyeR * 1.56;
  const browThickness = rx * 0.068 * profile.browThickness;

  const makeBrow = (sx: -1 | 1): THREE.Mesh => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-sx * rx * 0.20, -ry * 0.02, 0.002),
      new THREE.Vector3(0, ry * 0.06, rz * 0.05),
      new THREE.Vector3(sx * rx * 0.23, -ry * 0.03, -rz * 0.02),
    ]);
    const brow = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, browThickness, 7, false), browMat);
    brow.position.set(sx * eyeX, baseBrowY, eyeZ + eyeR * 0.62);
    headPivot.add(brow);
    return brow;
  };

  const leftBrow = makeBrow(-1);
  const rightBrow = makeBrow(1);

  // 6. Contoured Expressive Mouth (cleanly curved on lower front face — zero Z-fighting!)
  const mouthTextures = getMouthTextures();
  const mouthGeo = new THREE.PlaneGeometry(rx * 0.72, ry * 0.42, 6, 1);
  // Gently bend plane vertices around front jaw cylinder so mouth hugs the 3D face contour
  const mPos = mouthGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const bendZ = -Math.pow(x / (rx * 0.72), 2) * rz * 0.16;
    mPos.setZ(i, bendZ);
  }
  mouthGeo.computeVertexNormals();
  const mouthMat = new THREE.MeshBasicMaterial({
    map: mouthTextures.calm,
    transparent: true,
    depthWrite: false,
  });
  const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
  mouthMesh.position.set(0, -ry * 0.36, rz * 0.94);
  headPivot.add(mouthMesh);

  // 7. Optional Sculpted 3D Glasses (metallic/tortoiseshell frames + bridge + temples)
  if (opts.glasses) {
    const frameMat = new THREE.MeshStandardMaterial({
      color: opts.glassStyle === 'round' ? '#5E391B' : '#232730',
      roughness: 0.28,
      metalness: 0.62,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: '#E6F4FA',
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
    });
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(eyeR * 1.38, eyeR * 0.13, 8, opts.glassStyle === 'round' ? 20 : 4),
        frameMat,
      );
      if (opts.glassStyle !== 'round') ring.rotation.z = Math.PI / 4;
      ring.position.set(sx * eyeX, eyeY, eyeZ + eyeR * 0.92);
      headPivot.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(eyeR * 1.32, 16), lensMat);
      lens.position.set(sx * eyeX, eyeY, eyeZ + eyeR * 0.90);
      headPivot.add(lens);
      // Side temple arm going cleanly back to ear
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, rz * 0.95, 6), frameMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(sx * rx * 0.94, eyeY + 0.005, rz * 0.42);
      headPivot.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, eyeX * 0.9, 6), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, eyeY + 0.006, eyeZ + eyeR * 0.92);
    headPivot.add(bridge);
  }

  // 8. Premium Sculpted Multi-Strand 3D Hair
  buildPremiumHair(
    headPivot,
    opts.hairStyle,
    opts.gender,
    opts.hairHex,
    opts.ribbonColor,
    rx,
    ry,
    rz,
    opts.castShadow,
  );

  return {
    headPivot,
    headMesh,
    leftLid,
    rightLid,
    leftBrow,
    rightBrow,
    mouthMesh,
    mouthTextures,
    activeFace: 'calm',
    baseBrowY,
  };
}

/**
 * Updates 3D eyebrows, eyelids (blink / sleep / happy squint), and mouth expression smoothly.
 */
function applyHeadExpression(rig: SculptedHeadRig, face: PuppetFace, blink: number) {
  if (rig.activeFace !== face) {
    rig.activeFace = face;
    const mat = rig.mouthMesh.material as THREE.MeshBasicMaterial;
    mat.map = rig.mouthTextures[face];
    mat.needsUpdate = true;
  }

  // Eyelid close rotation: -0.78 open -> +0.26 fully closed
  const lidClose =
    face === 'sleeping'
      ? 1.0
      : face === 'laugh'
        ? 0.88
        : face === 'smug'
          ? Math.max(0.45, blink)
          : blink;
  const lidRotX = -0.78 + lidClose * 1.04;
  rig.leftLid.rotation.x = lidRotX;
  rig.rightLid.rotation.x = lidRotX;

  // Articulated 3D eyebrows!
  const by = rig.baseBrowY;
  if (face === 'angry') {
    rig.leftBrow.position.y = by - 0.010;
    rig.rightBrow.position.y = by - 0.010;
    rig.leftBrow.rotation.z = -0.28;
    rig.rightBrow.rotation.z = 0.28;
  } else if (face === 'shock') {
    rig.leftBrow.position.y = by + 0.018;
    rig.rightBrow.position.y = by + 0.018;
    rig.leftBrow.rotation.z = 0.14;
    rig.rightBrow.rotation.z = -0.14;
  } else if (face === 'thinking') {
    rig.leftBrow.position.y = by - 0.004;
    rig.rightBrow.position.y = by + 0.014;
    rig.leftBrow.rotation.z = -0.10;
    rig.rightBrow.rotation.z = -0.16;
  } else if (face === 'laugh' || face === 'grin') {
    rig.leftBrow.position.y = by + 0.010;
    rig.rightBrow.position.y = by + 0.010;
    rig.leftBrow.rotation.z = 0.12;
    rig.rightBrow.rotation.z = -0.12;
  } else if (face === 'sleeping') {
    rig.leftBrow.position.y = by - 0.006;
    rig.rightBrow.position.y = by - 0.006;
    rig.leftBrow.rotation.z = -0.05;
    rig.rightBrow.rotation.z = 0.05;
  } else {
    rig.leftBrow.position.y = by;
    rig.rightBrow.position.y = by;
    rig.leftBrow.rotation.z = 0.04;
    rig.rightBrow.rotation.z = -0.04;
  }
}

/**
 * Builds a sculpted 2-joint arm wearing a crisp stylized 3D GLOVE (cuff + palm + thumb + finger cluster)!
 */
function buildGlovedArm(opts: {
  side: -1 | 1;
  shoulderX: number;
  shoulderY: number;
  upperLen: number;
  lowerLen: number;
  limbScale: number;
  sleeveMat: THREE.Material;
  forearmMat: THREE.Material;
  gloveMat: THREE.Material;
  gloveCuffMat: THREE.Material;
  castShadow: boolean;
}) {
  const { side, upperLen, lowerLen, limbScale } = opts;
  const pivot = new THREE.Group();
  pivot.position.set(side * opts.shoulderX, opts.shoulderY, 0.015);

  const upperR = 0.032 * limbScale;
  const lowerR = 0.026 * limbScale;

  // Rounded shoulder cap
  const shoulderBulb = new THREE.Mesh(new THREE.SphereGeometry(upperR * 1.15, 10, 8), opts.sleeveMat);
  pivot.add(shoulderBulb);

  const upper = new THREE.Mesh(
    new THREE.CapsuleGeometry(upperR, Math.max(0.06, upperLen - upperR * 2), 6, 10),
    opts.sleeveMat,
  );
  upper.position.y = -upperLen * 0.5;
  upper.castShadow = opts.castShadow;
  pivot.add(upper);

  const elbow = new THREE.Group();
  elbow.position.y = -upperLen;
  pivot.add(elbow);

  const lower = new THREE.Mesh(
    new THREE.CapsuleGeometry(lowerR, Math.max(0.06, lowerLen - lowerR * 2), 6, 10),
    opts.forearmMat,
  );
  lower.position.y = -lowerLen * 0.5;
  lower.castShadow = opts.castShadow;
  elbow.add(lower);

  // --- SCULPTED 3D GLOVE (Cuff rim + Palm + Thumb + Rounded Finger Volume) ---
  const gloveGroup = new THREE.Group();
  gloveGroup.position.y = -lowerLen;

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(lowerR * 1.24, lowerR * 1.08, 0.028, 12),
    opts.gloveCuffMat,
  );
  cuff.position.y = 0.008;
  gloveGroup.add(cuff);

  const gloveR = 0.035 * Math.max(0.92, limbScale);
  const handMesh = new THREE.Mesh(new THREE.SphereGeometry(gloveR, 12, 10), opts.gloveMat);
  handMesh.scale.set(0.95, 1.15, 0.68);
  handMesh.position.y = -gloveR * 0.85;
  handMesh.castShadow = opts.castShadow;
  gloveGroup.add(handMesh);

  // Sculpted glove thumb pointing inward
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(gloveR * 0.34, gloveR * 0.45, 4, 8),
    opts.gloveMat,
  );
  thumb.position.set(-side * gloveR * 0.86, -gloveR * 0.55, gloveR * 0.25);
  thumb.rotation.z = side * 0.62;
  gloveGroup.add(thumb);

  // Rounded fingertip pad extending slightly from palm
  const fingers = new THREE.Mesh(new THREE.SphereGeometry(gloveR * 0.82, 10, 8), opts.gloveMat);
  fingers.scale.set(0.92, 0.85, 0.58);
  fingers.position.set(0, -gloveR * 1.55, gloveR * 0.14);
  gloveGroup.add(fingers);

  elbow.add(gloveGroup);
  return { pivot, elbow, handMesh, gloveGroup };
}

/**
 * Builds a contoured Blender-like sculpted uniform torso using LatheGeometry
 * (varied by slim / average / tall / stocky / chubby profile!), with collar, 3D tie/orna, and belt!
 */
function buildContouredTorso(opts: {
  bodyH: number;
  profile: CharacterBodyProfile;
  isFemale: boolean;
  shirtMat: THREE.Material;
  accentMat: THREE.Material;
  pantMat: THREE.Material;
  beltMat: THREE.Material;
  brassMat: THREE.Material;
  castShadow: boolean;
}): { bodyMesh: THREE.Mesh; group: THREE.Group } {
  const { bodyH, profile, isFemale } = opts;
  const group = new THREE.Group();

  // Contoured profile curve (LatheGeometry) for organic Blender-sculpted chest/waist/belly silhouette
  const bellyBoost = profile.build === 'chubby' ? 1.24 : profile.build === 'stocky' ? 1.08 : 0.96;
  const rHip = (isFemale ? 0.142 : 0.128) * profile.widthScale;
  const rWaist = (isFemale ? 0.112 : 0.122) * profile.widthScale * bellyBoost;
  const rChest = (isFemale ? 0.122 : 0.136) * profile.widthScale;
  const rShoulder = (isFemale ? 0.112 : 0.128) * profile.widthScale;

  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(rHip, 0.015),
    new THREE.Vector2(rWaist, bodyH * 0.36),
    new THREE.Vector2(rChest, bodyH * 0.74),
    new THREE.Vector2(rShoulder, bodyH * 0.94),
    new THREE.Vector2(0.055, bodyH),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  const bodyMesh = new THREE.Mesh(geo, opts.shirtMat);
  bodyMesh.scale.set(1, 1, 0.64 * (profile.depthScale / profile.widthScale));
  bodyMesh.castShadow = opts.castShadow;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const frontZ = rChest * 0.64 * (profile.depthScale / profile.widthScale);

  // Crisp folded shirt collar around neck base
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.058, 0.016, 8, 18),
    opts.shirtMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, bodyH - 0.005, 0.004);
  group.add(collar);

  // Leather belt + metallic brass buckle around waist (clearly pairing with tailored pants!)
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(rHip * 1.02, rHip * 1.03, 0.036, 20),
    opts.beltMat,
  );
  belt.scale.set(1, 1, 0.66 * (profile.depthScale / profile.widthScale));
  belt.position.y = 0.022;
  group.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, 0.018), opts.brassMat);
  buckle.position.set(0, 0.022, frontZ + 0.006);
  group.add(buckle);

  if (isFemale) {
    // Sculpted Bangladeshi school kamiz waist sash + diagonal draped orna scarf
    const sash = new THREE.Mesh(
      new THREE.CylinderGeometry(rWaist * 1.04, rWaist * 1.04, 0.045, 20),
      opts.accentMat,
    );
    sash.scale.set(1, 1, 0.67 * (profile.depthScale / profile.widthScale));
    sash.position.y = bodyH * 0.24;
    group.add(sash);

    const ornaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-rShoulder * 0.62, bodyH * 0.94, frontZ * 0.62),
      new THREE.Vector3(-0.01, bodyH * 0.56, frontZ * 1.08),
      new THREE.Vector3(rWaist * 0.62, bodyH * 0.24, frontZ * 0.78),
    ]);
    const orna = new THREE.Mesh(new THREE.TubeGeometry(ornaCurve, 12, 0.032, 8, false), opts.accentMat);
    orna.scale.set(1, 1, 0.35);
    group.add(orna);
  } else {
    // 3D Sculpted School Necktie (knot + tapered blade) + chest pocket emblem
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.022), opts.accentMat);
    knot.position.set(0, bodyH - 0.026, frontZ * 0.78 + 0.014);
    group.add(knot);

    const tieShape = new THREE.Shape();
    tieShape.moveTo(-0.014, 0);
    tieShape.lineTo(0.014, 0);
    tieShape.lineTo(0.024, -bodyH * 0.64);
    tieShape.lineTo(0, -bodyH * 0.74);
    tieShape.lineTo(-0.024, -bodyH * 0.64);
    tieShape.closePath();
    const tie = new THREE.Mesh(
      new THREE.ExtrudeGeometry(tieShape, { depth: 0.008, bevelEnabled: false }),
      opts.accentMat,
    );
    tie.position.set(0, bodyH - 0.038, frontZ * 0.96 + 0.004);
    group.add(tie);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.048, 0.008), opts.accentMat);
    pocket.position.set(rChest * 0.44, bodyH * 0.64, frontZ * 0.92);
    group.add(pocket);
  }

  return { bodyMesh, group };
}

/**
 * Builds one Blender-like sculpted seated Bangladeshi student wearing tailored pants & gloves,
 * with real-life body/height/face diversity, premium 3D hair, and natural gaze (NO camera billboarding!).
 */
export function buildSeatedStudent3D(
  student: Student,
  enableShadows: boolean,
): ArticulatedStudentHandle {
  const gender = getStudentGender(student);
  const isFemale = gender === 'female';
  const coord = getStudentCoord(student);
  const profile = getStudentBodyProfile(student);

  const skinCol = getBangladeshiSkin(student.rollNumber);
  const hairCol = getBangladeshiHair(student.rollNumber);
  const houseCol = houseColorHex(student.archetype);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.66 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#F6F3EB', roughness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({ color: houseCol, roughness: 0.64 });
  const pantMat = new THREE.MeshStandardMaterial({ color: profile.pantColor, roughness: 0.78 });
  const beltMat = new THREE.MeshStandardMaterial({ color: profile.beltColor, roughness: 0.55 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D4A84C', roughness: 0.28, metalness: 0.82 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: profile.gloveColor, roughness: 0.52 });
  const gloveCuffMat = new THREE.MeshStandardMaterial({ color: profile.gloveCuffColor, roughness: 0.58 });
  const sockMat = new THREE.MeshStandardMaterial({ color: '#EAE7DE', roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#211B1D', roughness: 0.36, metalness: 0.08 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#3E3632', roughness: 0.88 });

  const root = new THREE.Group();
  root.position.set(coord.x, 0, coord.y);
  root.rotation.y = coord.facingRad; // Faces local +Z = chalkboard (-Z world)
  root.userData = { targetKind: 'student', targetId: student.id, actor: student.id };

  const seatY = ROOM_BOUNDS.benchSeatH; // 0.44m exact bench plank top

  // 1. TAILORED 3D PANTS & SEATED LEGS (Grounded cleanly on seat & floor!)
  const hipW = (isFemale ? 0.25 : 0.26) * profile.widthScale;
  const hipD = 0.20 * profile.depthScale;
  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(hipW, 0.085, hipD),
    pantMat,
  );
  pelvis.position.set(0, seatY + 0.042, 0.01);
  pelvis.castShadow = enableShadows;
  pelvis.receiveShadow = true;
  root.add(pelvis);

  const legSpacing = (isFemale ? 0.074 : 0.084) * Math.min(1.16, profile.widthScale);
  const thighR = 0.046 * profile.limbScale;
  const shinR = 0.039 * profile.limbScale;

  for (const sx of [-1, 1]) {
    const lx = sx * legSpacing;
    // Upper trouser thigh resting cleanly on wooden seat plank
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(thighR, 0.19, 6, 10), pantMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(lx, seatY + thighR * 0.85, 0.16);
    thigh.castShadow = enableShadows;
    root.add(thigh);

    // Sculpted bent trouser knee
    const knee = new THREE.Mesh(new THREE.SphereGeometry(thighR * 0.94, 10, 8), pantMat);
    knee.position.set(lx, seatY + thighR * 0.72, 0.28);
    root.add(knee);

    // Lower trouser shin + cuffed hem
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(shinR * 1.04, shinR * 0.92, 0.30, 12), pantMat);
    shin.position.set(lx, 0.25, 0.29);
    shin.castShadow = enableShadows;
    root.add(shin);

    const pantCuff = new THREE.Mesh(new THREE.TorusGeometry(shinR * 0.94, 0.008, 6, 12), pantMat);
    pantCuff.rotation.x = Math.PI / 2;
    pantCuff.position.set(lx, 0.105, 0.29);
    root.add(pantCuff);

    // White sock ankle
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(shinR * 0.74, shinR * 0.72, 0.06, 10), sockMat);
    sock.position.set(lx, 0.075, 0.295);
    root.add(sock);

    // Detailed 2-part school shoe (upper + sole) grounded at y = 0
    const shoeSole = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.018, 0.145), soleMat);
    shoeSole.position.set(lx, 0.009, 0.325);
    root.add(shoeSole);
    const shoeUpper = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 8), shoeMat);
    shoeUpper.scale.set(0.92, 0.68, 1.65);
    shoeUpper.position.set(lx, 0.036, 0.325);
    root.add(shoeUpper);
  }

  // 2. CONTOURED SCULPTED TORSO (Varied height, width, and belly fullness!)
  const baseTorsoY = seatY + 0.072;
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, baseTorsoY, 0.01);
  root.add(torsoPivot);

  const bodyH = 0.37 * profile.heightScale;
  const { bodyMesh, group: torsoBodyGroup } = buildContouredTorso({
    bodyH,
    profile,
    isFemale,
    shirtMat,
    accentMat,
    pantMat,
    beltMat,
    brassMat,
    castShadow: enableShadows,
  });
  torsoPivot.add(torsoBodyGroup);

  // Sculpted warm neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.085, 12), skinMat);
  neck.position.set(0, bodyH + 0.036, 0.006);
  torsoPivot.add(neck);

  // 3. SCULPTED 3D HEAD (Unique face shape, 3D eyebrows, blinking eyes, premium multi-strand hair!)
  const headRig = buildSculptedHead({
    skinHex: skinCol,
    hairHex: hairCol,
    hairStyle: student.avatar.hairStyle,
    gender,
    profile,
    glasses: Boolean(student.avatar.glasses),
    glassStyle: 'rect',
    ribbonColor: houseCol,
    baseRadius: 0.112,
    castShadow: enableShadows,
  });
  headRig.headPivot.position.set(0, bodyH + 0.155, 0.012);
  torsoPivot.add(headRig.headPivot);

  // Subtle floating comic cue sprite above head ('zzz' for sleepers, '?' for thinkers, 'Ha!' for laughs)
  const cueSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getCueTexture('zzz'),
      transparent: true,
      depthWrite: false,
    }),
  );
  cueSprite.scale.set(0.24, 0.16, 1);
  cueSprite.position.set(0.11, 0.24, 0.04);
  cueSprite.visible = false;
  headRig.headPivot.add(cueSprite);

  // 4. ARTICULATED 2-JOINT ARMS WITH CRISP SCULPTED 3D GLOVES!
  const shoulderX = (isFemale ? 0.136 : 0.148) * profile.widthScale;
  const shoulderY = bodyH * 0.87;
  const upperLen = 0.155 * Math.max(0.94, profile.heightScale);
  const lowerLen = 0.145 * Math.max(0.94, profile.heightScale);

  const leftArm = buildGlovedArm({
    side: -1,
    shoulderX,
    shoulderY,
    upperLen,
    lowerLen,
    limbScale: profile.limbScale,
    sleeveMat: shirtMat,
    forearmMat: skinMat,
    gloveMat,
    gloveCuffMat,
    castShadow: enableShadows,
  });
  const rightArm = buildGlovedArm({
    side: 1,
    shoulderX,
    shoulderY,
    upperLen,
    lowerLen,
    limbScale: profile.limbScale,
    sleeveMat: shirtMat,
    forearmMat: skinMat,
    gloveMat,
    gloveCuffMat,
    castShadow: enableShadows,
  });
  torsoPivot.add(leftArm.pivot, rightArm.pivot);

  // Fountain pen held cleanly in right gloved hand ONLY during writing / sketching
  const penMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.005, 0.004, 0.11, 6),
    new THREE.MeshStandardMaterial({ color: '#1F4B8E', roughness: 0.35 }),
  );
  penMesh.position.set(0, -0.04, 0.042);
  penMesh.rotation.x = Math.PI * 0.42;
  penMesh.visible = false;
  rightArm.gloveGroup.add(penMesh);

  // Subtle selection floor halo ring
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.30, 0.37, 28),
    new THREE.MeshBasicMaterial({
      color: '#E59B26',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.set(0, 0.015, 0.10);
  selectRing.visible = false;
  root.add(selectRing);

  root.traverse((obj) => {
    obj.userData = { ...obj.userData, targetKind: 'student', targetId: student.id };
  });

  return {
    id: student.id,
    student,
    gender,
    profile,
    root,
    torsoPivot,
    bodyMesh,
    headRig,
    headPivot: headRig.headPivot,
    leftArmPivot: leftArm.pivot,
    leftElbowPivot: leftArm.elbow,
    leftHandMesh: leftArm.handMesh,
    rightArmPivot: rightArm.pivot,
    rightElbowPivot: rightArm.elbow,
    rightHandMesh: rightArm.handMesh,
    penMesh,
    cueSprite,
    cueType: 'none',
    selectRing,
    phase: student.rollNumber * 0.73,
    bodyH,
    baseTorsoY,
    currentActivity: 'listening',
  };
}

/**
 * Builds standing Blender-like sculpted Mr. Joj Sir or Mr. Thiory with:
 * - Full 2-joint articulated legs wearing tailored trousers, belt, cuffs, socks, and dress shoes
 * - Sculpted blazer / waistcoat torso with lapels, 3D tie, and brass buttons
 * - Sculpted 3D head with distinct eyebrows, eyes, mustache (Mr. Joj), glasses, and premium 3D hair
 * - Articulated gloved arms holding briefcase (Mr. Joj) or wooden ruler & chalk (Mr. Thiory)
 */
export function buildFaculty3D(
  id: 'joj' | 'thiory',
  enableShadows: boolean,
): ArticulatedFacultyHandle {
  const isJoj = id === 'joj';
  const profile = getFacultyBodyProfile(id);
  const skinCol = isJoj ? '#D6A885' : '#C48E68';
  const hairCol = isJoj ? '#2A2D35' : '#201A17';
  const coatCol = isJoj ? '#363E48' : '#616643';
  const accentCol = isJoj ? '#1E644C' : '#8A2B28';
  const sleeveCol = isJoj ? '#363E48' : '#F4F0E5';

  const skinMat = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.66 });
  const coatMat = new THREE.MeshStandardMaterial({ color: coatCol, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#F6F3EB', roughness: 0.72 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveCol, roughness: 0.74 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.60 });
  const pantMat = new THREE.MeshStandardMaterial({ color: profile.pantColor, roughness: 0.80 });
  const beltMat = new THREE.MeshStandardMaterial({ color: profile.beltColor, roughness: 0.52 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D8AD50', roughness: 0.25, metalness: 0.85 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: profile.gloveColor, roughness: 0.52 });
  const gloveCuffMat = new THREE.MeshStandardMaterial({ color: profile.gloveCuffColor, roughness: 0.56 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#241B19', roughness: 0.34, metalness: 0.1 });

  const root = new THREE.Group();
  root.userData = { targetKind: 'faculty', targetId: id, actor: id };

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const legLenScale = profile.heightScale;
  const thighLen = 0.34 * legLenScale;
  const shinLen = 0.34 * legLenScale;
  const hipY = thighLen + shinLen + 0.055; // Grounded cleanly so shoe sole touches y = 0!

  // 1. FULL 2-JOINT ARTICULATED TAILORED PANTS LEGS (Hip -> Knee -> Ankle -> Dress Shoe)
  const buildWalkingLeg = (sx: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.105 * profile.widthScale, hipY, 0);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068 * profile.limbScale, 0.056 * profile.limbScale, thighLen, 12),
      pantMat,
    );
    thigh.position.y = -thighLen / 2;
    thigh.castShadow = enableShadows;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -thighLen;
    hip.add(knee);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.055 * profile.limbScale, 10, 8), pantMat);
    knee.add(kneeJoint);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.054 * profile.limbScale, 0.044 * profile.limbScale, shinLen, 12),
      pantMat,
    );
    shin.position.y = -shinLen / 2;
    shin.castShadow = enableShadows;
    knee.add(shin);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.045 * profile.limbScale, 0.008, 6, 12), pantMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -shinLen + 0.01;
    knee.add(cuff);

    const ankle = new THREE.Group();
    ankle.position.y = -shinLen;
    knee.add(ankle);

    // Detailed leather Oxford dress shoe grounded flush at y = -0.055 -> world y = 0
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.21), beltMat);
    sole.position.set(0, -0.046, 0.04);
    ankle.add(sole);
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), shoeMat);
    upper.scale.set(0.92, 0.68, 1.85);
    upper.position.set(0, -0.018, 0.04);
    upper.castShadow = enableShadows;
    ankle.add(upper);

    return { hip, knee, ankle };
  };

  const leftLeg = buildWalkingLeg(-1);
  const rightLeg = buildWalkingLeg(1);
  bodyGroup.add(leftLeg.hip, rightLeg.hip);

  // Sculpted pelvis/waistband linking hips to torso
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165 * profile.widthScale, 0.175 * profile.widthScale, 0.12, 18),
    pantMat,
  );
  pelvis.scale.set(1, 1, 0.65);
  pelvis.position.y = hipY + 0.01;
  bodyGroup.add(pelvis);

  // 2. TAILORED BLAZER / WAISTCOAT TORSO
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, hipY + 0.05, 0);
  bodyGroup.add(torsoPivot);

  const bodyH = 0.56 * profile.heightScale;
  const rHip = 0.165 * profile.widthScale;
  const rChest = 0.185 * profile.widthScale;
  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(rHip, 0.02),
    new THREE.Vector2(rHip * 0.96, bodyH * 0.38),
    new THREE.Vector2(rChest, bodyH * 0.78),
    new THREE.Vector2(rChest * 0.94, bodyH * 0.95),
    new THREE.Vector2(0.068, bodyH),
  ];
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), coatMat);
  bodyMesh.scale.set(1, 1, 0.62);
  bodyMesh.castShadow = enableShadows;
  bodyMesh.receiveShadow = true;
  torsoPivot.add(bodyMesh);

  const frontZ = rChest * 0.62;

  // Belt & brass buckle
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(rHip * 1.03, rHip * 1.03, 0.042, 20),
    beltMat,
  );
  belt.scale.set(1, 1, 0.64);
  belt.position.y = 0.02;
  torsoPivot.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.044, 0.02), brassMat);
  buckle.position.set(0, 0.02, frontZ + 0.005);
  torsoPivot.add(buckle);

  // Shirt front V-inset & sculpted 3D tie + lapels/buttons
  const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 3), shirtMat);
  shirtV.rotation.x = Math.PI;
  shirtV.scale.set(1.1, 1, 0.25);
  shirtV.position.set(0, bodyH - 0.12, frontZ * 0.94);
  torsoPivot.add(shirtV);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.26, 0.014), accentMat);
  tie.position.set(isJoj ? 0 : 0.012, bodyH - 0.16, frontZ * 1.02);
  tie.rotation.z = isJoj ? 0 : -0.10; // Mr. Thiory's signature slightly crooked burgundy tie!
  torsoPivot.add(tie);

  if (isJoj) {
    // Blazer lapels + brass buttons
    for (const sx of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.25, 0.016), coatMat);
      lapel.position.set(sx * 0.068, bodyH - 0.14, frontZ * 0.98);
      lapel.rotation.z = sx * 0.22;
      torsoPivot.add(lapel);
    }
    for (const by of [0.16, 0.25]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), brassMat);
      btn.position.set(0.025, by, frontZ * 1.01);
      torsoPivot.add(btn);
    }
  }

  // Sculpted neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.054, 0.10, 12), skinMat);
  neck.position.set(0, bodyH + 0.045, 0.008);
  torsoPivot.add(neck);

  // 3. SCULPTED 3D TEACHER HEAD (Distinct eyebrows, glasses, mustache, premium sculpted hair)
  const headRig = buildSculptedHead({
    skinHex: skinCol,
    hairHex: hairCol,
    hairStyle: isJoj ? 'joj' : 'thiory',
    gender: 'male',
    profile,
    glasses: isJoj,
    glassStyle: 'round',
    ribbonColor: accentCol,
    baseRadius: 0.132,
    castShadow: enableShadows,
  });
  headRig.headPivot.position.set(0, bodyH + 0.185, 0.014);
  torsoPivot.add(headRig.headPivot);

  // 4. ARTICULATED GLOVED TEACHER ARMS + BRIEFCASE / WOODEN RULER & CHALK
  const leftArm = buildGlovedArm({
    side: -1,
    shoulderX: 0.195 * profile.widthScale,
    shoulderY: bodyH * 0.88,
    upperLen: 0.24 * profile.heightScale,
    lowerLen: 0.22 * profile.heightScale,
    limbScale: profile.limbScale * 1.12,
    sleeveMat,
    forearmMat: isJoj ? sleeveMat : skinMat,
    gloveMat,
    gloveCuffMat,
    castShadow: enableShadows,
  });
  const rightArm = buildGlovedArm({
    side: 1,
    shoulderX: 0.195 * profile.widthScale,
    shoulderY: bodyH * 0.88,
    upperLen: 0.24 * profile.heightScale,
    lowerLen: 0.22 * profile.heightScale,
    limbScale: profile.limbScale * 1.12,
    sleeveMat,
    forearmMat: isJoj ? sleeveMat : skinMat,
    gloveMat,
    gloveCuffMat,
    castShadow: enableShadows,
  });
  torsoPivot.add(leftArm.pivot, rightArm.pivot);

  if (isJoj) {
    // Detailed leather headmaster briefcase with brass clasps & top handle
    const bcGroup = new THREE.Group();
    bcGroup.position.set(0.02, -0.15, 0);
    const bcBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.24, 0.34),
      new THREE.MeshStandardMaterial({ color: '#4A3121', roughness: 0.55 }),
    );
    bcBody.castShadow = enableShadows;
    bcGroup.add(bcBody);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.009, 6, 12, Math.PI), beltMat);
    handle.position.y = 0.12;
    handle.rotation.y = Math.PI / 2;
    bcGroup.add(handle);
    for (const cz of [-0.09, 0.09]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.028, 0.024), brassMat);
      clasp.position.set(0, 0.06, cz);
      bcGroup.add(clasp);
    }
    rightArm.gloveGroup.add(bcGroup);
  } else {
    // Detailed wooden physics ruler with millimeter markings + chalk stick in left glove
    const ruler = new THREE.Mesh(
      new THREE.BoxGeometry(0.020, 0.52, 0.042),
      new THREE.MeshStandardMaterial({ color: '#D4A056', roughness: 0.48 }),
    );
    ruler.position.set(0, -0.04, 0.24);
    ruler.rotation.x = 1.28;
    ruler.castShadow = enableShadows;
    rightArm.gloveGroup.add(ruler);

    const chalk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.075, 8),
      new THREE.MeshStandardMaterial({ color: '#FAF8F2', roughness: 0.92 }),
    );
    chalk.rotation.x = Math.PI / 2;
    chalk.position.set(0, -0.04, 0.05);
    leftArm.gloveGroup.add(chalk);
  }

  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.43, 28),
    new THREE.MeshBasicMaterial({
      color: '#E59B26',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.set(0, 0.018, 0);
  selectRing.visible = false;
  root.add(selectRing);

  root.traverse((obj) => {
    obj.userData = { ...obj.userData, targetKind: 'faculty', targetId: id };
  });

  return {
    id,
    profile,
    root,
    bodyGroup,
    torsoPivot,
    bodyMesh,
    headRig,
    headPivot: headRig.headPivot,
    leftArmPivot: leftArm.pivot,
    leftElbowPivot: leftArm.elbow,
    leftHandMesh: leftArm.handMesh,
    rightArmPivot: rightArm.pivot,
    rightElbowPivot: rightArm.elbow,
    rightHandMesh: rightArm.handMesh,
    leftHipPivot: leftLeg.hip,
    leftKneePivot: leftLeg.knee,
    leftAnklePivot: leftLeg.ankle,
    rightHipPivot: rightLeg.hip,
    rightKneePivot: rightLeg.knee,
    rightAnklePivot: rightLeg.ankle,
    selectRing,
  };
}

/**
 * Smooth ground elevation for walking teachers stepping smoothly off/onto the front concrete dais.
 */
function daisElevationAtZ(z: number): number {
  const edge = ROOM_BOUNDS.daisDepth; // 2.05
  if (z <= edge - 0.08) return ROOM_BOUNDS.daisHeight;
  if (z >= edge + 0.14) return 0;
  const u = (z - (edge - 0.08)) / 0.22;
  return ROOM_BOUNDS.daisHeight * (1 - u * u * (3 - 2 * u));
}

/**
 * Animates a teacher's full biomechanical 3D walk cycle (hip bounce, counter-rotating torso,
 * 2-joint hip/knee/ankle leg swing, opposite-phase gloved arm swing) + pausing lecture gestures!
 */
function animateTeacherRig(
  handle: ArticulatedFacultyHandle,
  env: EnvironmentMode,
  t: number,
  f: number,
): { x: number; z: number } | null {
  const pose = getFacultyWalkPose(handle.id, env, t);
  if (!pose) {
    handle.root.visible = false;
    return null;
  }

  handle.root.visible = true;
  const groundY = daisElevationAtZ(pose.z);
  handle.root.position.set(pose.x, groundY, pose.z);
  // Face the true walk / lecture heading — NEVER stare weirdly at the camera!
  handle.root.rotation.y = pose.headingRad;

  const walkAmp = clamp(pose.speed / 0.85, 0, 1);
  const phi = pose.stridePhase;
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);

  // Biomechanical gait: 2x vertical hip bob + subtle pelvic sway + torso counter-twist
  handle.bodyGroup.position.y = Math.abs(sinP) * 0.032 * walkAmp;
  handle.torsoPivot.rotation.y = -sinP * 0.14 * walkAmp;
  handle.torsoPivot.rotation.z = sinP * 0.035 * walkAmp;

  // 2-Joint articulated walking legs (thigh + backward knee bend + ankle flex)
  const leftThigh = sinP * 0.48 * walkAmp;
  const leftKnee = Math.max(0, -Math.cos(phi + 0.35)) * 0.72 * walkAmp;
  const leftAnkle = (-leftThigh * 0.35 - leftKnee * 0.25) * walkAmp;

  const rightThigh = -sinP * 0.48 * walkAmp;
  const rightKnee = Math.max(0, Math.cos(phi + 0.35)) * 0.72 * walkAmp;
  const rightAnkle = (-rightThigh * 0.35 - rightKnee * 0.25) * walkAmp;

  handle.leftHipPivot.rotation.x = leftThigh;
  handle.leftKneePivot.rotation.x = leftKnee;
  handle.leftAnklePivot.rotation.x = leftAnkle;

  handle.rightHipPivot.rotation.x = rightThigh;
  handle.rightKneePivot.rotation.x = rightKnee;
  handle.rightAnklePivot.rotation.x = rightAnkle;

  const blink = (t + (handle.id === 'joj' ? 1.4 : 0.3)) % 4.3 < 0.14 ? 1 : 0;

  if (handle.id === 'thiory') {
    const rulerSnap = !pose.isWalking && env === 'thiory' ? periodicHit(f, 72, 10, 10) : 0;
    handle.torsoPivot.rotation.x = 0.05 * walkAmp + 0.05 * rulerSnap;

    if (pose.isWalking) {
      // Natural opposite-phase arm swing while patrolling aisle / dais
      handle.leftArmPivot.rotation.set(-sinP * 0.42 * walkAmp, 0, -0.10);
      handle.leftElbowPivot.rotation.set(-0.22 - Math.max(0, sinP) * 0.25 * walkAmp, 0, 0);
      handle.rightArmPivot.rotation.set(sinP * 0.34 * walkAmp - 0.16, 0, 0.12);
      handle.rightElbowPivot.rotation.set(-0.28 - Math.max(0, -sinP) * 0.18 * walkAmp, 0, 0);
      handle.headPivot.rotation.set(0.04, Math.sin(t * 0.9) * 0.18, 0);
      applyHeadExpression(handle.headRig, 'angry', blink);
    } else if (env === 'thiory') {
      // Paused to lecture with wooden ruler
      handle.rightArmPivot.rotation.set(-0.55 - 0.58 * rulerSnap, 0, 0.18 + 0.12 * rulerSnap);
      handle.rightElbowPivot.rotation.set(-0.35 - 0.14 * wobble(f % 72, 16), 0, 0);
      handle.leftArmPivot.rotation.set(-0.24 + 0.10 * idle(f, 5), 0, -0.14);
      handle.leftElbowPivot.rotation.set(-0.42, 0, 0);
      handle.headPivot.rotation.set(0.04, Math.sin(t * 0.7) * 0.25, -0.04 * rulerSnap);
      const face: PuppetFace =
        rulerSnap > 0.45 ? 'angry' : Math.sin(t * 6.0) > 0.25 ? 'talking' : 'angry';
      applyHeadExpression(handle.headRig, face, blink);
    } else {
      handle.leftArmPivot.rotation.set(-0.14, 0, -0.12);
      handle.leftElbowPivot.rotation.set(-0.22, 0, 0);
      handle.rightArmPivot.rotation.set(-0.20, 0, 0.12);
      handle.rightElbowPivot.rotation.set(-0.24, 0, 0);
      handle.headPivot.rotation.set(0, -0.22 + Math.sin(t * 0.5) * 0.1, 0);
      applyHeadExpression(handle.headRig, 'smug', blink);
    }
  } else {
    // Mr. Joj Sir (calm, dignified walk & gentle head nods)
    handle.torsoPivot.rotation.x = 0.03 * walkAmp;
    if (pose.isWalking) {
      handle.leftArmPivot.rotation.set(-sinP * 0.34 * walkAmp, 0, -0.10);
      handle.leftElbowPivot.rotation.set(-0.26, 0, 0);
      // Right hand carries leather briefcase steadily with light swing
      handle.rightArmPivot.rotation.set(sinP * 0.18 * walkAmp, 0, 0.10);
      handle.rightElbowPivot.rotation.set(-0.10, 0, 0);
      handle.headPivot.rotation.set(0.02, Math.sin(t * 0.55) * 0.16, 0);
      applyHeadExpression(handle.headRig, 'calm', blink);
    } else {
      const wiseNod = hit(f % 120, 20, { antic: 4, act: 4, settle: 12, dip: 0.04, over: 0.10 });
      handle.leftArmPivot.rotation.set(-0.28 - 0.12 * wiseNod, 0, -0.12);
      handle.leftElbowPivot.rotation.set(-0.55, 0, 0);
      handle.rightArmPivot.rotation.set(-0.06, 0, 0.10);
      handle.rightElbowPivot.rotation.set(-0.10, 0, 0);
      handle.headPivot.rotation.set(0.05 * wiseNod, Math.sin(t * 0.45) * 0.22, 0.02 * idle(f, 11));
      applyHeadExpression(handle.headRig, Math.floor(f / 60) % 3 === 0 ? 'grin' : 'calm', blink);
    }
  }

  return { x: pose.x, z: pose.z };
}

/**
 * Animates the entire living Blender-style 3D classroom every frame:
 * - Ceiling fans spinning & veranda mango trees swaying
 * - Mr. Thiory / Mr. Joj Sir performing proper biomechanical 3D walking along dais & aisle
 * - All 24 diverse students looking naturally at the board, teacher, notebooks, OR FACING EACH OTHER
 *   when chatting/laughing, and sleeping backbenchers laying their head directly onto the wooden table!
 * - ZERO camera-billboarding!
 */
export function animateClassroomScene(
  t: number,
  dt: number,
  env: EnvironmentMode,
  ceilingFans: THREE.Group[],
  treeCanopies: THREE.Object3D[],
  students: ArticulatedStudentHandle[],
  faculty: Record<'joj' | 'thiory', ArticulatedFacultyHandle>,
  _camera?: THREE.Camera,
) {
  const f = t * 30;

  // 1. Spin all 3 ceiling fans smoothly
  for (let i = 0; i < ceilingFans.length; i++) {
    ceilingFans[i].rotation.y += dt * (4.4 + i * 0.25);
  }

  // 2. Gentle breeze on mango trees outside veranda windows
  for (let i = 0; i < treeCanopies.length; i++) {
    treeCanopies[i].rotation.z = Math.sin(t * 0.9 + i * 1.4) * 0.045;
  }

  // 3. Animate walking faculty (proper 3D walk cycle & patrol heading)
  const thioryPos = animateTeacherRig(faculty.thiory, env, t, f);
  const jojPos = animateTeacherRig(faculty.joj, env, t, f);
  const activeTeacherPos = env === 'joj' ? jojPos : thioryPos ?? jojPos;

  // 4. Animate all 24 sculpted students (natural world gaze — NEVER staring at camera!)
  for (const s of students) {
    // Compute subtle natural angle from this student toward the active walking teacher
    let teacherLocalYaw = 0;
    if (activeTeacherPos) {
      const dx = activeTeacherPos.x - s.root.position.x;
      const dz = activeTeacherPos.z - s.root.position.z;
      const worldAngle = Math.atan2(dx, dz); // world yaw toward teacher
      // Student root faces Math.PI (-Z world). Convert to local yaw in [-PI, PI]
      let rel = ((worldAngle - s.root.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (rel < -Math.PI) rel += Math.PI * 2;
      teacherLocalYaw = clamp(rel, -0.75, 0.75);
    }

    const g = evaluateStudentGesture(s.student, env, t, teacherLocalYaw);
    s.currentActivity = g.activity;

    // Show pen only when actively writing or sketching
    s.penMesh.visible = g.activity === 'writing' || g.activity === 'sketching';

    // Update 3D sculpted face (eyebrows, blinking/sleeping/laughing lids, mouth!)
    applyHeadExpression(s.headRig, g.face, g.blink);

    if (g.headOnTable) {
      // SLEEPING ON TABLE: head stays 100% ATTACHED to neck & shoulders (never floating!),
      // torso bends cleanly forward at waist from slightly back on seat so chest clears desk edge
      // while the cheek rests directly onto the folded gloved forearms over the wooden table (y=0.74)!
      const snoreBreath = Math.sin(t * 1.35 + s.phase);
      const headOffsetY = s.bodyH + 0.145;
      const hipLift = 0.045;
      const targetHeadWorldY = 0.878 + snoreBreath * 0.004;
      const cosLean = clamp((targetHeadWorldY - (s.baseTorsoY + hipLift)) / headOffsetY, 0.56, 0.72);
      const sleepLean = Math.acos(cosLean) + snoreBreath * 0.012;

      // Seat waist slightly back so leaning torso stays cleanly behind desk plank edge while head lands squarely ON desk
      s.torsoPivot.position.set(0, s.baseTorsoY + hipLift, -0.082);
      s.torsoPivot.rotation.set(sleepLean, g.torsoYaw * 0.45, g.sideTilt * 0.45);
      s.torsoPivot.scale.set(1, g.sy, 1);

      // Head stays firmly connected to the neck socket!
      s.headPivot.position.set(0, headOffsetY, 0.014);
      s.headPivot.rotation.set(-sleepLean * 0.46 + 0.24, g.headYaw, g.headTilt);

      // Fold both gloved arms cleanly horizontally across top of wooden desk (y ~ 0.78-0.81, strictly > 0.74!)
      s.leftArmPivot.rotation.set(-sleepLean - 1.74, 0, -0.20);
      s.leftElbowPivot.rotation.set(-0.28, 0, 1.06);
      s.rightArmPivot.rotation.set(-sleepLean - 1.74, 0, 0.20);
      s.rightElbowPivot.rotation.set(-0.28, 0, -1.06);
    } else {
      // Awake natural posture: restore upright head socket & turn freely in local space
      s.torsoPivot.position.set(0, s.baseTorsoY, 0.01);
      s.torsoPivot.rotation.set(g.lean, g.torsoYaw, g.sideTilt);
      s.torsoPivot.scale.set(1, g.sy, 1);

      s.headPivot.position.set(0, s.bodyH + 0.155, 0.012);
      // True 3D natural head orientation — NEVER camera-billboarded!
      s.headPivot.rotation.set(g.headPitch, g.headYaw, g.headTilt);

      // Articulated 2-joint gloved arms
      s.leftArmPivot.rotation.set(g.armL[0], 0, g.armL[1]);
      s.leftElbowPivot.rotation.set(g.armL[2], 0, g.armL[3]);
      s.rightArmPivot.rotation.set(g.armR[0], 0, g.armR[1]);
      s.rightElbowPivot.rotation.set(g.armR[2], 0, g.armR[3]);
    }

    // Floating comic cue above head ('zzz' / '?' / 'Ha!')
    if (g.cue !== 'none') {
      s.cueSprite.visible = true;
      if (s.cueType !== g.cue) {
        s.cueType = g.cue;
        const sm = s.cueSprite.material as THREE.SpriteMaterial;
        sm.map = getCueTexture(g.cue);
        sm.needsUpdate = true;
      }
      const bob = Math.sin(t * 2.2 + s.phase) * 0.025;
      s.cueSprite.position.set(0.08, 0.24 + bob, 0.02);
    } else {
      s.cueSprite.visible = false;
      s.cueType = 'none';
    }
  }
}
