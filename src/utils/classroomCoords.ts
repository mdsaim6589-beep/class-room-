import { EnvironmentMode, SeatPosition, Student } from '../types/classroom';
import {
  computeLessonProgress,
  evaluateChalkTip,
  type ChalkWritingState,
} from '../three/blackboardLesson';

export const ROOM_BOUNDS = {
  minX: -4.8,
  maxX: 4.8,
  width: 9.6,
  minY: 0.0, // Front chalkboard wall (Three.js Z = 0)
  maxY: 10.8, // Back wall (Three.js Z = 10.8)
  depth: 10.8,
  roofH: 3.6, // Solid RCC ceiling slab height (Three.js Y)
  daisHeight: 0.16,
  daisDepth: 2.05,
  benchSeatH: 0.44,
  benchDeskH: 0.74,
} as const;

export const CAMERA_SAFE_BOUNDS = {
  minX: -4.42,
  maxX: 4.42,
  minH: 0.92,
  maxH: 3.22,
  minY: 0.55,
  maxY: 10.38,
} as const;

export interface BenchCoord {
  benchNumber: number;
  row: number; // 0 (front) .. 3 (back)
  col: number; // 0 (left/window) .. 2 (right/door)
  x: number; // Bench center X in meters
  y: number; // Bench center floor Y (= Three.js Z) in meters
  deskY: number; // Desk writing surface center Y (closer to board)
  seatY: number; // Bench seat plank center Y (further from board)
  width: number;
}

export interface ActorCoord {
  id: string;
  label: string;
  kind: 'student' | 'faculty';
  x: number; // Left (-4.8) to Right (+4.8)
  y: number; // Front Board (0.0) to Back Wall (10.8)
  height: number; // Eye/chest height in meters for 3D frustum test
  benchNumber?: number;
  seat?: SeatPosition;
  deskY?: number;
  seatY?: number;
  facingRad: number; // Three.js rotation.y (Math.PI faces board -Z; 0 faces class +Z)
}

export interface CameraPreset {
  id: 'overview' | 'front' | 'teacher' | 'window' | 'back' | 'middle';
  label: string;
  pos: [number, number, number]; // [x, height, floorY]
  target: [number, number, number]; // [x, height, floorY]
}

export interface CameraTelemetry {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
  aspect: number;
}

export interface CameraVisibilityResult {
  camXY: [number, number];
  targetXY: [number, number];
  headingRad: number;
  hFovRad: number;
  visibleIds: string[];
  conePolygon: Array<[number, number]>;
}

const COL_X = [-2.85, 0.0, 2.85] as const;
const ROW_Y = [3.15, 4.95, 6.75, 8.55] as const;
export const BENCH_WIDTH = 1.78;
export const SEAT_HALF_OFFSET = 0.44;

/**
 * Exact 12 Bangladeshi wooden long benches across 4 rows x 3 columns.
 * Bench 1 = Front Left (window side), Bench 12 = Back Right (door side).
 * Ergonomic spacing: desk center at y - 0.22, seat center at y + 0.32 (20cm clear lap gap).
 */
export const BENCH_COORDS: readonly BenchCoord[] = Array.from({ length: 12 }, (_, idx) => {
  const benchNumber = idx + 1;
  const row = Math.floor(idx / 3);
  const col = idx % 3;
  const x = COL_X[col];
  const y = ROW_Y[row];
  return {
    benchNumber,
    row,
    col,
    x,
    y,
    deskY: Number((y - 0.22).toFixed(2)),
    seatY: Number((y + 0.32).toFixed(2)),
    width: BENCH_WIDTH,
  };
});

export function getBenchCoord(benchNumber: number): BenchCoord {
  const found = BENCH_COORDS[benchNumber - 1];
  return found ?? BENCH_COORDS[0];
}

/**
 * Exact grounded floor (X, Y) coordinates for any seated student.
 * Students sit cleanly on the bench plank (seatY > deskY) facing the chalkboard at Y = 0.
 */
export function getStudentCoord(student: Student): ActorCoord {
  const bench = getBenchCoord(student.benchNumber);
  const seatOffset = student.seat === 'A' ? -SEAT_HALF_OFFSET : SEAT_HALF_OFFSET;
  return {
    id: student.id,
    label: student.name,
    kind: 'student',
    x: Number((bench.x + seatOffset).toFixed(2)),
    y: bench.seatY,
    height: 1.06, // Seated chest/head center height
    benchNumber: student.benchNumber,
    seat: student.seat,
    deskY: bench.deskY,
    seatY: bench.seatY,
    facingRad: Math.PI, // Facing -Z (chalkboard at Y = 0)
  };
}

export interface FacultyWalkPose {
  x: number;
  z: number;
  headingRad: number;
  speed: number;
  isWalking: boolean;
  isWritingBoard: boolean;
  chalkState?: ChalkWritingState;
  stridePhase: number;
  onDais: boolean;
}

interface PatrolWaypoint {
  x: number;
  z: number;
  pauseSec: number;
  lookRad: number; // Direction to face while paused lecturing (0 = +Z toward class, Math.PI = -Z toward board)
  writeBoard?: boolean;
}

const THIORY_PATROL: PatrolWaypoint[] = [
  // 1. Slowly & calmly writes physics formulas & inclined-plane diagram on the chalkboard with white chalk
  { x: -1.15, z: 0.70, pauseSec: 9.5, lookRad: Math.PI, writeBoard: true },
  // 2. Steps back onto dais center and turns toward class to explain the formula
  { x: -0.65, z: 1.48, pauseSec: 2.6, lookRad: 0.14 },
  // 3. Walks slowly across to open right-center aisle (X=1.40) and patrols past front/middle rows toward back
  { x: 1.40, z: 1.48, pauseSec: 1.2, lookRad: 0.55 },
  { x: 1.40, z: 5.75, pauseSec: 2.8, lookRad: -0.58 },
  // 4. Rounds corner smoothly back toward front chalkboard
  { x: 1.40, z: 1.48, pauseSec: 1.2, lookRad: -2.35 },
];

const JOJ_PATROL: PatrolWaypoint[] = [
  // 1. Slowly writes Work, Power & Energy formulas & conservation bars cleanly on the chalkboard
  { x: -1.05, z: 0.72, pauseSec: 8.5, lookRad: Math.PI, writeBoard: true },
  // 2. Turns warmly toward the class from the front dais
  { x: -0.45, z: 1.56, pauseSec: 2.8, lookRad: 0.12 },
  // 3. Walks gently down the open aisle inspecting benches
  { x: 1.40, z: 1.56, pauseSec: 1.2, lookRad: 0.55 },
  { x: 1.40, z: 4.55, pauseSec: 2.8, lookRad: -0.40 },
  // 4. Rounds corner smoothly back toward front chalkboard
  { x: 1.40, z: 1.56, pauseSec: 1.2, lookRad: -2.35 },
];

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function easeSmoothRamp(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  // Smooth ease-in/ease-out with gentle constant-speed middle cruise (exact 0 derivative at 0 and 1)
  return t * t * (3 - 2 * t);
}

function evaluatePatrolPath(
  waypoints: PatrolWaypoint[],
  walkSpeed: number,
  timeSec: number,
  env: EnvironmentMode,
): FacultyWalkPose {
  // Precompute segment durations (pause + walk to next) and active board writing time per full patrol loop
  let totalTime = 0;
  let writeSecPerLoop = 0;
  const segs = waypoints.map((wp, i) => {
    const next = waypoints[(i + 1) % waypoints.length];
    const dist = Math.hypot(next.x - wp.x, next.z - wp.z);
    // Board endpoints span X ∈ [-2.15, +1.55], so add worst-case reach margin for calm, unhurried walking speed
    const effectiveDist =
      wp.writeBoard || next.writeBoard ? Math.max(dist, dist + 1.35) : dist;
    const walkSec = Math.max(1.8, effectiveDist / Math.max(0.1, walkSpeed));
    const startT = totalTime;
    const writeStartAccum = writeSecPerLoop;
    const activeWriteWindow = wp.writeBoard ? wp.pauseSec * 0.76 : 0;
    writeSecPerLoop += activeWriteWindow;
    totalTime += wp.pauseSec + walkSec;
    return { wp, next, dist, walkSec, startT, writeStartAccum, activeWriteWindow };
  });

  const safeTime = Math.max(0, timeSec);
  const completedLoops = Math.floor(safeTime / totalTime);
  const t = safeTime - completedLoops * totalTime;
  let cumulativeDist = 0;

  // Exact continuous board X at start & end of any patrol loop so walking arrival & departure match to 0.000m!
  const boardXAtWriteSec = (wSec: number) =>
    evaluateChalkTip(env, computeLessonProgress(env, wSec), false, 0).standX;
  const loopBoardStartX = boardXAtWriteSec(completedLoops * writeSecPerLoop);
  const loopBoardEndX = boardXAtWriteSec((completedLoops + 1) * writeSecPerLoop);
  const nextLoopBoardStartX = loopBoardEndX;

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    const prevIdx = (i - 1 + segs.length) % segs.length;
    const nextIdx = (i + 1) % segs.length;
    const prevSeg = segs[prevIdx];
    const segEnd = seg.startT + seg.wp.pauseSec + seg.walkSec;

    // Resolve exact arrival & departure coordinates accounting for dynamic board X on waypoint 0
    const wpDepartX = seg.wp.writeBoard ? loopBoardEndX : seg.wp.x;
    const wpArriveX = seg.wp.writeBoard ? loopBoardStartX : seg.wp.x;
    const prevDepartX = prevSeg.wp.writeBoard ? loopBoardEndX : prevSeg.wp.x;
    const nextArriveX = segs[nextIdx].wp.writeBoard ? nextLoopBoardStartX : seg.next.x;

    if (t <= segEnd || i === segs.length - 1) {
      const localT = Math.max(0, t - seg.startT);
      const travelHeading = Math.atan2(nextArriveX - wpDepartX, seg.next.z - seg.wp.z);
      const arrivalHeading = Math.atan2(wpArriveX - prevDepartX, seg.wp.z - prevSeg.wp.z);

      if (localT < seg.wp.pauseSec) {
        const p = localT / Math.max(0.01, seg.wp.pauseSec);

        if (seg.wp.writeBoard) {
          // On initial load (loop 0), teacher is ALREADY facing the board slowly writing with chalk.
          // On subsequent returns from aisle patrol, take p=0..0.12 to turn calmly toward the board while standing still.
          const startWriteP = completedLoops === 0 && i === 0 ? 0.0 : 0.12;
          const endWriteP = 0.88;
          const activeFrac = Math.max(
            0,
            Math.min(1, (p - startWriteP) / Math.max(0.01, endWriteP - startWriteP)),
          );
          const writeSecSoFar =
            completedLoops * writeSecPerLoop +
            seg.writeStartAccum +
            activeFrac * seg.activeWriteWindow;
          const isBoardVisitActive = p >= startWriteP && p <= endWriteP;
          const chalkState = evaluateChalkTip(
            env,
            computeLessonProgress(env, writeSecSoFar),
            isBoardVisitActive,
            safeTime,
          );

          const boardFaceRad = Math.PI - 0.14;
          let heading = boardFaceRad;
          if (startWriteP > 0 && p < startWriteP) {
            heading = lerpAngle(arrivalHeading, boardFaceRad, easeSmoothRamp(p / startWriteP));
          } else if (p > endWriteP) {
            heading = lerpAngle(boardFaceRad, travelHeading, easeSmoothRamp((p - endWriteP) / (1 - endWriteP)));
          }

          const sidestepSpeed = isBoardVisitActive ? Math.abs(chalkState.standSpeedMps) : 0;
          return {
            x: chalkState.standX,
            z: seg.wp.z,
            headingRad: heading,
            speed: sidestepSpeed,
            isWalking: sidestepSpeed > 0.14,
            isWritingBoard: isBoardVisitActive,
            chalkState,
            stridePhase: cumulativeDist * 3.8 + safeTime * 2.4,
            onDais: true,
          };
        }

        // Standard lecturing pause (facing class)
        const writeSecSoFar = completedLoops * writeSecPerLoop + seg.writeStartAccum;
        const chalkState = evaluateChalkTip(
          env,
          computeLessonProgress(env, writeSecSoFar),
          false,
          safeTime,
        );

        const turnFrac = seg.wp.pauseSec <= 1.5 ? 0.45 : 0.28;
        let heading = seg.wp.lookRad;
        if (p < turnFrac) {
          heading = lerpAngle(arrivalHeading, seg.wp.lookRad, easeSmoothRamp(p / turnFrac));
        } else if (p > 1 - turnFrac) {
          heading = lerpAngle(
            seg.wp.lookRad,
            travelHeading,
            easeSmoothRamp((p - (1 - turnFrac)) / turnFrac),
          );
        }
        return {
          x: seg.wp.x,
          z: seg.wp.z,
          headingRad: heading,
          speed: 0,
          isWalking: false,
          isWritingBoard: false,
          chalkState,
          stridePhase: cumulativeDist * 3.8,
          onDais: seg.wp.z <= ROOM_BOUNDS.daisDepth,
        };
      }

      // Smoothly walking between waypoints (zero velocity snap at start or arrival!)
      const writeSecSoFar =
        completedLoops * writeSecPerLoop + seg.writeStartAccum + seg.activeWriteWindow;
      const chalkState = evaluateChalkTip(
        env,
        computeLessonProgress(env, writeSecSoFar),
        false,
        safeTime,
      );

      const walkT = localT - seg.wp.pauseSec;
      const u = Math.min(1, walkT / Math.max(0.01, seg.walkSec));
      const uPos = easeSmoothRamp(u);
      const speedProfile = 6 * u * (1 - u); // Exact derivative of 3u² - 2u³ (0 at ends, smooth peak 1.5x)
      const actualDist = Math.hypot(nextArriveX - wpDepartX, seg.next.z - seg.wp.z);
      const x = wpDepartX + (nextArriveX - wpDepartX) * uPos;
      const z = seg.wp.z + (seg.next.z - seg.wp.z) * uPos;
      const distSoFar = cumulativeDist + actualDist * uPos;
      const instSpeed = (actualDist / Math.max(0.1, seg.walkSec)) * speedProfile;

      return {
        x,
        z,
        headingRad: travelHeading,
        speed: instSpeed,
        isWalking: instSpeed > 0.12,
        isWritingBoard: false,
        chalkState,
        stridePhase: distSoFar * 4.2,
        onDais: z <= ROOM_BOUNDS.daisDepth,
      };
    }
    cumulativeDist += seg.dist;
  }

  return {
    x: loopBoardStartX,
    z: waypoints[0].z,
    headingRad: Math.PI - 0.14,
    speed: 0,
    isWalking: false,
    isWritingBoard: false,
    stridePhase: 0,
    onDais: true,
  };
}

/**
 * Full 3D walking & board-writing pose for Mr. Thiory & Mr. Joj Sir along their collision-free classroom patrol.
 */
export function getFacultyWalkPose(
  id: 'joj' | 'thiory',
  env: EnvironmentMode,
  timeSec = 0,
): FacultyWalkPose | null {
  if (id === 'thiory') {
    if (env === 'joj') return null;
    if (env === 'free') {
      return {
        x: 3.92,
        z: 1.62,
        headingRad: -Math.PI * 0.35,
        speed: 0,
        isWalking: false,
        isWritingBoard: false,
        stridePhase: 0,
        onDais: false,
      };
    }
    return evaluatePatrolPath(THIORY_PATROL, 0.72, timeSec, env);
  }

  if (env === 'thiory') return null;
  if (env === 'joj') {
    return evaluatePatrolPath(JOJ_PATROL, 0.58, timeSec, env);
  }
  return {
    x: 0.45,
    z: 1.68,
    headingRad: 0.12,
    speed: 0,
    isWalking: false,
    isWritingBoard: false,
    stridePhase: 0,
    onDais: true,
  };
}

/**
 * Grounded position for Mr. Thiory & Mr. Joj Sir depending on active environment & time.
 * Strictly clear of the teacher desk (X in [2.05..3.25], Y in [0.78..1.52]),
 * corner bookshelf (X < -3.7, Y < 1.0), front wall (Y = 0), and all 12 benches.
 */
export function getFacultyCoord(
  id: 'joj' | 'thiory',
  env: EnvironmentMode,
  timeSec = 0,
): ActorCoord | null {
  const pose = getFacultyWalkPose(id, env, timeSec);
  if (!pose) return null;
  return {
    id,
    label: id === 'joj' ? 'Mr. Joj Sir' : 'Mr. Thiory',
    kind: 'faculty',
    x: Number(pose.x.toFixed(2)),
    y: Number(pose.z.toFixed(2)),
    height: id === 'joj' ? 1.48 : 1.42,
    facingRad: pose.headingRad,
  };
}

/**
 * All camera presets are strictly inside ROOM_BOUNDS and beneath roofH (3.6m)
 * so walls or roof never clip or show void outside.
 */
export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    pos: [4.15, 2.24, 0.56],
    target: [-0.72, 1.04, 4.95],
  },
  {
    id: 'front',
    label: 'Front Board',
    pos: [0.0, 1.78, 9.65],
    target: [0.0, 1.28, 0.35],
  },
  {
    id: 'teacher',
    label: 'Teacher POV',
    pos: [0.0, 1.82, 1.18],
    target: [0.0, 0.98, 6.45],
  },
  {
    id: 'window',
    label: 'Window Aisle',
    pos: [-4.08, 1.68, 8.85],
    target: [0.65, 1.05, 3.15],
  },
  {
    id: 'middle',
    label: 'Middle Aisle',
    pos: [1.44, 1.56, 6.75],
    target: [-0.55, 1.26, 2.35],
  },
  {
    id: 'back',
    label: 'Back Row',
    pos: [2.65, 1.88, 6.20],
    target: [-1.15, 0.96, 8.95],
  },
];

export function clampCameraInsideRoom(
  pos: [number, number, number],
): [number, number, number] {
  return [
    Math.max(CAMERA_SAFE_BOUNDS.minX, Math.min(CAMERA_SAFE_BOUNDS.maxX, pos[0])),
    Math.max(CAMERA_SAFE_BOUNDS.minH, Math.min(CAMERA_SAFE_BOUNDS.maxH, pos[1])),
    Math.max(CAMERA_SAFE_BOUNDS.minY, Math.min(CAMERA_SAFE_BOUNDS.maxY, pos[2])),
  ];
}

/**
 * Computes a smooth, room-clamped camera viewpoint focused directly on a target actor.
 */
export function getFocusCameraForActor(actor: ActorCoord): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  if (actor.kind === 'faculty') {
    const pos = clampCameraInsideRoom([
      actor.x * 0.65 + (actor.x >= 0 ? -0.9 : 0.9),
      1.68,
      actor.y + 3.0,
    ]);
    return { pos, target: [actor.x, 1.32, actor.y] };
  }
  // Look at a seated student from slightly ahead & to the aisle side so their face & uniform are clear
  const aisleSign = actor.x < -1.0 ? 1 : actor.x > 1.0 ? -1 : actor.seat === 'A' ? 1 : -1;
  const pos = clampCameraInsideRoom([
    actor.x + aisleSign * 1.15,
    1.56,
    actor.y - 1.55,
  ]);
  return {
    pos,
    target: [actor.x, 1.04, actor.y],
  };
}

/**
 * Intersects a 2D ray starting inside ROOM_BOUNDS with the room's 4 walls.
 */
function rayRoomIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist = 14.5,
): [number, number] {
  let tMin = maxDist;
  const eps = 1e-6;
  if (Math.abs(dx) > eps) {
    const tx1 = (ROOM_BOUNDS.minX - ox) / dx;
    const tx2 = (ROOM_BOUNDS.maxX - ox) / dx;
    if (tx1 > eps && tx1 < tMin) tMin = tx1;
    if (tx2 > eps && tx2 < tMin) tMin = tx2;
  }
  if (Math.abs(dy) > eps) {
    const ty1 = (ROOM_BOUNDS.minY - oy) / dy;
    const ty2 = (ROOM_BOUNDS.maxY - oy) / dy;
    if (ty1 > eps && ty1 < tMin) tMin = ty1;
    if (ty2 > eps && ty2 < tMin) tMin = ty2;
  }
  return [
    Number((ox + dx * tMin).toFixed(2)),
    Number((oy + dy * tMin).toFixed(2)),
  ];
}

/**
 * Real 3D camera frustum visibility calculation:
 * Determines precisely which students and teachers the 3D camera can currently see,
 * and projects the live camera FOV cone onto the 2D X-Y classroom floorplan.
 */
export function computeCameraVisibility(
  telemetry: CameraTelemetry,
  actors: ActorCoord[],
): CameraVisibilityResult {
  const [cx, ch, cy] = telemetry.pos;
  const [tx, th, ty] = telemetry.target;

  // 3D Camera forward basis vector
  let fx = tx - cx;
  let fh = th - ch;
  let fy = ty - cy;
  const fLen = Math.hypot(fx, fh, fy) || 1;
  fx /= fLen;
  fh /= fLen;
  fy /= fLen;

  // Camera right = normalize(forward x worldUp(0, 1, 0))
  // Wait: in Three.js right-handed (X, Y=height, Z=floorY):
  // forward = (fx, fh, fy), worldUp = (0, 1, 0)
  // forward x worldUp = (fh*0 - fy*1, fy*0 - fx*0, fx*1 - fh*0) = (-fy, 0, fx)
  let rx = -fy;
  let rh = 0;
  let ry = fx;
  const rLen = Math.hypot(rx, ry) || 1;
  rx /= rLen;
  ry /= rLen;

  // Camera up = right x forward
  const ux = rh * fy - ry * fh;
  const uh = ry * fx - rx * fy;
  const uy = rx * fh - rh * fx;

  const vFovRad = (telemetry.fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad / 2);
  const aspect = Math.max(0.4, telemetry.aspect);
  const tanHalfH = tanHalfV * aspect;
  const hFovRad = 2 * Math.atan(tanHalfH);

  const visibleIds: string[] = [];
  for (const actor of actors) {
    const dx = actor.x - cx;
    const dh = actor.height - ch;
    const dy = actor.y - cy;

    const depth = dx * fx + dh * fh + dy * fy;
    if (depth < 0.35 || depth > 14.2) continue;

    const rightProj = dx * rx + dh * rh + dy * ry;
    const upProj = dx * ux + dh * uh + dy * uy;

    if (
      Math.abs(rightProj) <= depth * tanHalfH * 0.96 &&
      Math.abs(upProj) <= depth * tanHalfV * 0.96
    ) {
      visibleIds.push(actor.id);
    }
  }

  // Build 2D floorplan FOV wedge polygon clipped cleanly against walls
  const headingRad = Math.atan2(fy, fx);
  const steps = 12;
  const conePolygon: Array<[number, number]> = [[Number(cx.toFixed(2)), Number(cy.toFixed(2))]];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps - 0.5;
    const angle = headingRad + u * hFovRad;
    conePolygon.push(rayRoomIntersect(cx, cy, Math.cos(angle), Math.sin(angle), 13.5));
  }

  return {
    camXY: [Number(cx.toFixed(2)), Number(cy.toFixed(2))],
    targetXY: [Number(tx.toFixed(2)), Number(ty.toFixed(2))],
    headingRad,
    hFovRad,
    visibleIds,
    conePolygon,
  };
}
