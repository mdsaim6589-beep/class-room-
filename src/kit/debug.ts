// Cartoon Shorts Kit · Skeleton Debug Overlay
// Draws the solved 3D IK skeleton (magenta spine, cyan bones, yellow joints) on top of the character.
import * as THREE from "three";
import { DIM, type Joints } from "./skeleton";

const JOINT_COLOR = "#FFD400";
const BONE_COLOR = "#00E5FF";
const SPINE_COLOR = "#FF3DCB";

export function addSkeletonOverlay(g: THREE.Object3D, jointRadius = 0.036): THREE.Group | null {
  const jt = g.userData.joints as Joints | undefined;
  if (!jt) return null;
  const trash = (g.userData.trash ??= []) as { dispose: () => void }[];
  const over = new THREE.Group();
  over.name = "skeleton-debug";
  over.renderOrder = 999;

  const mat = (color: string) => {
    const m = new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
    trash.push(m);
    return m;
  };
  const dotMat = new THREE.MeshBasicMaterial({ color: JOINT_COLOR, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  trash.push(dotMat);
  const dotGeo = new THREE.SphereGeometry(jointRadius, 10, 8);
  trash.push(dotGeo);

  const spinePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) spinePts.push(jt.spine(i / 12).p);
  const shoulderMid = jt.spine(DIM.shoulderS / DIM.spineLen).p;
  const hipMid = jt.spine(DIM.hipS / DIM.spineLen).p;
  const bones: [THREE.Vector3, THREE.Vector3][] = [
    [jt.chin, jt.head],
    [shoulderMid, jt.shoulderR],
    [shoulderMid, jt.shoulderL],
    [jt.shoulderR, jt.elbowR],
    [jt.elbowR, jt.handR],
    [jt.shoulderL, jt.elbowL],
    [jt.elbowL, jt.handL],
    [hipMid, jt.hipR],
    [hipMid, jt.hipL],
    [jt.hipR, jt.kneeR],
    [jt.kneeR, jt.ankleR],
    [jt.ankleR, jt.toeR],
    [jt.hipL, jt.kneeL],
    [jt.kneeL, jt.ankleL],
    [jt.ankleL, jt.toeL],
  ];

  const spineGeo = new THREE.BufferGeometry().setFromPoints(spinePts);
  trash.push(spineGeo);
  const spineLine = new THREE.Line(spineGeo, mat(SPINE_COLOR));
  spineLine.renderOrder = 999;
  over.add(spineLine);

  const boneGeo = new THREE.BufferGeometry().setFromPoints(bones.flat());
  trash.push(boneGeo);
  const boneLines = new THREE.LineSegments(boneGeo, mat(BONE_COLOR));
  boneLines.renderOrder = 999;
  over.add(boneLines);

  const joints = [
    jt.head,
    jt.chin,
    shoulderMid,
    hipMid,
    spinePts[0],
    jt.shoulderR,
    jt.shoulderL,
    jt.elbowR,
    jt.elbowL,
    jt.handR,
    jt.handL,
    jt.hipR,
    jt.hipL,
    jt.kneeR,
    jt.kneeL,
    jt.ankleR,
    jt.ankleL,
    jt.toeR,
    jt.toeL,
  ];
  for (const p of joints) {
    const m = new THREE.Mesh(dotGeo, dotMat);
    m.position.copy(p);
    m.renderOrder = 1000;
    over.add(m);
  }
  g.add(over);
  return over;
}
