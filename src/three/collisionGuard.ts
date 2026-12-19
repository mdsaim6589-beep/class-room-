import * as THREE from 'three';
import { DIM, solvePose } from '../kit/skeleton';
import { EnvironmentMode, Student } from '../types/classroom';
import { BENCH_COORDS, BENCH_WIDTH, ROOM_BOUNDS } from '../utils/classroomCoords';
import {
  buildClassroomStudentPose,
  buildClassroomTeacherPose,
  getRoomFacultySpec,
  getRoomStudentSpec,
  KIT_D_SCALE,
  kitJointToWorld,
} from './classroomKitCast';
import type { TeacherAwareness } from './studentActivities';

export interface SolidBox {
  name: string;
  box: THREE.Box3;
}

export interface CollisionIssue {
  env: EnvironmentMode;
  tSec: number;
  actor: string;
  part: string;
  obstacle: string;
  penetrationCm: number;
  detail: string;
}

/**
 * Builds exact world-space solid obstacle AABBs matching `bangladeshiRoom.ts`
 * (Walls, Ceiling Fans, Teacher Desk, Teacher Chair, Bookshelf, Plant, Bin, and all 12 Benches).
 */
export function buildClassroomSolidBoxes(): {
  roomFurniture: SolidBox[];
  benchDesks: Map<number, SolidBox>;
  benchBackrests: Map<number, SolidBox>;
  benchFullBoxes: SolidBox[];
} {
  const roomFurniture: SolidBox[] = [
    {
      name: 'teacher-desk',
      box: new THREE.Box3(
        new THREE.Vector3(2.65 - 0.60, ROOM_BOUNDS.daisHeight, 1.15 - 0.36),
        new THREE.Vector3(2.65 + 0.60, ROOM_BOUNDS.daisHeight + 0.786, 1.15 + 0.36),
      ),
    },
    {
      name: 'teacher-chair',
      box: new THREE.Box3(
        new THREE.Vector3(2.65 - 0.23, ROOM_BOUNDS.daisHeight, 0.58 - 0.22),
        new THREE.Vector3(2.65 + 0.23, ROOM_BOUNDS.daisHeight + 0.93, 0.58 + 0.22),
      ),
    },
    {
      name: 'bookshelf',
      box: new THREE.Box3(
        new THREE.Vector3(-4.22 - 0.46, 0, 0.52 - 0.20),
        new THREE.Vector3(-4.22 + 0.46, 1.98, 0.52 + 0.20),
      ),
    },
    {
      name: 'plant-pot',
      box: new THREE.Box3(
        new THREE.Vector3(-4.35 - 0.20, 0, 1.72 - 0.20),
        new THREE.Vector3(-4.35 + 0.20, 0.62, 1.72 + 0.20),
      ),
    },
    {
      name: 'trash-bin',
      box: new THREE.Box3(
        new THREE.Vector3(4.32 - 0.19, 0, 10.28 - 0.19),
        new THREE.Vector3(4.32 + 0.19, 0.42, 10.28 + 0.19),
      ),
    },
  ];

  const benchDesks = new Map<number, SolidBox>();
  const benchBackrests = new Map<number, SolidBox>();
  const benchFullBoxes: SolidBox[] = [];

  for (const b of BENCH_COORDS) {
    const hw = BENCH_WIDTH / 2;
    const deskBox = new THREE.Box3(
      new THREE.Vector3(b.x - hw, 0.568, b.deskY - 0.20),
      new THREE.Vector3(b.x + hw, ROOM_BOUNDS.benchDeskH, b.deskY + 0.20),
    );
    benchDesks.set(b.benchNumber, { name: `bench-${b.benchNumber}-desk`, box: deskBox });

    const backrestBox = new THREE.Box3(
      new THREE.Vector3(b.x - hw, 0.692, b.seatY + 0.163),
      new THREE.Vector3(b.x + hw, 0.788, b.seatY + 0.187),
    );
    benchBackrests.set(b.benchNumber, {
      name: `bench-${b.benchNumber}-backrest`,
      box: backrestBox,
    });

    benchFullBoxes.push({
      name: `bench-${b.benchNumber}`,
      box: new THREE.Box3(
        new THREE.Vector3(b.x - hw, 0, b.deskY - 0.20),
        new THREE.Vector3(b.x + hw, 0.80, b.seatY + 0.19),
      ),
    });
  }

  return { roomFurniture, benchDesks, benchBackrests, benchFullBoxes };
}

function boxOverlapDepth(a: THREE.Box3, b: THREE.Box3): number {
  const ox = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
  const oy = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y);
  const oz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
  if (ox <= 0 || oy <= 0 || oz <= 0) return 0;
  return Math.min(ox, oy, oz);
}

function sphereVsBoxPenetration(center: THREE.Vector3, radius: number, box: THREE.Box3): number {
  const clamped = center.clone().clamp(box.min, box.max);
  const dist = center.distanceTo(clamped);
  return Math.max(0, radius - dist);
}

/**
 * Pure Node-compatible multi-frame, multi-mode 3D collision audit using the Cartoon Shorts Kit
 * IK skeleton (`solvePose`) for all 24 seated students and both walking teachers.
 */
export function auditClassroomCollisions(
  studentsData: Student[],
  modes: EnvironmentMode[] = ['thiory', 'joj', 'free'],
  sampleTimes: number[] = [0, 0.8, 1.8, 3.0, 4.5, 6.0, 7.5, 9.0, 10.5, 12.0, 14.0, 15.5],
): {
  issues: CollisionIssue[];
  checkedFrames: number;
  activitySummary: Record<
    EnvironmentMode,
    { sleeping: number; thinking: number; talking: number }
  >;
} {
  const solids = buildClassroomSolidBoxes();
  const issues: CollisionIssue[] = [];
  const activitySummary = {} as Record<
    EnvironmentMode,
    { sleeping: number; thinking: number; talking: number }
  >;

  const TOLERANCE_M = 0.022; // 2.2cm contact tolerance for resting gloved forearms / sleeping cheek on table
  const camD = new THREE.Vector3(4.15 / KIT_D_SCALE, 2.24 / KIT_D_SCALE, 0.56 / KIT_D_SCALE);

  let checkedFrames = 0;

  for (const env of modes) {
    for (const tSec of sampleTimes) {
      checkedFrames++;

      // 1. Evaluate faculty first so attentive students track active walking/writing teacher
      let activeTeacherInfo: TeacherAwareness | null = null;
      const activeFaculty: Array<{
        id: 'thiory' | 'joj';
        worldX: number;
        worldY: number;
        worldZ: number;
        headWorld: THREE.Vector3;
      }> = [];

      for (const fid of ['thiory', 'joj'] as const) {
        const evalF = buildClassroomTeacherPose(fid, env, tSec);
        if (!evalF.visible) continue;

        if ((env === 'thiory' && fid === 'thiory') || (env === 'joj' && fid === 'joj')) {
          activeTeacherInfo = {
            x: evalF.worldX,
            z: evalF.worldZ,
            headingRad: evalF.headingRad,
            isWritingBoard: evalF.isWritingBoard,
          };
        }

        const spec = getRoomFacultySpec(fid);
        const toCam = camD
          .clone()
          .sub(new THREE.Vector3(...evalF.pose.hips))
          .normalize();
        const jt = solvePose(evalF.pose, toCam, spec.style.width ?? 1, spec.style.headScale ?? [1, 1]);
        const headWorld = kitJointToWorld(jt.head, evalF.pose, spec.style.size ?? 1, evalF.groundD, jt);

        activeFaculty.push({
          id: fid,
          worldX: evalF.worldX,
          worldY: evalF.worldY,
          worldZ: evalF.worldZ,
          headWorld,
        });
      }

      // 2. Evaluate all 24 seated students via pure kit `solvePose`
      const studentHeads = new Map<string, { student: Student; headWorld: THREE.Vector3; headRadiusM: number }>();
      let sleeping = 0;
      let thinking = 0;
      let talking = 0;

      for (const stu of studentsData) {
        const spec = getRoomStudentSpec(stu);
        const k = spec.style.size ?? 1;
        const width = spec.style.width ?? 1;
        const headScale = spec.style.headScale ?? [1, 1];
        const evalS = buildClassroomStudentPose(stu, env, tSec, activeTeacherInfo);

        if (evalS.activity === 'sleeping') sleeping++;
        else if (evalS.activity === 'thinking') thinking++;
        else if (evalS.activity === 'talking_friend' || evalS.activity === 'debating') talking++;

        const toCam = camD
          .clone()
          .sub(new THREE.Vector3(...evalS.pose.hips))
          .normalize();
        const jt = solvePose(evalS.pose, toCam, width, headScale);

        const deskSolid = solids.benchDesks.get(stu.benchNumber)!;
        const backSolid = solids.benchBackrests.get(stu.benchNumber)!;

        // Check torso spine points against desk & backrest (radius scaled by body width & KIT_D_SCALE)
        const torsoRadiusM = Math.min(0.215, (DIM.rmax * width * 0.88) * k * KIT_D_SCALE);
        for (const tSpine of [0.28, 0.52, 0.76]) {
          const spWorld = kitJointToWorld(jt.spine(tSpine).p, evalS.pose, k, evalS.groundD, jt);
          const deskPen = sphereVsBoxPenetration(spWorld, torsoRadiusM * 0.82, deskSolid.box);
          if (deskPen > TOLERANCE_M) {
            issues.push({
              env,
              tSec,
              actor: stu.name,
              part: `torso@${tSpine}`,
              obstacle: deskSolid.name,
              penetrationCm: +(deskPen * 100).toFixed(1),
              detail: `spine(${spWorld.x.toFixed(2)}, ${spWorld.y.toFixed(2)}, ${spWorld.z.toFixed(2)}) r=${torsoRadiusM.toFixed(2)}m`,
            });
          }
          const backPen = sphereVsBoxPenetration(spWorld, torsoRadiusM * 0.80, backSolid.box);
          if (backPen > TOLERANCE_M) {
            issues.push({
              env,
              tSec,
              actor: stu.name,
              part: `torso@${tSpine}`,
              obstacle: backSolid.name,
              penetrationCm: +(backPen * 100).toFixed(1),
              detail: `spine overlaps backrest at z=${spWorld.z.toFixed(2)}`,
            });
          }
        }

        // Check 3D kit head against desk plank (must rest cleanly ABOVE y = 0.74 even when sleeping!)
        const headWorld = kitJointToWorld(jt.head, evalS.pose, k, evalS.groundD, jt);
        const headRadiusM = DIM.headR * DIM.headH * headScale[1] * k * KIT_D_SCALE;
        studentHeads.set(stu.id, { student: stu, headWorld, headRadiusM });

        const headDeskPen = sphereVsBoxPenetration(headWorld, headRadiusM * 0.90, deskSolid.box);
        if (headDeskPen > TOLERANCE_M) {
          issues.push({
            env,
            tSec,
            actor: stu.name,
            part: 'head3D',
            obstacle: deskSolid.name,
            penetrationCm: +(headDeskPen * 100).toFixed(1),
            detail: `head=(${headWorld.x.toFixed(2)}, ${headWorld.y.toFixed(2)}, ${headWorld.z.toFixed(2)}) r=${headRadiusM.toFixed(2)}m vs desk top=${deskSolid.box.max.y.toFixed(2)}`,
          });
        }

        // Check gloved hands & elbows against desk plank and room bounds
        const handRWorld = kitJointToWorld(jt.handR, evalS.pose, k, evalS.groundD, jt);
        const handLWorld = kitJointToWorld(jt.handL, evalS.pose, k, evalS.groundD, jt);
        const elbowRWorld = kitJointToWorld(jt.elbowR, evalS.pose, k, evalS.groundD, jt);
        const elbowLWorld = kitJointToWorld(jt.elbowL, evalS.pose, k, evalS.groundD, jt);

        for (const [partName, wp, radius] of [
          ['rightHand', handRWorld, 0.036],
          ['leftHand', handLWorld, 0.036],
          ['rightElbow', elbowRWorld, 0.028],
          ['leftElbow', elbowLWorld, 0.028],
        ] as const) {
          const deskPen = sphereVsBoxPenetration(wp, radius, deskSolid.box);
          if (deskPen > TOLERANCE_M) {
            issues.push({
              env,
              tSec,
              actor: stu.name,
              part: partName,
              obstacle: deskSolid.name,
              penetrationCm: +(deskPen * 100).toFixed(1),
              detail: `${partName}=(${wp.x.toFixed(2)}, ${wp.y.toFixed(2)}, ${wp.z.toFixed(2)}) into desk`,
            });
          }
          if (
            wp.x - radius < ROOM_BOUNDS.minX ||
            wp.x + radius > ROOM_BOUNDS.maxX ||
            wp.z - radius < ROOM_BOUNDS.minY ||
            wp.z + radius > ROOM_BOUNDS.maxY ||
            wp.y < 0 ||
            wp.y + radius > ROOM_BOUNDS.roofH - 0.55
          ) {
            issues.push({
              env,
              tSec,
              actor: stu.name,
              part: partName,
              obstacle: 'room-boundary',
              penetrationCm: 2.0,
              detail: `${partName} outside room bounds at (${wp.x.toFixed(2)}, ${wp.y.toFixed(2)}, ${wp.z.toFixed(2)})`,
            });
          }
        }
      }

      if (tSec === sampleTimes[0]) {
        activitySummary[env] = { sleeping, thinking, talking };
      }

      // 3. Check benchmates on the same bench don't collide head-to-head
      const entries = Array.from(studentHeads.values());
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i];
          const b = entries[j];
          if (a.student.benchNumber !== b.student.benchNumber) continue;
          const dist = a.headWorld.distanceTo(b.headWorld);
          const minDist = (a.headRadiusM + b.headRadiusM) * 0.92;
          if (dist < minDist) {
            issues.push({
              env,
              tSec,
              actor: a.student.name,
              part: 'head3D',
              obstacle: b.student.name,
              penetrationCm: +((minDist - dist) * 100).toFixed(1),
              detail: `benchmate heads too close (${dist.toFixed(2)}m < ${minDist.toFixed(2)}m)`,
            });
          }
        }
      }

      // 4. Check walking faculty against walls, static furniture, all 12 benches, and each other
      for (const f of activeFaculty) {
        const fFootprint = new THREE.Box3(
          new THREE.Vector3(f.worldX - 0.24, f.worldY, f.worldZ - 0.20),
          new THREE.Vector3(f.worldX + 0.24, f.worldY + 1.72, f.worldZ + 0.20),
        );

        if (
          fFootprint.min.x < ROOM_BOUNDS.minX + 0.1 ||
          fFootprint.max.x > ROOM_BOUNDS.maxX - 0.1 ||
          fFootprint.min.z < ROOM_BOUNDS.minY + 0.1 ||
          fFootprint.max.z > ROOM_BOUNDS.maxY - 0.1
        ) {
          issues.push({
            env,
            tSec,
            actor: f.id,
            part: 'body',
            obstacle: 'room-wall',
            penetrationCm: 5.0,
            detail: `faculty out of safe wall bounds at (${f.worldX.toFixed(2)}, ${f.worldZ.toFixed(2)})`,
          });
        }

        for (const solid of [...solids.roomFurniture, ...solids.benchFullBoxes]) {
          const pen = boxOverlapDepth(fFootprint, solid.box);
          if (pen > TOLERANCE_M) {
            issues.push({
              env,
              tSec,
              actor: f.id,
              part: 'body',
              obstacle: solid.name,
              penetrationCm: +(pen * 100).toFixed(1),
              detail: `faculty body overlaps ${solid.name} at (${f.worldX.toFixed(2)}, ${f.worldZ.toFixed(2)})`,
            });
          }
        }
      }

      if (activeFaculty.length === 2) {
        const d = Math.hypot(
          activeFaculty[0].worldX - activeFaculty[1].worldX,
          activeFaculty[0].worldZ - activeFaculty[1].worldZ,
        );
        if (d < 0.70) {
          issues.push({
            env,
            tSec,
            actor: activeFaculty[0].id,
            part: 'body',
            obstacle: activeFaculty[1].id,
            penetrationCm: +((0.70 - d) * 100).toFixed(1),
            detail: `faculty too close (${d.toFixed(2)}m)`,
          });
        }
      }
    }
  }

  return { issues, checkedFrames, activitySummary };
}
