import * as THREE from 'three';
import { EnvironmentMode } from '../types/classroom';
import { BENCH_COORDS, BENCH_WIDTH, ROOM_BOUNDS } from '../utils/classroomCoords';
import {
  createContactShadowTexture,
  createCourtyardWallTexture,
  createCrestPlaqueTexture,
  createFloorSunPatchTexture,
  createGlobeTexture,
  createGlowHaloTexture,
  createNotebookPageTexture,
  createNoticeBoardTexture,
  createPaintedCeiling,
  createPaintedPlasterWall,
  createPaintedTerrazzoFloor,
  createPaintedWood,
  createPeriodicPosterTexture,
  createPhysicsPosterTexture,
  createSolarPosterTexture,
  createSunbeamTexture,
  createWallClockTexture,
  paintBlackboardCanvas,
  registerColorTexture,
} from './paintedTextures';
import { hash } from './ricksAnim';

export interface RoomHandles {
  root: THREE.Group;
  ceilingFans: THREE.Group[];
  treeCanopies: THREE.Object3D[];
  doorPivot: THREE.Group;
  blackboardMat: THREE.MeshStandardMaterial;
  sunLight: THREE.DirectionalLight;
  ambientLight: THREE.HemisphereLight;
  boardWashLight: THREE.PointLight;
  tubeLights: THREE.PointLight[];
  disposables: Array<{ dispose: () => void }>;
  updateEnvironment: (env: EnvironmentMode) => void;
  updateBlackboardWriting: (
    env: EnvironmentMode,
    progress: number,
    activeTip: { x: number; y: number } | null,
  ) => void;
  updateDust: (tSec: number) => void;
  setShadowQuality: (mode: 'preview' | 'studio' | 'off') => void;
}

interface FanSharedGeos {
  canopy: THREE.CylinderGeometry;
  collarRing: THREE.TorusGeometry;
  rod: THREE.CylinderGeometry;
  motor: THREE.CylinderGeometry;
  rim: THREE.TorusGeometry;
  cap: THREE.CylinderGeometry;
  bracket: THREE.BoxGeometry;
  blade: THREE.BoxGeometry;
  bladeTip: THREE.CylinderGeometry;
}

interface BenchSharedAssets {
  woodMat: THREE.Material;
  darkWoodMat: THREE.Material;
  brassMat: THREE.Material;
  notebookMat: THREE.Material;
  shadowMat: THREE.Material;
  pageMat: THREE.MeshStandardMaterial;
  pencilWoodMat: THREE.MeshStandardMaterial;
  pouchMat: THREE.MeshStandardMaterial;
  bottleBlueMat: THREE.MeshStandardMaterial;
  bottleRedMat: THREE.MeshStandardMaterial;
  notebookColorMats: THREE.MeshStandardMaterial[];
  bagMats: THREE.MeshStandardMaterial[];
  geos: {
    contact: THREE.PlaneGeometry;
    deskTop: THREE.BoxGeometry;
    deskLip: THREE.BoxGeometry;
    underShelf: THREE.BoxGeometry;
    modesty: THREE.BoxGeometry;
    seatPlank: THREE.BoxGeometry;
    backrestRail: THREE.BoxGeometry;
    backrestPost: THREE.BoxGeometry;
    legFront: THREE.BoxGeometry;
    legMid: THREE.BoxGeometry;
    legRear: THREE.BoxGeometry;
    baseRunner: THREE.BoxGeometry;
    sideBar: THREE.BoxGeometry;
    footboard: THREE.BoxGeometry;
    nbPages: THREE.BoxGeometry;
    nbCover: THREE.BoxGeometry;
    pencil: THREE.CylinderGeometry;
    tbPages: THREE.BoxGeometry;
    tbCover: THREE.BoxGeometry;
    tbSpine: THREE.BoxGeometry;
    shelfBook: THREE.BoxGeometry;
    bottle: THREE.LatheGeometry;
    bottleCap: THREE.CylinderGeometry;
    bottleLoop: THREE.TorusGeometry;
    pouchBody: THREE.CapsuleGeometry;
    pouchZip: THREE.BoxGeometry;
    bagBody: THREE.BoxGeometry;
    bagDome: THREE.CylinderGeometry;
    bagPocket: THREE.BoxGeometry;
    bagBuckle: THREE.BoxGeometry;
    bagLoop: THREE.TorusGeometry;
    bagHook: THREE.CylinderGeometry;
  };
}

/**
 * Builds one ornate 3-blade Bangladeshi ceiling fan suspended from the RCC ceiling.
 */
function buildCeilingFan(
  x: number,
  z: number,
  roofH: number,
  whiteMetalMat: THREE.Material,
  brassMat: THREE.Material,
  darkMat: THREE.Material,
  geos: FanSharedGeos,
): { group: THREE.Group; rotor: THREE.Group } {
  const group = new THREE.Group();
  group.position.set(x, roofH, z);

  const canopy = new THREE.Mesh(geos.canopy, whiteMetalMat);
  canopy.position.y = -0.04;
  group.add(canopy);

  const topCollar = new THREE.Mesh(geos.collarRing, brassMat);
  topCollar.rotation.x = Math.PI / 2;
  topCollar.position.y = -0.08;
  group.add(topCollar);

  const rodLen = 0.54;
  const rod = new THREE.Mesh(geos.rod, whiteMetalMat);
  rod.position.y = -rodLen / 2 - 0.04;
  group.add(rod);

  const rotor = new THREE.Group();
  rotor.position.y = -rodLen - 0.07;

  const motor = new THREE.Mesh(geos.motor, whiteMetalMat);
  rotor.add(motor);

  const topRim = new THREE.Mesh(geos.rim, brassMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 0.032;
  rotor.add(topRim);

  const rim = new THREE.Mesh(geos.rim, brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.025;
  rotor.add(rim);

  const cap = new THREE.Mesh(geos.cap, darkMat);
  cap.position.y = -0.056;
  rotor.add(cap);

  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI * 2) / 3;

    const bracket = new THREE.Mesh(geos.bracket, brassMat);
    bracket.position.set(0.19, 0.008, 0);
    arm.add(bracket);

    const blade = new THREE.Mesh(geos.blade, whiteMetalMat);
    blade.position.set(0.48, 0.004, 0);
    blade.rotation.x = 0.14;
    arm.add(blade);

    const bladeTip = new THREE.Mesh(geos.bladeTip, brassMat);
    bladeTip.position.set(0.77, 0.004, 0);
    bladeTip.rotation.x = 0.14;
    arm.add(bladeTip);

    rotor.add(arm);
  }

  group.add(rotor);
  return { group, rotor };
}

/**
 * Builds one richly detailed Bangladeshi mahogany wooden long bench with bevelled edges,
 * notebooks, textbooks, pencil cases, water bottle, hanging school bag, and floor contact shadow.
 * Shares all materials and geometries across the 12 benches and records spiral ring transforms
 * for single-draw-call InstancedMesh batching.
 */
function buildBangladeshiLongBench(
  benchIndex: number,
  shared: BenchSharedAssets,
  castShadow: boolean,
  spiralRingMatrices: THREE.Matrix4[],
): THREE.Group {
  const coord = BENCH_COORDS[benchIndex];
  const group = new THREE.Group();
  group.position.set(coord.x, 0, coord.y);
  group.userData.solid = `bench-${coord.benchNumber}`;

  const { woodMat, darkWoodMat, brassMat, notebookMat, shadowMat, geos } = shared;

  const w = BENCH_WIDTH;
  const deskZ = coord.deskY - coord.y; // -0.22
  const seatZ = coord.seatY - coord.y; // +0.32
  const deskH = ROOM_BOUNDS.benchDeskH; // 0.74
  const seatH = ROOM_BOUNDS.benchSeatH; // 0.44

  const addSharedBox = (
    geo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    solidTag?: string,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (solidTag) m.userData.solid = solidTag;
    group.add(m);
    return m;
  };

  // Soft floor contact shadow beneath bench (offset y = 0.008 so never Z-fights)
  const contact = new THREE.Mesh(geos.contact, shadowMat);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.008, 0.05);
  group.add(contact);

  // 1. Desk writing top plank (y = 0.74 top surface) + subtle bevel trim lip
  addSharedBox(geos.deskTop, 0, deskH - 0.018, deskZ, woodMat, `bench-${coord.benchNumber}-desk`);
  addSharedBox(geos.deskLip, 0, deskH - 0.022, deskZ - 0.20, darkWoodMat);
  // Under-desk book storage shelf
  addSharedBox(geos.underShelf, 0, 0.58, deskZ, darkWoodMat);
  // Front wooden modesty panel
  addSharedBox(geos.modesty, 0, 0.56, deskZ - 0.185, darkWoodMat);

  // 2. Joined wooden bench seat plank (y = 0.44 top surface)
  addSharedBox(geos.seatPlank, 0, seatH - 0.017, seatZ, woodMat, `bench-${coord.benchNumber}-seat`);

  // 3. Wooden backrest rail strictly behind seat (z = seatZ + 0.175 = +0.495)
  addSharedBox(geos.backrestRail, 0, 0.74, seatZ + 0.175, woodMat, `bench-${coord.benchNumber}-backrest`);
  for (const sx of [-w * 0.44, 0, w * 0.44]) {
    addSharedBox(geos.backrestPost, sx, 0.60, seatZ + 0.175, darkWoodMat);
  }

  // 4. Heavy side wooden frames connecting desk & seat flush down to y = 0
  for (const sx of [-w * 0.45, w * 0.45]) {
    addSharedBox(geos.legFront, sx, (deskH - 0.02) / 2, deskZ - 0.16, darkWoodMat);
    addSharedBox(geos.legMid, sx, (deskH - 0.02) / 2, deskZ + 0.15, darkWoodMat);
    addSharedBox(geos.legRear, sx, (seatH - 0.02) / 2, seatZ + 0.13, darkWoodMat);
    addSharedBox(geos.baseRunner, sx, 0.025, (deskZ - 0.16 + seatZ + 0.13) / 2, darkWoodMat);
    addSharedBox(geos.sideBar, sx, 0.40, 0.06, darkWoodMat);
  }

  // 5. Footboard bar along the bottom front
  addSharedBox(geos.footboard, 0, 0.10, deskZ + 0.10, darkWoodMat);

  // 6. Blender-like Detailed Desktop Props placed neatly on y = deskH (sleeper spots kept clear for head-on-table!)
  const ringHelper = new THREE.Object3D();
  const nbWorldMat = new THREE.Matrix4();
  const ringLocalMat = new THREE.Matrix4();
  const benchTranslate = new THREE.Matrix4().makeTranslation(coord.x, 0, coord.y);

  for (const seatIdx of [0, 1]) {
    const sx = seatIdx === 0 ? -0.44 : 0.44;
    const isSleeperSpot =
      (coord.benchNumber === 11 && seatIdx === 0) ||
      (coord.benchNumber === 10 && seatIdx === 1);
    const bookMat = shared.notebookColorMats[(benchIndex * 2 + seatIdx) % shared.notebookColorMats.length];

    // Open spiral-bound lined khata (pushed cleanly aside for sleeping backbenchers!)
    const nbX = isSleeperSpot ? sx + (seatIdx === 0 ? -0.25 : 0.25) : sx;
    const nbY = deskH + 0.008;
    const nbZ = deskZ + (isSleeperSpot ? -0.05 : 0.04);
    const nbRotY = (seatIdx === 0 ? 0.05 : -0.06) + ((benchIndex % 3) - 1) * 0.025;

    const nbGroup = new THREE.Group();
    nbGroup.position.set(nbX, nbY, nbZ);
    nbGroup.rotation.y = nbRotY;
    const nbPages = new THREE.Mesh(geos.nbPages, notebookMat);
    nbGroup.add(nbPages);
    const nbCover = new THREE.Mesh(geos.nbCover, bookMat);
    nbCover.position.y = -0.006;
    nbGroup.add(nbCover);

    // Record metallic spiral binding rings for single-draw-call InstancedMesh
    nbGroup.updateMatrix();
    nbWorldMat.multiplyMatrices(benchTranslate, nbGroup.matrix);
    for (let r = -3; r <= 3; r++) {
      ringHelper.position.set(0, 0.005, r * 0.024);
      ringHelper.rotation.set(0, Math.PI / 2, 0);
      ringHelper.updateMatrix();
      ringLocalMat.multiplyMatrices(nbWorldMat, ringHelper.matrix);
      spiralRingMatrices.push(ringLocalMat.clone());
    }

    // Resting yellow wooden pencil beside notebook
    if (!isSleeperSpot) {
      const pencil = new THREE.Mesh(geos.pencil, shared.pencilWoodMat);
      pencil.rotation.z = Math.PI / 2;
      pencil.rotation.y = 0.22;
      pencil.position.set(0.16, 0.004, 0.04);
      nbGroup.add(pencil);
    }
    group.add(nbGroup);

    // Closed detailed textbook (colored cover + recessed white page block + spine band)
    const tbGroup = new THREE.Group();
    tbGroup.position.set(
      sx + (seatIdx === 0 ? -0.28 : 0.28),
      deskH + 0.015,
      deskZ - (isSleeperSpot ? 0.11 : 0.07),
    );
    tbGroup.rotation.y = seatIdx === 0 ? -0.09 : 0.10;
    tbGroup.add(new THREE.Mesh(geos.tbPages, shared.pageMat));
    const coverTop = new THREE.Mesh(geos.tbCover, bookMat);
    coverTop.position.y = 0.012;
    const coverBot = new THREE.Mesh(geos.tbCover, bookMat);
    coverBot.position.y = -0.012;
    const spine = new THREE.Mesh(geos.tbSpine, bookMat);
    spine.position.x = -0.079;
    tbGroup.add(coverTop, coverBot, spine);
    group.add(tbGroup);

    // Under-desk stacked extra book on shelf
    const shelfBook = new THREE.Mesh(geos.shelfBook, bookMat);
    shelfBook.position.set(sx * 0.9, 0.605, deskZ);
    group.add(shelfBook);

    // Sculpted LatheGeometry tapered water bottle OR zippered pencil pouch on outer corner
    if ((benchIndex + seatIdx) % 3 === 0) {
      const bottleMat = seatIdx === 0 ? shared.bottleBlueMat : shared.bottleRedMat;
      const bGrp = new THREE.Group();
      bGrp.position.set(sx + (seatIdx === 0 ? -0.37 : 0.37), deskH, deskZ - 0.13);
      const bMesh = new THREE.Mesh(geos.bottle, bottleMat);
      bMesh.castShadow = castShadow;
      bGrp.add(bMesh);
      const cap = new THREE.Mesh(geos.bottleCap, brassMat);
      cap.position.y = 0.172;
      bGrp.add(cap);
      const loop = new THREE.Mesh(geos.bottleLoop, darkWoodMat);
      loop.position.set(0.018, 0.172, 0);
      bGrp.add(loop);
      group.add(bGrp);
    } else if ((benchIndex + seatIdx) % 2 === 1 && !isSleeperSpot) {
      const pouch = new THREE.Group();
      pouch.position.set(sx + (seatIdx === 0 ? 0.19 : -0.19), deskH + 0.015, deskZ - 0.12);
      const pBody = new THREE.Mesh(geos.pouchBody, shared.pouchMat);
      pBody.rotation.z = Math.PI / 2;
      pBody.scale.set(1, 1, 1.35);
      pouch.add(pBody);
      const zip = new THREE.Mesh(geos.pouchZip, brassMat);
      zip.position.y = 0.022;
      pouch.add(zip);
      group.add(pouch);
    }
  }

  // 7. Sculpted Hanging School Backpack hooked neatly onto outer side of alternating benches
  if (benchIndex % 2 === 0) {
    const bagSide = coord.col === 2 ? 1 : -1;
    const bagMat = shared.bagMats[benchIndex % shared.bagMats.length];
    const bag = new THREE.Group();
    bag.position.set(bagSide * (w * 0.48 + 0.072), 0.36, deskZ - 0.02);
    const body = new THREE.Mesh(geos.bagBody, bagMat);
    body.castShadow = castShadow;
    bag.add(body);
    const domeTop = new THREE.Mesh(geos.bagDome, bagMat);
    domeTop.rotation.x = Math.PI / 2;
    domeTop.position.y = 0.15;
    bag.add(domeTop);
    const pocket = new THREE.Mesh(geos.bagPocket, darkWoodMat);
    pocket.position.set(bagSide * 0.064, -0.05, 0);
    bag.add(pocket);
    const buckle = new THREE.Mesh(geos.bagBuckle, brassMat);
    buckle.position.set(bagSide * 0.085, 0.01, 0);
    bag.add(buckle);
    const topLoop = new THREE.Mesh(geos.bagLoop, darkWoodMat);
    topLoop.position.set(-bagSide * 0.01, 0.20, 0);
    bag.add(topLoop);
    const hook = new THREE.Mesh(geos.bagHook, brassMat);
    hook.rotation.z = Math.PI / 2;
    hook.position.set(-bagSide * 0.04, 0.18, 0);
    bag.add(hook);
    group.add(bag);
  }

  return group;
}

/**
 * Builds the complete enclosed, high-detail Ricks-Clips-styled 3D Classroom (Room 204).
 */
export function buildBangladeshiClassroom(
  renderer: THREE.WebGLRenderer,
  initialEnv: EnvironmentMode,
  enableShadows: boolean,
): RoomHandles {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const ceilingFans: THREE.Group[] = [];
  const treeCanopies: THREE.Object3D[] = [];
  const tubeLights: THREE.PointLight[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const W = ROOM_BOUNDS.width; // 9.6
  const D = ROOM_BOUNDS.depth; // 10.8
  const H = ROOM_BOUNDS.roofH; // 3.6
  const halfW = W / 2; // 4.8

  // --- PAINTERLY MULTI-TONE PBR MATERIALS WITH BUMP MAPS ---
  const floorPair = createPaintedTerrazzoFloor(disposables, maxAniso);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorPair.map,
    bumpMap: floorPair.bumpMap,
    bumpScale: 0.014,
    roughness: 0.50, // Satin-honed terrazzo mosaic sheen without harsh white glare
    metalness: 0.03,
  });

  const wallPairWide = createPaintedPlasterWall(disposables, maxAniso, 3);
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wallPairWide.map,
    bumpMap: wallPairWide.bumpMap,
    bumpScale: 0.015,
    roughness: 0.88,
    metalness: 0.0,
  });

  const upperPlasterMat = new THREE.MeshStandardMaterial({
    color: '#ECE7D5',
    bumpMap: wallPairWide.bumpMap,
    bumpScale: 0.012,
    roughness: 0.88,
  });
  const dadoPaintMat = new THREE.MeshStandardMaterial({
    color: '#527968',
    bumpMap: wallPairWide.bumpMap,
    bumpScale: 0.012,
    roughness: 0.8,
  });
  const dadoTrimMat = new THREE.MeshStandardMaterial({
    color: '#395547',
    roughness: 0.65,
  });

  const ceilingTex = createPaintedCeiling(disposables, maxAniso);
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ceilingTex,
    roughness: 0.92,
  });
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#E3DEC8',
    roughness: 0.88,
  });

  const woodPair = createPaintedWood(disposables, maxAniso, '#804D2E', '#4C2916', '#B07346');
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodPair.map,
    bumpMap: woodPair.bumpMap,
    bumpScale: 0.018,
    roughness: 0.42, // Satin-varnished seasoned teak sheen
    metalness: 0.04,
  });
  const darkWoodPair = createPaintedWood(disposables, maxAniso, '#52301D', '#321B0F', '#6D422A');
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: darkWoodPair.map,
    bumpMap: darkWoodPair.bumpMap,
    bumpScale: 0.014,
    roughness: 0.56,
    metalness: 0.04,
  });

  const shutterGreenMat = new THREE.MeshStandardMaterial({
    color: '#245844',
    bumpMap: woodPair.bumpMap,
    bumpScale: 0.01,
    roughness: 0.58,
    metalness: 0.05,
  });
  const ironGrillMat = new THREE.MeshStandardMaterial({
    color: '#28252B',
    roughness: 0.34,
    metalness: 0.76,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#CFC8B8',
    bumpMap: floorPair.bumpMap,
    bumpScale: 0.01,
    roughness: 0.82,
  });
  const whiteMetalMat = new THREE.MeshStandardMaterial({
    color: '#F6F2E8',
    roughness: 0.28,
    metalness: 0.32,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#D8AB4E',
    roughness: 0.22,
    metalness: 0.85,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#2E2B33',
    roughness: 0.38,
    metalness: 0.62,
  });

  const notebookTex = createNotebookPageTexture(disposables, maxAniso);
  const notebookMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: notebookTex,
    roughness: 0.86,
  });

  const shadowTex = createContactShadowTexture(disposables);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });

  const haloTex = createGlowHaloTexture(disposables);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.46,
  });

  // 1. FLOOR (Polished Painterly Terrazzo Mosaic)
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, D / 2);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // 2. SOLID ENCLOSED ROOF + RCC CEILING CROSS-BEAMS + MOULDINGS
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.18, D + 0.4), ceilingMat);
  roofMesh.position.set(0, H + 0.09, D / 2);
  roofMesh.receiveShadow = true;
  root.add(roofMesh);

  for (const bz of [1.85, 4.45, 7.05, 9.55]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W, 0.24, 0.28), beamMat);
    beam.position.set(0, H - 0.12, bz);
    root.add(beam);
    // Warm wooden underside accent strip on beam
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W, 0.03, 0.30), darkWoodMat);
    trim.position.set(0, H - 0.24, bz);
    root.add(trim);
  }

  // Ceiling perimeter crown cornice
  for (const [sx, sz, px, pz] of [
    [W, 0.14, 0, 0.07],
    [W, 0.14, 0, D - 0.07],
    [0.14, D, -halfW + 0.07, D / 2],
    [0.14, D, halfW - 0.07, D / 2],
  ]) {
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.12, sz), beamMat);
    cornice.position.set(px, H - 0.06, pz);
    root.add(cornice);
  }

  // 3. THREE SPINNING WHITE & BRASS 3-BLADE CEILING FANS (shared geometries)
  const fanGeos: FanSharedGeos = {
    canopy: new THREE.CylinderGeometry(0.055, 0.10, 0.08, 16),
    collarRing: new THREE.TorusGeometry(0.042, 0.008, 8, 16),
    rod: new THREE.CylinderGeometry(0.016, 0.016, 0.54, 10),
    motor: new THREE.CylinderGeometry(0.165, 0.175, 0.09, 20),
    rim: new THREE.TorusGeometry(0.17, 0.012, 8, 24),
    cap: new THREE.CylinderGeometry(0.06, 0.04, 0.032, 14),
    bracket: new THREE.BoxGeometry(0.15, 0.014, 0.058),
    blade: new THREE.BoxGeometry(0.58, 0.012, 0.135),
    bladeTip: new THREE.CylinderGeometry(0.068, 0.068, 0.013, 12),
  };
  disposables.push(...Object.values(fanGeos));

  for (const fz of [3.15, 5.75, 8.35]) {
    const { group, rotor } = buildCeilingFan(0, fz, H, whiteMetalMat, brassMat, darkMetalMat, fanGeos);
    root.add(group);
    ceilingFans.push(rotor);
  }

  // 4. FOUR WARM GLOWING CLASSROOM FIXTURES WITH REAL LIGHT POOLS & SOFT HALOS (shared geometries)
  const tubeGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFFDF5',
    emissive: '#FFE5B4',
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const sRodGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.28, 6);
  const battenGeo = new THREE.BoxGeometry(0.11, 0.05, 1.28);
  const brassCapGeo = new THREE.BoxGeometry(0.12, 0.06, 0.05);
  const tubeGeo = new THREE.CylinderGeometry(0.020, 0.020, 1.18, 10);
  disposables.push(tubeGlowMat, sRodGeo, battenGeo, brassCapGeo, tubeGeo);

  for (const lx of [-2.45, 2.45]) {
    for (const lz of [3.1, 7.5]) {
      const fixture = new THREE.Group();
      fixture.position.set(lx, H - 0.28, lz);
      for (const rz of [-0.45, 0.45]) {
        const sRod = new THREE.Mesh(sRodGeo, whiteMetalMat);
        sRod.position.set(0, 0.14, rz);
        fixture.add(sRod);
      }
      const batten = new THREE.Mesh(battenGeo, whiteMetalMat);
      fixture.add(batten);
      const brassCapL = new THREE.Mesh(brassCapGeo, brassMat);
      brassCapL.position.z = -0.64;
      const brassCapR = new THREE.Mesh(brassCapGeo, brassMat);
      brassCapR.position.z = 0.64;
      fixture.add(brassCapL, brassCapR);

      const tube = new THREE.Mesh(tubeGeo, tubeGlowMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.y = -0.035;
      fixture.add(tube);

      // Soft warm glowing halo sprite around lamp
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(1.5, 0.85, 1);
      halo.position.y = -0.06;
      fixture.add(halo);
      root.add(fixture);

      const pt = new THREE.PointLight('#FFF2D8', 0.96, 8.6, 1.6);
      pt.position.set(lx, H - 0.52, lz);
      root.add(pt);
      tubeLights.push(pt);
    }
  }

  // 5. FRONT WALL (Z = 0) — Bevelled Chalkboard, School Crest, Wall Clock, Notice Board
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, H, 0.18), wallMat);
  frontWall.position.set(0, H / 2, -0.09);
  frontWall.receiveShadow = true;
  root.add(frontWall);

  // Physical wood chair-rail moulding & perimeter skirting baseboard across front wall
  const frontRail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, 0.035), darkWoodMat);
  frontRail.position.set(0, 1.14, 0.015);
  root.add(frontRail);
  const frontSkirting = new THREE.Mesh(new THREE.BoxGeometry(W, 0.11, 0.032), darkWoodMat);
  frontSkirting.position.set(0, 0.055, 0.016);
  root.add(frontSkirting);

  const bbCanvas = document.createElement('canvas');
  bbCanvas.width = 1024;
  bbCanvas.height = 440;
  paintBlackboardCanvas(bbCanvas, initialEnv, initialEnv === 'free' ? 1 : 0.08, null);
  const bbTex = registerColorTexture(bbCanvas, disposables, maxAniso);
  const blackboardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bbTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  const bbW = 4.65;
  const bbH = 1.78;
  const bbY = 1.90;
  // Double-stepped moulded mahogany frame + 4 polished brass corner brackets
  const bbOuterFrame = new THREE.Mesh(new THREE.BoxGeometry(bbW + 0.28, bbH + 0.28, 0.052), darkWoodMat);
  bbOuterFrame.position.set(-0.2, bbY, 0.026);
  root.add(bbOuterFrame);
  const bbFrame = new THREE.Mesh(new THREE.BoxGeometry(bbW + 0.18, bbH + 0.18, 0.075), woodMat);
  bbFrame.position.set(-0.2, bbY, 0.038);
  root.add(bbFrame);

  const bbTrim = new THREE.Mesh(new THREE.BoxGeometry(bbW + 0.28, 0.038, 0.09), brassMat);
  bbTrim.position.set(-0.2, bbY + bbH / 2 + 0.12, 0.045);
  root.add(bbTrim);

  const cornerBracketGeo = new THREE.BoxGeometry(0.14, 0.14, 0.022);
  disposables.push(cornerBracketGeo);
  for (const cx of [-1, 1]) {
    for (const cy of [-1, 1]) {
      const br = new THREE.Mesh(cornerBracketGeo, brassMat);
      br.position.set(-0.2 + cx * (bbW / 2 + 0.08), bbY + cy * (bbH / 2 + 0.08), 0.078);
      root.add(br);
    }
  }

  const bbFace = new THREE.Mesh(new THREE.PlaneGeometry(bbW, bbH), blackboardMat);
  bbFace.position.set(-0.2, bbY, 0.078);
  root.add(bbFace);

  // Chalk ledge + two-tone felt duster + wooden pointer stick + colored chalk sticks
  const chalkTray = new THREE.Mesh(new THREE.BoxGeometry(bbW + 0.26, 0.06, 0.16), woodMat);
  chalkTray.position.set(-0.2, bbY - bbH / 2 - 0.06, 0.105);
  root.add(chalkTray);
  const trayLip = new THREE.Mesh(new THREE.BoxGeometry(bbW + 0.26, 0.022, 0.02), darkWoodMat);
  trayLip.position.set(-0.2, bbY - bbH / 2 - 0.022, 0.175);
  root.add(trayLip);

  const dusterTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.062), darkWoodMat);
  dusterTop.position.set(-1.35, bbY - bbH / 2 + 0.002, 0.12);
  const dusterFeltMat = new THREE.MeshStandardMaterial({ color: '#8E948F', roughness: 0.96 });
  disposables.push(dusterFeltMat);
  const dusterFelt = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.022, 0.058), dusterFeltMat);
  dusterFelt.position.set(-1.35, bbY - bbH / 2 - 0.022, 0.12);
  root.add(dusterTop, dusterFelt);

  // Wooden teaching pointer stick resting along right half of chalk tray
  const pointerStick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.88, 8), woodMat);
  pointerStick.rotation.z = Math.PI / 2;
  pointerStick.position.set(0.88, bbY - bbH / 2 - 0.018, 0.13);
  root.add(pointerStick);

  const chalkColors = ['#FAF8F2', '#FAF8F2', '#FFE08A', '#9EDAF5'];
  for (let c = 0; c < chalkColors.length; c++) {
    const cMat = new THREE.MeshStandardMaterial({ color: chalkColors[c], roughness: 0.94 });
    disposables.push(cMat);
    const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 8), cMat);
    chalk.rotation.z = Math.PI / 2;
    chalk.position.set(-0.6 + c * 0.14, bbY - bbH / 2 - 0.020, 0.12);
    root.add(chalk);
  }

  // School Motto & Crest Plaque above chalkboard with brass trim bar
  const crestTex = createCrestPlaqueTexture(disposables, maxAniso);
  const crestFrame = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.58, 0.058), darkWoodMat);
  crestFrame.position.set(-0.2, 3.16, 0.029);
  root.add(crestFrame);
  const crestBrassTop = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.024, 0.068), brassMat);
  crestBrassTop.position.set(-0.2, 3.455, 0.032);
  root.add(crestBrassTop);
  const crestFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.46, 0.45),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: crestTex, roughness: 0.52 }),
  );
  crestFace.position.set(-0.2, 3.16, 0.061);
  root.add(crestFace);

  // Wall Clock on front-left with sculpted 3D hands & glazed glass cover
  const clockTex = createWallClockTexture(disposables, maxAniso);
  const clockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.06, 28), darkWoodMat);
  clockBody.rotation.x = Math.PI / 2;
  clockBody.position.set(-3.45, 2.70, 0.030);
  root.add(clockBody);
  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.014, 10, 32), brassMat);
  clockRim.position.set(-3.45, 2.70, 0.060);
  root.add(clockRim);
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 28),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: clockTex, roughness: 0.36 }),
  );
  clockFace.position.set(-3.45, 2.70, 0.061);
  root.add(clockFace);
  // 3D Clock center pin + subtle translucent glass dial cover
  const clockPin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 12), brassMat);
  clockPin.rotation.x = Math.PI / 2;
  clockPin.position.set(-3.45, 2.70, 0.068);
  const clockGlassMat = new THREE.MeshStandardMaterial({
    color: '#F5FBFF',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.16,
  });
  disposables.push(clockGlassMat);
  const clockGlass = new THREE.Mesh(new THREE.CircleGeometry(0.228, 28), clockGlassMat);
  clockGlass.position.set(-3.45, 2.70, 0.074);
  root.add(clockPin, clockGlass);

  // Vintage Wooden School Intercom / Bell Speaker Box on front-right upper wall
  const speakerGrp = new THREE.Group();
  speakerGrp.position.set(3.96, 3.04, 0.055);
  speakerGrp.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.11), darkWoodMat));
  const spkGrilleMat = new THREE.MeshStandardMaterial({ color: '#332820', roughness: 0.85 });
  disposables.push(spkGrilleMat);
  const spkFace = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.28, 0.02), spkGrilleMat);
  spkFace.position.z = 0.05;
  speakerGrp.add(spkFace);
  for (let s = -2; s <= 2; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.014), brassMat);
    slat.position.set(0, s * 0.045, 0.062);
    speakerGrp.add(slat);
  }
  root.add(speakerGrp);

  // Framed Notice Board on front-right with brass corner pins
  const noticeTex = createNoticeBoardTexture(disposables, maxAniso);
  const noticeFrame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.20, 0.065), darkWoodMat);
  noticeFrame.position.set(3.34, 1.98, 0.032);
  root.add(noticeFrame);
  const noticeFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 1.08),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: noticeTex, roughness: 0.78 }),
  );
  noticeFace.position.set(3.34, 1.98, 0.068);
  root.add(noticeFace);

  // 6. RAISED CONCRETE TEACHER DAIS + WOODEN TEACHER TABLE + CORNER BOOKSHELF & GLOBE
  const daisH = ROOM_BOUNDS.daisHeight; // 0.16
  const dais = new THREE.Mesh(new THREE.BoxGeometry(7.7, daisH, ROOM_BOUNDS.daisDepth), concreteMat);
  dais.position.set(-0.2, daisH / 2, ROOM_BOUNDS.daisDepth / 2);
  dais.receiveShadow = true;
  root.add(dais);
  // Dark wood nosing strip along front edge of dais
  const daisEdge = new THREE.Mesh(new THREE.BoxGeometry(7.72, 0.035, 0.045), darkWoodMat);
  daisEdge.position.set(-0.2, daisH - 0.012, ROOM_BOUNDS.daisDepth);
  root.add(daisEdge);

  // Teacher Desk positioned cleanly at X = 2.65, Z = 1.15 (strictly clear of faculty pacing!)
  const tDesk = new THREE.Group();
  tDesk.position.set(2.65, daisH, 1.15);
  tDesk.userData.solid = 'teacher-desk';
  const tShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.95), shadowMat);
  tShadow.rotation.x = -Math.PI / 2;
  tShadow.position.set(0, 0.008, 0);
  tDesk.add(tShadow);

  const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.052, 0.72), woodMat);
  tTop.position.y = 0.76;
  tTop.castShadow = enableShadows;
  tTop.receiveShadow = true;
  tDesk.add(tTop);
  const tFront = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.54, 0.032), darkWoodMat);
  tFront.position.set(0, 0.46, 0.30);
  tDesk.add(tFront);
  // Side drawer pedestal + brass handles
  const tDrawer = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.56), darkWoodMat);
  tDrawer.position.set(0.36, 0.50, 0);
  tDesk.add(tDrawer);
  for (const dy of [0.39, 0.56]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), brassMat);
    knob.position.set(0.36, dy, -0.29);
    tDesk.add(knob);
  }
  for (const [lx, lz] of [
    [-0.54, -0.30],
    [0.54, -0.30],
    [-0.54, 0.30],
    [0.54, 0.30],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.74, 0.06), darkWoodMat);
    leg.position.set(lx, 0.37, lz);
    tDesk.add(leg);
  }
  // Sculpted Teacher Desk Props: Attendance register, exam paper stack, wooden ruler, chalk box, brass bell, ceramic tea mug & banker's lamp!
  const regMat = new THREE.MeshStandardMaterial({ color: '#7D2824', roughness: 0.62 });
  const examPaperMat = new THREE.MeshStandardMaterial({ color: '#FAF6EA', roughness: 0.86 });
  const rulerMat = new THREE.MeshStandardMaterial({ color: '#C89B54', roughness: 0.45 });
  disposables.push(regMat, examPaperMat, rulerMat);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.034, 0.24), regMat);
  reg.position.set(-0.22, 0.80, 0.04);
  reg.rotation.y = 0.08;
  tDesk.add(reg);

  // Stack of graded exam sheets & brass-edged wooden ruler beside register
  const paperStack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.28), examPaperMat);
  paperStack.position.set(0.06, 0.797, -0.06);
  paperStack.rotation.y = -0.12;
  tDesk.add(paperStack);
  const deskRuler = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.008, 0.034), rulerMat);
  deskRuler.position.set(-0.18, 0.790, 0.23);
  deskRuler.rotation.y = 0.05;
  tDesk.add(deskRuler);

  const chalkBoxMat = new THREE.MeshStandardMaterial({ color: '#D4B47A', roughness: 0.72 });
  disposables.push(chalkBoxMat);
  const chalkBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.11), chalkBoxMat);
  chalkBox.position.set(0.32, 0.825, -0.10);
  tDesk.add(chalkBox);

  // Turned LatheGeometry Brass School Bell + Dark Wood Handle
  const bellPts = [
    new THREE.Vector2(0.052, 0),
    new THREE.Vector2(0.044, 0.015),
    new THREE.Vector2(0.034, 0.042),
    new THREE.Vector2(0.014, 0.068),
    new THREE.Vector2(0.012, 0.082),
  ];
  const bellGroup = new THREE.Group();
  bellGroup.position.set(0.12, 0.786, 0.16);
  bellGroup.add(new THREE.Mesh(new THREE.LatheGeometry(bellPts, 16), brassMat));
  const bellHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.075, 10), darkWoodMat);
  bellHandle.position.y = 0.115;
  bellGroup.add(bellHandle);
  tDesk.add(bellGroup);

  // Sculpted Glazed Ceramic Tea Mug + Torus Handle + Tea Surface
  const mugMat = new THREE.MeshStandardMaterial({ color: '#F2E8D4', roughness: 0.22, metalness: 0.05 });
  const mugPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.036, 0.004),
    new THREE.Vector2(0.040, 0.045),
    new THREE.Vector2(0.039, 0.092),
    new THREE.Vector2(0.034, 0.092),
    new THREE.Vector2(0.034, 0.014),
    new THREE.Vector2(0, 0.014),
  ];
  const mugGroup = new THREE.Group();
  mugGroup.position.set(-0.42, 0.786, -0.14);
  mugGroup.add(new THREE.Mesh(new THREE.LatheGeometry(mugPts, 16), mugMat));
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 14, Math.PI), mugMat);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.038, 0.048, 0);
  mugGroup.add(mugHandle);
  const teaDisk = new THREE.Mesh(
    new THREE.CircleGeometry(0.033, 14),
    new THREE.MeshStandardMaterial({ color: '#5A3219', roughness: 0.14 }),
  );
  teaDisk.rotation.x = -Math.PI / 2;
  teaDisk.position.y = 0.078;
  mugGroup.add(teaDisk);
  tDesk.add(mugGroup);

  // Classic Banker's Desk Lamp (brass pedestal + curved neck + emerald glass shade)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(0.42, 0.786, 0.15);
  lampGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 0.025, 16), brassMat));
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.28, 10), brassMat);
  lampStem.position.y = 0.15;
  lampGroup.add(lampStem);
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.088, 0.075, 16),
    new THREE.MeshStandardMaterial({
      color: '#1D6B4A',
      emissive: '#287D55',
      emissiveIntensity: 0.45,
      roughness: 0.22,
    }),
  );
  lampShade.position.set(-0.04, 0.29, -0.02);
  lampShade.rotation.z = 0.22;
  lampGroup.add(lampShade);
  tDesk.add(lampGroup);

  root.add(tDesk);

  // Wooden Teacher Chair tucked neatly behind desk (X = 2.65, Z = 0.58)
  const tChair = new THREE.Group();
  tChair.position.set(2.65, daisH, 0.58);
  tChair.userData.solid = 'teacher-chair';
  const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), woodMat);
  cSeat.position.y = 0.46;
  tChair.add(cSeat);
  const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.04), woodMat);
  cBack.position.set(0, 0.70, -0.20);
  tChair.add(cBack);
  for (const [lx, lz] of [
    [-0.19, -0.18],
    [0.19, -0.18],
    [-0.19, 0.18],
    [0.19, 0.18],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.045), darkWoodMat);
    leg.position.set(lx, 0.23, lz);
    tChair.add(leg);
  }
  root.add(tChair);

  // Front-Left Wooden Classroom Bookshelf with Textbooks, Desktop Globe & Physics Prism (X = -4.22, Z = 0.52)
  const shelf = new THREE.Group();
  shelf.position.set(-4.22, 0, 0.52);
  shelf.userData.solid = 'bookshelf';
  const shBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.56, 0.04), darkWoodMat);
  shBack.position.set(0, 0.78, -0.18);
  shelf.add(shBack);
  for (const sx of [-0.44, 0.44]) {
    const sideP = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.56, 0.40), darkWoodMat);
    sideP.position.set(sx, 0.78, 0);
    shelf.add(sideP);
  }
  for (const sy of [0.06, 0.46, 0.86, 1.24, 1.56]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.40), woodMat);
    plank.position.set(0, sy, 0);
    shelf.add(plank);
  }
  // Rows of colorful textbooks inside bookshelf (shared materials & geometries)
  const spineCols = ['#8B2E2B', '#285C47', '#2D4E78', '#A86E22', '#523C6E', '#7A432C', '#2E6A6E'];
  const spineMats = spineCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
  const shelfBookGeos = [0, 1, 2].map((k) => new THREE.BoxGeometry(0.068, 0.22 + k * 0.035, 0.24));
  disposables.push(...spineMats, ...shelfBookGeos);
  for (let row = 0; row < 3; row++) {
    const by = 0.08 + row * 0.40;
    for (let b = 0; b < 9; b++) {
      const hIdx = b % 3;
      const bh = 0.22 + hIdx * 0.035;
      const bk = new THREE.Mesh(shelfBookGeos[hIdx], spineMats[(row * 5 + b) % spineMats.length]);
      bk.position.set(-0.34 + b * 0.082, by + bh / 2, 0.02);
      shelf.add(bk);
    }
  }
  // Hand-Painted Desktop World Globe resting on top of bookshelf
  const globeTex = createGlobeTexture(disposables, maxAniso);
  const globeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: globeTex,
    roughness: 0.32,
    metalness: 0.08,
  });
  disposables.push(globeMat);
  const globeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.04, 16), brassMat);
  globeBase.position.set(-0.22, 1.60, 0);
  shelf.add(globeBase);
  const globeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 10), brassMat);
  globeStem.position.set(-0.22, 1.68, 0);
  shelf.add(globeStem);
  const globeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 18), globeMat);
  globeOrb.position.set(-0.22, 1.82, 0);
  globeOrb.rotation.z = 0.34;
  globeOrb.rotation.y = 0.65;
  shelf.add(globeOrb);
  const globeRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.011, 8, 24), brassMat);
  globeRing.position.set(-0.22, 1.82, 0);
  globeRing.rotation.z = 0.34;
  shelf.add(globeRing);

  // Brass Newton's Cradle Physics Demo & Glass Optical Prism beside globe!
  const cradle = new THREE.Group();
  cradle.position.set(0.10, 1.58, 0.02);
  cradle.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.14), darkWoodMat));
  const steelMat = new THREE.MeshStandardMaterial({ color: '#CFD6DE', roughness: 0.16, metalness: 0.92 });
  const ballGeoSmall = new THREE.SphereGeometry(0.017, 12, 10);
  const postGeoSmall = new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6);
  const railGeoSmall = new THREE.CylinderGeometry(0.005, 0.005, 0.20, 6);
  const wireGeoSmall = new THREE.CylinderGeometry(0.0015, 0.0015, 0.10, 4);
  disposables.push(steelMat, ballGeoSmall, postGeoSmall, railGeoSmall, wireGeoSmall);
  for (const sx of [-0.095, 0.095]) {
    for (const sz of [-0.052, 0.052]) {
      const p = new THREE.Mesh(postGeoSmall, brassMat);
      p.position.set(sx, 0.09, sz);
      cradle.add(p);
    }
  }
  for (const sz of [-0.052, 0.052]) {
    const rail = new THREE.Mesh(railGeoSmall, brassMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.17, sz);
    cradle.add(rail);
  }
  for (let bi = -2; bi <= 2; bi++) {
    const bx = bi * 0.035;
    const b = new THREE.Mesh(ballGeoSmall, steelMat);
    b.position.set(bx, 0.072, 0);
    cradle.add(b);
    const w = new THREE.Mesh(wireGeoSmall, darkMetalMat);
    w.position.set(bx, 0.12, 0);
    cradle.add(w);
  }
  shelf.add(cradle);

  const prismMat = new THREE.MeshStandardMaterial({
    color: '#D8F1FA',
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.80,
  });
  disposables.push(prismMat);
  const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.13, 3), prismMat);
  prism.position.set(0.32, 1.645, 0.03);
  shelf.add(prism);
  root.add(shelf);

  // Sculpted LatheGeometry Terracotta Planter Pot + Arching Layered Tropical Fern Fronds
  const plantGroup = new THREE.Group();
  plantGroup.position.set(-4.35, 0, 1.72);
  plantGroup.userData.solid = 'plant-pot';
  const potPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.135, 0),
    new THREE.Vector2(0.178, 0.24),
    new THREE.Vector2(0.195, 0.26),
    new THREE.Vector2(0.195, 0.305),
    new THREE.Vector2(0.172, 0.305),
    new THREE.Vector2(0.160, 0.24),
    new THREE.Vector2(0, 0.24),
  ];
  const pot = new THREE.Mesh(
    new THREE.LatheGeometry(potPts, 18),
    new THREE.MeshStandardMaterial({ color: '#A85438', roughness: 0.72 }),
  );
  pot.castShadow = enableShadows;
  plantGroup.add(pot);
  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.165, 16),
    new THREE.MeshStandardMaterial({ color: '#3E2B1E', roughness: 0.95 }),
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.265;
  plantGroup.add(soil);

  const fernMat1 = new THREE.MeshStandardMaterial({ color: '#2B6E3E', roughness: 0.68 });
  const fernMat2 = new THREE.MeshStandardMaterial({ color: '#428A4E', roughness: 0.64 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
    const rOut = 0.22 + (i % 3) * 0.08;
    const hPeak = 0.56 + (i % 3) * 0.11;
    const frondCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.26, 0),
      new THREE.Vector3(Math.cos(a) * rOut * 0.45, hPeak, Math.sin(a) * rOut * 0.45),
      new THREE.Vector3(Math.cos(a) * rOut, hPeak - 0.14, Math.sin(a) * rOut),
    ]);
    const frond = new THREE.Mesh(
      new THREE.TubeGeometry(frondCurve, 10, 0.022, 6, false),
      i % 2 === 0 ? fernMat1 : fernMat2,
    );
    frond.scale.set(1, 0.65, 1);
    plantGroup.add(frond);
  }
  root.add(plantGroup);

  // Hanging Wooden Geometry Set-Square & T-Square on brass peg beside chalkboard!
  const setSquareShape = new THREE.Shape();
  setSquareShape.moveTo(0, 0);
  setSquareShape.lineTo(0.32, 0);
  setSquareShape.lineTo(0, 0.42);
  setSquareShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(0.06, 0.06);
  hole.lineTo(0.18, 0.06);
  hole.lineTo(0.06, 0.24);
  hole.closePath();
  setSquareShape.holes.push(hole);
  const setSquare = new THREE.Mesh(
    new THREE.ExtrudeGeometry(setSquareShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 }),
    woodMat,
  );
  setSquare.position.set(-2.98, 1.48, 0.035);
  root.add(setSquare);

  // 7. BACK WALL (Z = 10.8) — Solid wall, Skirting & Chair-Rail, Solar System Poster, Wooden Bag Rail
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, H, 0.18), wallMat);
  backWall.position.set(0, H / 2, D + 0.09);
  backWall.receiveShadow = true;
  root.add(backWall);

  const backSkirting = new THREE.Mesh(new THREE.BoxGeometry(W, 0.11, 0.032), darkWoodMat);
  backSkirting.position.set(0, 0.055, D - 0.016);
  const leftSkirting = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, D), darkWoodMat);
  leftSkirting.position.set(-halfW + 0.016, 0.055, D / 2);
  const rightSkirtingBack = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, D - 2.35), darkWoodMat);
  rightSkirtingBack.position.set(halfW - 0.016, 0.055, 2.35 + (D - 2.35) / 2);
  const rightChairRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, D - 2.35), darkWoodMat);
  rightChairRail.position.set(halfW - 0.018, 1.14, 2.35 + (D - 2.35) / 2);
  root.add(backSkirting, leftSkirting, rightSkirtingBack, rightChairRail);

  const solarTex = createSolarPosterTexture(disposables, maxAniso);
  const solarFrame = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.42, 0.05), darkWoodMat);
  solarFrame.position.set(0, 2.22, D - 0.025);
  root.add(solarFrame);
  const solarFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.84, 1.30),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: solarTex, roughness: 0.72 }),
  );
  solarFace.rotation.y = Math.PI;
  solarFace.position.set(0, 2.22, D - 0.055);
  root.add(solarFace);

  const bagRail = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.11, 0.04), darkWoodMat);
  bagRail.position.set(0, 1.24, D - 0.02);
  root.add(bagRail);
  for (const hx of [-2.4, -1.2, 0, 1.2, 2.4]) {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8), brassMat);
    peg.rotation.x = Math.PI / 2;
    peg.position.set(hx, 1.24, D - 0.055);
    root.add(peg);
  }

  // Wooden Trash Bin tucked in back-right corner (X = 4.32, Z = 10.28)
  const bin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.14, 0.42, 12),
    darkWoodMat,
  );
  bin.position.set(4.32, 0.21, 10.28);
  bin.userData.solid = 'trash-bin';
  root.add(bin);

  // 8. LEFT WALL (X = -4.8) — 3 Cutout Iron-Grilled Bangladeshi Veranda Windows + Sunlit Trees
  const winCentersZ = [2.65, 5.55, 8.45];
  const winW = 1.85;
  const winBot = 1.02;
  const winTop = 2.68;
  const wallT = 0.22;

  const leftSpandrel = new THREE.Mesh(new THREE.BoxGeometry(wallT, winBot, D + 0.2), dadoPaintMat);
  leftSpandrel.position.set(-halfW - wallT / 2, winBot / 2, D / 2);
  root.add(leftSpandrel);
  const leftDadoStripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, D), dadoTrimMat);
  leftDadoStripe.position.set(-halfW + 0.02, winBot - 0.025, D / 2);
  root.add(leftDadoStripe);

  const leftLintel = new THREE.Mesh(new THREE.BoxGeometry(wallT, H - winTop, D + 0.2), upperPlasterMat);
  leftLintel.position.set(-halfW - wallT / 2, winTop + (H - winTop) / 2, D / 2);
  root.add(leftLintel);

  const pierBounds: Array<[number, number]> = [
    [0, winCentersZ[0] - winW / 2],
    [winCentersZ[0] + winW / 2, winCentersZ[1] - winW / 2],
    [winCentersZ[1] + winW / 2, winCentersZ[2] - winW / 2],
    [winCentersZ[2] + winW / 2, D],
  ];
  for (const [z0, z1] of pierBounds) {
    const len = z1 - z0;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(wallT, winTop - winBot, len), upperPlasterMat);
    pier.position.set(-halfW - wallT / 2, (winTop + winBot) / 2, (z0 + z1) / 2);
    root.add(pier);
  }

  const wH = winTop - winBot;
  const sillGeo = new THREE.BoxGeometry(0.34, 0.065, winW + 0.16);
  const winHorizFrameGeo = new THREE.BoxGeometry(0.18, 0.07, winW);
  const mullionGeo = new THREE.BoxGeometry(0.16, wH, 0.065);
  const shutterGeo = new THREE.BoxGeometry(0.045, wH - 0.12, winW * 0.44);
  const hBarGeo = new THREE.CylinderGeometry(0.011, 0.011, winW - 0.08, 6);
  const vBarGeo = new THREE.CylinderGeometry(0.011, 0.011, wH - 0.08, 6);
  disposables.push(sillGeo, winHorizFrameGeo, mullionGeo, shutterGeo, hBarGeo, vBarGeo);

  const hBarMatrices: THREE.Matrix4[] = [];
  const vBarMatrices: THREE.Matrix4[] = [];
  const barHelper = new THREE.Object3D();

  for (const wz of winCentersZ) {
    const wCenterX = -halfW - wallT / 2;
    const wCenterY = (winTop + winBot) / 2;
    const wGroup = new THREE.Group();
    wGroup.position.set(wCenterX, wCenterY, wz);

    const sill = new THREE.Mesh(sillGeo, concreteMat);
    sill.position.set(0.04, -wH / 2 - 0.02, 0);
    wGroup.add(sill);

    const topF = new THREE.Mesh(winHorizFrameGeo, shutterGreenMat);
    topF.position.y = wH / 2 - 0.035;
    wGroup.add(topF);
    const botF = new THREE.Mesh(winHorizFrameGeo, shutterGreenMat);
    botF.position.y = -wH / 2 + 0.035;
    wGroup.add(botF);
    for (const sz of [-winW / 2 + 0.035, 0, winW / 2 - 0.035]) {
      const mullion = new THREE.Mesh(mullionGeo, shutterGreenMat);
      mullion.position.z = sz;
      wGroup.add(mullion);
    }

    // Collect iron security grill bar transforms for 2-draw-call InstancedMesh batching
    for (let gy = -wH * 0.36; gy <= wH * 0.37; gy += wH * 0.24) {
      barHelper.position.set(wCenterX + 0.02, wCenterY + gy, wz);
      barHelper.rotation.set(Math.PI / 2, 0, 0);
      barHelper.updateMatrix();
      hBarMatrices.push(barHelper.matrix.clone());
    }
    for (let gz = -winW * 0.4; gz <= winW * 0.41; gz += winW * 0.16) {
      barHelper.position.set(wCenterX + 0.02, wCenterY, wz + gz);
      barHelper.rotation.set(0, 0, 0);
      barHelper.updateMatrix();
      vBarMatrices.push(barHelper.matrix.clone());
    }

    // Open green wooden shutters angled outward
    for (const side of [-1, 1]) {
      const shutter = new THREE.Mesh(shutterGeo, shutterGreenMat);
      shutter.position.set(-0.28, 0, side * (winW / 2 + 0.16));
      shutter.rotation.y = side * 0.65;
      wGroup.add(shutter);
    }

    root.add(wGroup);
  }

  const hBarInst = new THREE.InstancedMesh(hBarGeo, ironGrillMat, hBarMatrices.length);
  hBarMatrices.forEach((m, i) => hBarInst.setMatrixAt(i, m));
  hBarInst.instanceMatrix.needsUpdate = true;
  hBarInst.computeBoundingSphere();
  root.add(hBarInst);

  const vBarInst = new THREE.InstancedMesh(vBarGeo, ironGrillMat, vBarMatrices.length);
  vBarMatrices.forEach((m, i) => vBarInst.setMatrixAt(i, m));
  vBarInst.instanceMatrix.needsUpdate = true;
  vBarInst.computeBoundingSphere();
  root.add(vBarInst);

  // Sunlit Veranda + Open Balustrade + Overhang Eaves + Warm Campus Courtyard Wing + Swaying Mango Trees
  const verandaFloor = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, D + 4), concreteMat);
  verandaFloor.position.set(-halfW - 1.5, -0.06, D / 2);
  root.add(verandaFloor);
  // Veranda low curb + molded concrete top handrail + InstancedMesh turned balusters!
  const verandaCurb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, D + 4), concreteMat);
  verandaCurb.position.set(-halfW - 2.75, 0.11, D / 2);
  const verandaCap = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.09, D + 4), concreteMat);
  verandaCap.position.set(-halfW - 2.75, 0.96, D / 2);
  const verandaEaves = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, D + 4), upperPlasterMat);
  verandaEaves.position.set(-halfW - 1.5, H + 0.06, D / 2);
  root.add(verandaCurb, verandaCap, verandaEaves);

  const balusterGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.72, 10);
  disposables.push(balusterGeo);
  const balusterCount = 34;
  const balusterInst = new THREE.InstancedMesh(balusterGeo, upperPlasterMat, balusterCount);
  const bHelper = new THREE.Object3D();
  for (let i = 0; i < balusterCount; i++) {
    bHelper.position.set(-halfW - 2.75, 0.56, -0.8 + i * ((D + 2.4) / balusterCount));
    bHelper.updateMatrix();
    balusterInst.setMatrixAt(i, bHelper.matrix);
  }
  balusterInst.instanceMatrix.needsUpdate = true;
  balusterInst.computeBoundingSphere();
  root.add(balusterInst);

  for (const pz of [1.4, 4.4, 7.4, 10.2]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, H, 0.24), upperPlasterMat);
    pillar.position.set(-halfW - 2.70, H / 2, pz);
    const pillarCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.32), concreteMat);
    pillarCap.position.set(-halfW - 2.70, H - 0.08, pz);
    root.add(pillar, pillarCap);
  }

  const skyBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(D + 20, 14),
    new THREE.MeshBasicMaterial({ color: '#CBE6F6' }),
  );
  skyBackdrop.rotation.y = Math.PI / 2;
  skyBackdrop.position.set(-halfW - 11.2, 3.6, D / 2);
  root.add(skyBackdrop);

  // Sunlit Bangladeshi terracotta school courtyard wing glimpsed through swaying mango trees!
  const courtyardTex = createCourtyardWallTexture(disposables, maxAniso);
  const courtyardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: courtyardTex,
    roughness: 0.86,
  });
  const courtyardRoofMat = new THREE.MeshStandardMaterial({ color: '#A64D34', roughness: 0.78 });
  disposables.push(courtyardMat, courtyardRoofMat);
  const courtyardWing = new THREE.Mesh(new THREE.PlaneGeometry(D + 10, 5.4), courtyardMat);
  courtyardWing.rotation.y = Math.PI / 2;
  courtyardWing.position.set(-halfW - 9.2, 2.5, D / 2);
  const courtyardRoof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, D + 10.4), courtyardRoofMat);
  courtyardRoof.position.set(-halfW - 9.0, 5.25, D / 2);
  root.add(courtyardWing, courtyardRoof);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5E412D', roughness: 0.9 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: '#397C42', roughness: 0.82 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: '#539B4D', roughness: 0.78 });
  const leafMat3 = new THREE.MeshStandardMaterial({ color: '#6AA852', roughness: 0.75 });
  disposables.push(trunkMat, leafMat1, leafMat2, leafMat3);
  for (const tz of [1.8, 5.2, 8.9]) {
    const tree = new THREE.Group();
    tree.position.set(-halfW - 4.9 - (tz % 2) * 0.6, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 3.0, 8), trunkMat);
    trunk.position.y = 1.5;
    tree.add(trunk);

    const canopy = new THREE.Group();
    canopy.position.y = 3.1;
    canopy.add(new THREE.Mesh(new THREE.DodecahedronGeometry(1.38, 1), leafMat1));
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.98, 1), leafMat2);
    c2.position.set(0.65, 0.35, 0.65);
    canopy.add(c2);
    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.90, 1), leafMat3);
    c3.position.set(-0.45, -0.25, -0.75);
    canopy.add(c3);
    tree.add(canopy);
    treeCanopies.push(canopy);
    root.add(tree);
  }

  // 9. RIGHT WALL (X = +4.8) — Panelled Corridor Doorway + Transom Louver + Electrical Conduit + Science Charts
  const doorZ0 = 1.25;
  const doorZ1 = 2.35;
  const doorH = 2.32;

  const rFront = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, doorZ0), wallMat);
  rFront.position.set(halfW + wallT / 2, H / 2, doorZ0 / 2);
  root.add(rFront);

  const rTop = new THREE.Mesh(new THREE.BoxGeometry(wallT, H - doorH, doorZ1 - doorZ0), upperPlasterMat);
  rTop.position.set(halfW + wallT / 2, doorH + (H - doorH) / 2, (doorZ0 + doorZ1) / 2);
  root.add(rTop);

  const rMainLen = D - doorZ1;
  const rMain = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, rMainLen), wallMat);
  rMain.position.set(halfW + wallT / 2, H / 2, doorZ1 + rMainLen / 2);
  root.add(rMain);

  // Framed Physics Optics Poster mounted cleanly on right wall center
  const physicsTex = createPhysicsPosterTexture(disposables, maxAniso);
  const physFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.32, 1.76), darkWoodMat);
  physFrame.position.set(halfW - 0.025, 2.08, 5.55);
  root.add(physFrame);
  const physFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.64, 1.20),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: physicsTex, roughness: 0.7 }),
  );
  physFace.rotation.y = -Math.PI / 2;
  physFace.position.set(halfW - 0.055, 2.08, 5.55);
  root.add(physFace);

  // Framed Periodic Table Poster balancing the rear-right wall!
  const periodicTex = createPeriodicPosterTexture(disposables, maxAniso);
  const perFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.32, 1.76), darkWoodMat);
  perFrame.position.set(halfW - 0.025, 2.08, 8.25);
  root.add(perFrame);
  const perFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.64, 1.20),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: periodicTex, roughness: 0.7 }),
  );
  perFace.rotation.y = -Math.PI / 2;
  perFace.position.set(halfW - 0.055, 2.08, 8.25);
  root.add(perFace);

  // Warm lit school corridor behind doorway with matching green dado & teak skirting (closed set)
  const corridorBack = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, H, 3.8),
    new THREE.MeshStandardMaterial({ color: '#DFD9C7', roughness: 0.9, side: THREE.BackSide }),
  );
  corridorBack.position.set(halfW + 1.32, H / 2, (doorZ0 + doorZ1) / 2);
  const corridorDado = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.12, 3.6), dadoPaintMat);
  corridorDado.position.set(halfW + 2.46, 0.56, (doorZ0 + doorZ1) / 2);
  const corridorRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 3.6), darkWoodMat);
  corridorRail.position.set(halfW + 2.45, 1.14, (doorZ0 + doorZ1) / 2);
  const corridorFloor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 3.6), concreteMat);
  corridorFloor.position.set(halfW + 1.32, 0.02, (doorZ0 + doorZ1) / 2);
  root.add(corridorBack, corridorDado, corridorRail, corridorFloor);

  const dFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.24, doorH + 0.42, 0.08), darkWoodMat);
  dFrameL.position.set(halfW + 0.08, (doorH + 0.42) / 2, doorZ0 + 0.04);
  root.add(dFrameL);
  const dFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.24, doorH + 0.42, 0.08), darkWoodMat);
  dFrameR.position.set(halfW + 0.08, (doorH + 0.42) / 2, doorZ1 - 0.04);
  root.add(dFrameR);
  const dFrameT = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, doorZ1 - doorZ0), darkWoodMat);
  dFrameT.position.set(halfW + 0.08, doorH - 0.04, (doorZ0 + doorZ1) / 2);
  root.add(dFrameT);

  // Ventilated wooden transom louver window above doorway
  const transomTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, doorZ1 - doorZ0), darkWoodMat);
  transomTop.position.set(halfW + 0.08, doorH + 0.39, (doorZ0 + doorZ1) / 2);
  root.add(transomTop);
  for (let l = 0; l < 4; l++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, doorZ1 - doorZ0 - 0.14), shutterGreenMat);
    louver.position.set(halfW - 0.01, doorH + 0.07 + l * 0.08, (doorZ0 + doorZ1) / 2);
    louver.rotation.z = 0.42;
    root.add(louver);
  }

  const doorW = doorZ1 - doorZ0 - 0.14;
  const doorPivot = new THREE.Group();
  doorPivot.position.set(halfW + 0.04, 0, doorZ0 + 0.07);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.055, doorH - 0.08, doorW), woodMat);
  doorPanel.position.set(0, (doorH - 0.08) / 2, doorW / 2);
  doorPivot.add(doorPanel);
  // Sculpted moulded recessed door panels, brass kickplate & brass handle plate
  for (const py of [0.62, 1.56]) {
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.64, doorW - 0.24), darkWoodMat);
    inset.position.set(0, py, doorW / 2);
    doorPivot.add(inset);
  }
  const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.16, doorW - 0.06), brassMat);
  kickPlate.position.set(0, 0.10, doorW / 2);
  doorPivot.add(kickPlate);
  const handlePlate = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.045), brassMat);
  handlePlate.position.set(-0.032, 1.04, doorW - 0.14);
  doorPivot.add(handlePlate);
  const doorHandle = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 10), brassMat);
  doorHandle.position.set(-0.052, 1.04, doorW - 0.14);
  doorPivot.add(doorHandle);
  doorPivot.rotation.y = initialEnv === 'joj' ? -0.22 : -0.05;
  root.add(doorPivot);

  // Switchboard with 3 ceiling fan regulators + vertical metal conduit pipe to ceiling
  const switchBoard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.25), whiteMetalMat);
  switchBoard.position.set(halfW - 0.02, 1.38, doorZ1 + 0.36);
  root.add(switchBoard);
  for (let r = 0; r < 3; r++) {
    const regKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.026, 10), darkMetalMat);
    regKnob.rotation.z = Math.PI / 2;
    regKnob.position.set(halfW - 0.046, 1.47 - r * 0.085, doorZ1 + 0.36);
    root.add(regKnob);
  }
  const conduitLen = H - 1.56;
  const conduitPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, conduitLen, 8), darkMetalMat);
  conduitPipe.position.set(halfW - 0.022, 1.56 + conduitLen / 2, doorZ1 + 0.36);
  root.add(conduitPipe);
  for (const cy of [1.85, 2.55, 3.20]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.045), brassMat);
    clip.position.set(halfW - 0.02, cy, doorZ1 + 0.36);
    root.add(clip);
  }

  // 10. TWELVE HIGH-DETAIL BANGLADESHI WOODEN LONG BENCHES (shared materials/geometries + instanced spiral rings)
  const notebookColors = ['#2C5E4F', '#8E3532', '#2E4C73', '#9A6B27', '#4F426E', '#3A6B5C'];
  const bagCols = ['#27496D', '#7D3030', '#2E5B45', '#8C5B23', '#493B6B', '#2C5C68'];
  const bw = BENCH_WIDTH;
  const deskH = ROOM_BOUNDS.benchDeskH;
  const seatH = ROOM_BOUNDS.benchSeatH;
  const bottleProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.028, 0.004),
    new THREE.Vector2(0.030, 0.025),
    new THREE.Vector2(0.029, 0.115),
    new THREE.Vector2(0.021, 0.145),
    new THREE.Vector2(0.017, 0.162),
    new THREE.Vector2(0, 0.162),
  ];

  const benchShared: BenchSharedAssets = {
    woodMat,
    darkWoodMat,
    brassMat,
    notebookMat,
    shadowMat,
    pageMat: new THREE.MeshStandardMaterial({ color: '#F5F0E4', roughness: 0.85 }),
    pencilWoodMat: new THREE.MeshStandardMaterial({ color: '#E2A93B', roughness: 0.6 }),
    pouchMat: new THREE.MeshStandardMaterial({ color: '#344F6B', roughness: 0.68 }),
    bottleBlueMat: new THREE.MeshStandardMaterial({ color: '#2A72A0', roughness: 0.22, metalness: 0.25 }),
    bottleRedMat: new THREE.MeshStandardMaterial({ color: '#C24D3C', roughness: 0.22, metalness: 0.25 }),
    notebookColorMats: notebookColors.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.68 })),
    bagMats: bagCols.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.80 })),
    geos: {
      contact: new THREE.PlaneGeometry(bw + 0.35, 1.15),
      deskTop: new THREE.BoxGeometry(bw, 0.036, 0.40),
      deskLip: new THREE.BoxGeometry(bw + 0.02, 0.014, 0.02),
      underShelf: new THREE.BoxGeometry(bw - 0.08, 0.024, 0.32),
      modesty: new THREE.BoxGeometry(bw - 0.06, 0.34, 0.026),
      seatPlank: new THREE.BoxGeometry(bw, 0.034, 0.28),
      backrestRail: new THREE.BoxGeometry(bw, 0.095, 0.024),
      backrestPost: new THREE.BoxGeometry(0.036, 0.36, 0.028),
      legFront: new THREE.BoxGeometry(0.055, deskH - 0.02, 0.055),
      legMid: new THREE.BoxGeometry(0.05, deskH - 0.02, 0.05),
      legRear: new THREE.BoxGeometry(0.055, seatH - 0.02, 0.055),
      baseRunner: new THREE.BoxGeometry(0.055, 0.05, 0.88),
      sideBar: new THREE.BoxGeometry(0.04, 0.05, 0.60),
      footboard: new THREE.BoxGeometry(bw - 0.08, 0.032, 0.09),
      nbPages: new THREE.BoxGeometry(0.27, 0.013, 0.19),
      nbCover: new THREE.BoxGeometry(0.282, 0.004, 0.20),
      pencil: new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6),
      tbPages: new THREE.BoxGeometry(0.155, 0.024, 0.205),
      tbCover: new THREE.BoxGeometry(0.162, 0.005, 0.212),
      tbSpine: new THREE.BoxGeometry(0.008, 0.028, 0.212),
      shelfBook: new THREE.BoxGeometry(0.20, 0.026, 0.18),
      bottle: new THREE.LatheGeometry(bottleProfile, 14),
      bottleCap: new THREE.CylinderGeometry(0.019, 0.020, 0.024, 12),
      bottleLoop: new THREE.TorusGeometry(0.014, 0.003, 6, 12),
      pouchBody: new THREE.CapsuleGeometry(0.022, 0.11, 6, 10),
      pouchZip: new THREE.BoxGeometry(0.11, 0.006, 0.008),
      bagBody: new THREE.BoxGeometry(0.115, 0.30, 0.24),
      bagDome: new THREE.CylinderGeometry(0.058, 0.058, 0.24, 10),
      bagPocket: new THREE.BoxGeometry(0.036, 0.14, 0.19),
      bagBuckle: new THREE.BoxGeometry(0.015, 0.022, 0.036),
      bagLoop: new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI),
      bagHook: new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6),
    },
  };
  disposables.push(
    benchShared.pageMat,
    benchShared.pencilWoodMat,
    benchShared.pouchMat,
    benchShared.bottleBlueMat,
    benchShared.bottleRedMat,
    ...benchShared.notebookColorMats,
    ...benchShared.bagMats,
    ...Object.values(benchShared.geos),
  );

  const spiralRingMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < BENCH_COORDS.length; i++) {
    const bench = buildBangladeshiLongBench(i, benchShared, enableShadows, spiralRingMatrices);
    root.add(bench);
  }

  // Batch all 168 notebook spiral rings into 1 InstancedMesh draw call
  const spiralRingGeo = new THREE.TorusGeometry(0.009, 0.0022, 6, 10);
  disposables.push(spiralRingGeo);
  const spiralRingInst = new THREE.InstancedMesh(spiralRingGeo, brassMat, spiralRingMatrices.length);
  spiralRingMatrices.forEach((m, i) => spiralRingInst.setMatrixAt(i, m));
  spiralRingInst.instanceMatrix.needsUpdate = true;
  spiralRingInst.computeBoundingSphere();
  root.add(spiralRingInst);

  // Batch brass desk-edge pencil groove inlays across all 12 benches into 1 InstancedMesh draw call
  const grooveGeo = new THREE.BoxGeometry(bw - 0.14, 0.004, 0.014);
  disposables.push(grooveGeo);
  const grooveInst = new THREE.InstancedMesh(grooveGeo, brassMat, BENCH_COORDS.length);
  const gHelper = new THREE.Object3D();
  BENCH_COORDS.forEach((coord, i) => {
    gHelper.position.set(coord.x, deskH + 0.001, coord.deskY - 0.165);
    gHelper.updateMatrix();
    grooveInst.setMatrixAt(i, gHelper.matrix);
  });
  grooveInst.instanceMatrix.needsUpdate = true;
  grooveInst.computeBoundingSphere();
  root.add(grooveInst);

  // 11. ARCHITECTURAL DAYLIGHT RIG: Golden Window Sun Key + Cool-Sky / Warm-Floor Bounce + Board Wash
  const ambientLight = new THREE.HemisphereLight('#ECF5FF', '#9B8066', 1.06);
  root.add(ambientLight);

  const sunLight = new THREE.DirectionalLight('#FFE9C2', 2.35);
  sunLight.position.set(-8.2, 5.8, 4.6);
  sunLight.target.position.set(0.8, 0.55, 5.1);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 21;
  sunLight.shadow.camera.left = -7.2;
  sunLight.shadow.camera.right = 7.2;
  sunLight.shadow.camera.top = 7.2;
  sunLight.shadow.camera.bottom = -7.2;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.022;
  sunLight.shadow.radius = 2.8;
  if (enableShadows) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
  }
  root.add(sunLight);
  root.add(sunLight.target);

  // Dedicated soft front-dais & chalkboard wash so chalk equations and teacher read crisply
  const boardWashLight = new THREE.PointLight('#FFF7E8', 1.15, 7.6, 1.55);
  boardWashLight.position.set(-0.1, 3.05, 1.95);
  root.add(boardWashLight);

  // 12. FEATHERED VOLUMETRIC WINDOW SUNBEAMS + SUNLIT FLOOR PATCHES + GOLDEN DUST MOTES
  const sunbeamTex = createSunbeamTexture(disposables);
  const beamMatVol = new THREE.MeshBasicMaterial({
    map: sunbeamTex,
    color: '#FFECC2',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const sunbeamGeo = new THREE.PlaneGeometry(4.1, 1.85);
  disposables.push(beamMatVol, sunbeamGeo);

  const floorPatchTex = createFloorSunPatchTexture(disposables);
  const floorPatchMat = new THREE.MeshBasicMaterial({
    map: floorPatchTex,
    color: '#FFECC6',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const floorPatchGeo = new THREE.PlaneGeometry(2.65, 1.95);
  disposables.push(floorPatchMat, floorPatchGeo);

  for (const wz of [2.65, 5.55, 8.45]) {
    const shaft = new THREE.Mesh(sunbeamGeo, beamMatVol);
    shaft.position.set(-2.95, 1.46, wz + 0.14);
    shaft.rotation.z = -0.52;
    shaft.rotation.y = 0.16;
    root.add(shaft);

    const floorPatch = new THREE.Mesh(floorPatchGeo, floorPatchMat);
    floorPatch.rotation.x = -Math.PI / 2;
    floorPatch.position.set(-2.35, 0.009, wz + 0.22);
    root.add(floorPatch);
  }

  const DUST_COUNT = 240;
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 0.052,
    map: haloTex,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: '#FFE5B4',
  });
  disposables.push(dustGeo, dustMat);
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  root.add(dustPoints);

  const updateDust = (tSec: number) => {
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = -4.3 + 8.6 * hash(i * 1.3 + 5) + 0.14 * Math.sin(tSec * 0.45 + i);
      dustPos[i * 3 + 1] =
        ((0.45 + 2.85 * hash(i * 2.1 + 99) + tSec * 0.045 * (0.5 + hash(i + 7))) % 2.95) + 0.35;
      dustPos[i * 3 + 2] = 0.7 + 9.4 * hash(i * 1.7 + 33) + 0.14 * Math.cos(tSec * 0.35 + i);
    }
    dustGeo.attributes.position.needsUpdate = true;
  };
  updateDust(0);

  let lastBoardRenderKey = '';
  const updateBlackboardWriting = (
    env: EnvironmentMode,
    progress: number,
    activeTip: { x: number; y: number } | null,
  ) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const qProg = Math.round(clamped * 360);
    const tipKey = activeTip ? `${Math.round(activeTip.x)},${Math.round(activeTip.y)}` : 'none';
    const nextKey = `${env}|${qProg}|${tipKey}`;
    if (nextKey === lastBoardRenderKey) return;
    lastBoardRenderKey = nextKey;
    paintBlackboardCanvas(bbCanvas, env, clamped, activeTip);
    bbTex.needsUpdate = true;
  };

  const updateEnvironment = (env: EnvironmentMode) => {
    lastBoardRenderKey = '';
    updateBlackboardWriting(env, env === 'free' ? 1 : 0.08, null);

    if (env === 'joj') {
      sunLight.color.set('#FFE6BC');
      sunLight.intensity = 2.45;
      ambientLight.intensity = 1.12;
      boardWashLight.intensity = 1.25;
      doorPivot.rotation.y = -0.22;
    } else if (env === 'free') {
      sunLight.color.set('#FFF0CE');
      sunLight.intensity = 2.40;
      ambientLight.intensity = 1.10;
      boardWashLight.intensity = 1.05;
      doorPivot.rotation.y = -0.18;
    } else {
      sunLight.color.set('#FFE9C2');
      sunLight.intensity = 2.35;
      ambientLight.intensity = 1.06;
      boardWashLight.intensity = 1.18;
      doorPivot.rotation.y = -0.05;
    }
  };

  const setShadowQuality = (mode: 'preview' | 'studio' | 'off') => {
    if (mode === 'off') {
      sunLight.castShadow = false;
      return;
    }
    const targetSize = mode === 'studio' ? 2048 : 1024;
    sunLight.castShadow = true;
    if (sunLight.shadow.mapSize.width !== targetSize || sunLight.shadow.mapSize.height !== targetSize) {
      sunLight.shadow.mapSize.set(targetSize, targetSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
      sunLight.shadow.needsUpdate = true;
    }
  };

  return {
    root,
    ceilingFans,
    treeCanopies,
    doorPivot,
    blackboardMat,
    sunLight,
    ambientLight,
    boardWashLight,
    tubeLights,
    disposables,
    updateEnvironment,
    updateBlackboardWriting,
    updateDust,
    setShadowQuality,
  };
}
