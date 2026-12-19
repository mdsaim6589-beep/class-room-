// Universal Human Posture & 3-Axis Head Articulation Layer
// Pure, composable pose solver that lets any cast member sit, kneel, peek, climb a ladder,
// crouch, bow, reach, and freely nod/turn/tilt their head or lean in any direction.
import { ANKLE_Y } from "./motion";
import { local, type Pose3, type V3 } from "./skeleton";

export type HumanPostureId =
  | "stand"
  | "sit"
  | "kneel"
  | "peek"
  | "climb"
  | "crouch"
  | "bow"
  | "reach";

export const POSTURE_LIST: { id: HumanPostureId; label: string }[] = [
  { id: "stand", label: "Stand" },
  { id: "sit", label: "Sit" },
  { id: "kneel", label: "Kneel" },
  { id: "peek", label: "Peek" },
  { id: "climb", label: "Climb" },
  { id: "crouch", label: "Crouch" },
  { id: "bow", label: "Bow" },
  { id: "reach", label: "Reach" },
];

export interface HumanRigControl {
  posture: HumanPostureId;
  /** Look left (-) / right (+) in degrees (-55..+55). */
  headTurnDeg: number;
  /** Look up (-) / nod down (+) in degrees (-40..+40). */
  headNodDeg: number;
  /** Cock head left (-) / right (+) in degrees (-30..+30). */
  headTiltDeg: number;
  /** Lean torso back (-) / forward (+) in degrees (-25..+45). */
  leanFwdDeg: number;
  /** Lean / peek torso left (-) / right (+) in degrees (-35..+35). */
  peekSideDeg: number;
}

export const DEFAULT_HUMAN_RIG: HumanRigControl = {
  posture: "stand",
  headTurnDeg: 0,
  headNodDeg: 0,
  headTiltDeg: 0,
  leanFwdDeg: 0,
  peekSideDeg: 0,
};

export function isDefaultHumanRig(rig: HumanRigControl): boolean {
  return (
    rig.posture === "stand" &&
    rig.headTurnDeg === 0 &&
    rig.headNodDeg === 0 &&
    rig.headTiltDeg === 0 &&
    rig.leanFwdDeg === 0 &&
    rig.peekSideDeg === 0
  );
}

const CHAR_PHASE: Record<string, number> = {};

const DEG = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function poleVec(turn: number, right: number, up: number, front: number): V3 {
  return [
    -Math.cos(turn) * right + Math.sin(turn) * front,
    up,
    Math.sin(turn) * right + Math.cos(turn) * front,
  ];
}

/**
 * Applies any complex full-body human posture + 3-axis head articulation + body lean
 * cleanly on top of a character's base pose while preserving facial expressions and proportions.
 */
export function applyHumanPosture(
  basePose: Pose3,
  id: string,
  rig: HumanRigControl,
  time = 0,
  wScale = 1
): Pose3 {
  const turn = basePose.turn;
  const seed = CHAR_PHASE[id] ?? 0;
  const w = Math.max(0.85, wScale);

  // Subtle living breathing / micro-glance head motion so characters always feel genuinely human
  const liveYaw = Math.sin(time * 0.65 + seed) * 0.045;
  const livePitch = Math.sin(time * 1.15 + seed * 1.3) * 0.028;
  const liveRoll = Math.sin(time * 0.8 + seed * 0.7) * 0.025;

  let out: Pose3 = {
    ...basePose,
    head: { ...(basePose.head ?? {}) },
    face: {
      ...basePose.face,
      look: basePose.face.look ? [basePose.face.look[0], basePose.face.look[1]] : [0, 0],
    },
  };

  // Start with existing localLean (or convert legacy world lean gently when staying in stand)
  let sideLean = out.localLean?.[0] ?? 0;
  let fwdLean = out.localLean?.[1] ?? 0;
  let headTurn = out.head?.turn ?? turn;
  let headPitch = out.head?.pitch ?? 0;
  let headRoll = out.head?.roll ?? 0;
  let lookX = out.face.look?.[0] ?? 0;
  let lookY = out.face.look?.[1] ?? 0;

  const [bx, , bz] = basePose.hips;

  if (rig.posture === "stand") {
    headTurn += liveYaw;
    headPitch += livePitch;
    headRoll += liveRoll;
  } else if (rig.posture === "sit") {
    // Seated comfortably with knees bent ~90°, feet planted forward, hands resting near knees/thighs
    const hips: V3 = [
      bx - Math.sin(turn) * 0.1,
      0.67 + Math.sin(time * 1.6 + seed) * 0.008,
      bz - Math.cos(turn) * 0.1,
    ];
    const spread = 0.17 * w;
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, -0.04],
      heldProp: undefined,
      footR: { p: local(hips, turn, spread, ANKLE_Y - hips[1], 0.5), heading: turn - 0.12, toe: 0.04 },
      footL: { p: local(hips, turn, -spread, ANKLE_Y - hips[1], 0.46), heading: turn + 0.12, toe: 0.04 },
      kneePoleR: poleVec(turn, 0.24, 0.26, 1.15),
      kneePoleL: poleVec(turn, -0.24, 0.26, 1.15),
      handR: local(hips, turn, 0.24 * w, 0.18, 0.44),
      handL: local(hips, turn, -0.24 * w, 0.18, 0.42),
      handPoseR: "relaxed",
      handPoseL: "relaxed",
      elbowPoleR: poleVec(turn, 0.72, -0.35, -0.62),
      elbowPoleL: poleVec(turn, -0.72, -0.35, -0.62),
      coat: 0.04,
    };
    sideLean = 0;
    fwdLean = 0.07;
    headTurn = turn + liveYaw;
    headPitch = 0.05 + livePitch;
    headRoll = (id === "mayuri" || id === "kurisu" ? 0.07 : -0.04) + liveRoll;
  } else if (rig.posture === "kneel") {
    // One-knee kneel leaning earnestly forward: right knee low near floor, left knee up at 90°
    const hips: V3 = [bx, 0.64 + Math.sin(time * 1.5 + seed) * 0.007, bz];
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, -0.05],
      heldProp: undefined,
      footR: {
        p: local(hips, turn, 0.17 * w, 0.16 - hips[1], -0.56),
        heading: turn - 0.06,
        toe: 0.65,
      },
      footL: {
        p: local(hips, turn, -0.18 * w, ANKLE_Y - hips[1], 0.44),
        heading: turn + 0.08,
        toe: 0.02,
      },
      kneePoleR: poleVec(turn, 0.14, -0.82, 0.78),
      kneePoleL: poleVec(turn, -0.22, 0.34, 1.15),
      handR: local(hips, turn, 0.26 * w, 0.1, 0.46),
      handL: local(hips, turn, -0.2 * w, 0.18, 0.44),
      handPoseR: "relaxed",
      handPoseL: "relaxed",
      elbowPoleR: poleVec(turn, 0.76, -0.25, -0.55),
      elbowPoleL: poleVec(turn, -0.68, -0.25, -0.55),
      coat: 0.08,
    };
    sideLean = 0;
    fwdLean = 0.28;
    headTurn = turn + liveYaw;
    headPitch = -0.16 + livePitch;
    headRoll = 0.04 + liveRoll;
    lookY += 0.16;
  } else if (rig.posture === "peek") {
    // Playful corner-peek: torso leans sideways & forward, hand braces doorframe, head tilts & glances sideways
    const hips: V3 = [
      bx + Math.cos(turn) * 0.12,
      1.12 + Math.sin(time * 1.8 + seed) * 0.01,
      bz - Math.sin(turn) * 0.12,
    ];
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [-0.08, -0.04],
      heldProp: undefined,
      footR: { p: local(hips, turn, 0.22 * w, ANKLE_Y - hips[1], -0.06), heading: turn - 0.12, toe: 0.02 },
      footL: { p: local(hips, turn, -0.26 * w, ANKLE_Y - hips[1], 0.16), heading: turn + 0.24, toe: 0.1 },
      kneePoleR: poleVec(turn, 0.32, 0.05, 0.95),
      kneePoleL: poleVec(turn, -0.45, 0.08, 0.95),
      handR: local(hips, turn, 0.42 * w, 0.44, 0.14),
      handL: local(hips, turn, -0.74 * w, 0.84, 0.42),
      handPoseR: "relaxed",
      handPoseL: "grip",
      elbowPoleR: poleVec(turn, 0.88, -0.45, -0.35),
      elbowPoleL: poleVec(turn, -0.92, -0.32, -0.35),
      coat: 0.18,
    };
    sideLean = 0.36;
    fwdLean = 0.22;
    headTurn = turn + 0.38 + liveYaw;
    headPitch = 0.08 + livePitch;
    headRoll = 0.2 + liveRoll;
    lookX += 0.62;
    lookY -= 0.06;
  } else if (rig.posture === "climb") {
    // Continuous full-body ladder climb: alternating rung steps, overhead hand grabs, looking UP
    const phase = time * 2.7 + seed;
    const s = Math.sin(phase);
    const liftR = Math.max(0, s);
    const liftL = Math.max(0, -s);
    const hipsY = 1.04 + 0.05 * Math.abs(s);
    const hips: V3 = [bx, hipsY, bz];

    const handRUp = 0.96 + (0.5 - 0.5 * s) * 0.72;
    const handLUp = 0.96 + (0.5 + 0.5 * s) * 0.72;

    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, -0.04],
      heldProp: undefined,
      footR: {
        p: local(hips, turn, 0.18 * w, ANKLE_Y + 0.04 + liftR * 0.44 - hipsY, 0.22 + liftR * 0.12),
        heading: turn - 0.08,
        toe: 0.16 + liftR * 0.14,
      },
      footL: {
        p: local(hips, turn, -0.18 * w, ANKLE_Y + 0.04 + liftL * 0.44 - hipsY, 0.22 + liftL * 0.12),
        heading: turn + 0.08,
        toe: 0.16 + liftL * 0.14,
      },
      kneePoleR: poleVec(turn, 0.44, 0.22, 1.08),
      kneePoleL: poleVec(turn, -0.44, 0.22, 1.08),
      handR: local(hips, turn, 0.56 * w, handRUp, 0.44),
      handL: local(hips, turn, -0.56 * w, handLUp, 0.44),
      handPoseR: "grip",
      handPoseL: "grip",
      elbowPoleR: poleVec(turn, 0.98, -0.35, -0.32),
      elbowPoleL: poleVec(turn, -0.98, -0.35, -0.32),
      coat: s * 0.24,
    };
    sideLean = s * 0.08;
    fwdLean = 0.16;
    headTurn = turn + s * 0.08;
    headPitch = -0.36 + livePitch;
    headRoll = -s * 0.06;
    lookY += 0.46;
  } else if (rig.posture === "crouch") {
    // Low compact squat inspecting the floor
    const hips: V3 = [bx, 0.56 + Math.sin(time * 1.5 + seed) * 0.008, bz];
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, -0.07],
      heldProp: undefined,
      footR: { p: local(hips, turn, 0.22 * w, ANKLE_Y - hips[1], 0.14), heading: turn - 0.26, toe: 0.04 },
      footL: { p: local(hips, turn, -0.22 * w, ANKLE_Y - hips[1], 0.14), heading: turn + 0.26, toe: 0.04 },
      kneePoleR: poleVec(turn, 0.65, 0.36, 1.08),
      kneePoleL: poleVec(turn, -0.65, 0.36, 1.08),
      handR: local(hips, turn, 0.28 * w, 0.1, 0.46),
      handL: local(hips, turn, -0.28 * w, 0.1, 0.46),
      handPoseR: "relaxed",
      handPoseL: "relaxed",
      elbowPoleR: poleVec(turn, 0.82, -0.2, -0.45),
      elbowPoleL: poleVec(turn, -0.82, -0.2, -0.45),
      coat: 0.05,
    };
    sideLean = 0;
    fwdLean = 0.42;
    headTurn = turn + liveYaw;
    headPitch = 0.22 + livePitch;
    headRoll = liveRoll;
    lookY -= 0.24;
  } else if (rig.posture === "bow") {
    // Deep respectful anime forward bow
    const hips: V3 = [bx, 1.17, bz];
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, -0.08],
      heldProp: undefined,
      footR: { p: local(hips, turn, 0.13 * w, ANKLE_Y - hips[1], 0), heading: turn - 0.05, toe: 0.02 },
      footL: { p: local(hips, turn, -0.13 * w, ANKLE_Y - hips[1], 0), heading: turn + 0.05, toe: 0.02 },
      kneePoleR: poleVec(turn, 0.22, 0, 1),
      kneePoleL: poleVec(turn, -0.22, 0, 1),
      handR: local(hips, turn, 0.26 * w, 0.28, 0.42),
      handL: local(hips, turn, -0.26 * w, 0.28, 0.42),
      handPoseR: "relaxed",
      handPoseL: "relaxed",
      elbowPoleR: poleVec(turn, 0.72, -0.3, -0.55),
      elbowPoleL: poleVec(turn, -0.72, -0.3, -0.55),
      coat: 0.06,
    };
    sideLean = 0;
    fwdLean = 0.68;
    headTurn = turn;
    headPitch = 0.3 + livePitch * 0.5;
    headRoll = 0;
    lookY -= 0.38;
  } else if (rig.posture === "reach") {
    // Stretching up high on tiptoes looking skyward
    const hips: V3 = [bx, 1.27 + Math.sin(time * 2.0 + seed) * 0.01, bz];
    out = {
      ...out,
      hips,
      lean: [0, 0],
      bend: [0, 0.04],
      heldProp: undefined,
      footR: { p: local(hips, turn, 0.16 * w, ANKLE_Y + 0.06 - hips[1], 0.08), heading: turn - 0.08, toe: 0.36 },
      footL: { p: local(hips, turn, -0.18 * w, ANKLE_Y + 0.05 - hips[1], -0.08), heading: turn + 0.12, toe: 0.34 },
      kneePoleR: poleVec(turn, 0.26, 0, 1),
      kneePoleL: poleVec(turn, -0.26, 0, 1),
      handR: local(hips, turn, 0.72 * w, 1.98, 0.2),
      handL: local(hips, turn, -0.58 * w, 0.68, 0.12),
      handPoseR: "open",
      handPoseL: "open",
      elbowPoleR: poleVec(turn, 0.98, 0.22, -0.35),
      elbowPoleL: poleVec(turn, -0.88, -0.45, -0.45),
      coat: -0.1,
    };
    sideLean = -0.08;
    fwdLean = -0.14;
    headTurn = turn - 0.14 + liveYaw;
    headPitch = -0.38 + livePitch;
    headRoll = -0.08 + liveRoll;
    lookX -= 0.14;
    lookY += 0.56;
  }

  // Apply composable user head & body sliders cleanly on top of ANY posture!
  const userHeadTurn = rig.headTurnDeg * DEG;
  const userHeadNod = rig.headNodDeg * DEG;
  const userHeadTilt = rig.headTiltDeg * DEG;
  const userLeanFwd = rig.leanFwdDeg * DEG;
  const userPeekSide = rig.peekSideDeg * DEG;

  sideLean = clamp(sideLean + userPeekSide, -0.9, 0.9);
  fwdLean = clamp(fwdLean + userLeanFwd, -0.75, 1.05);
  headTurn += userHeadTurn;
  headPitch = clamp(headPitch + userHeadNod, -0.76, 0.82);
  headRoll = clamp(headRoll + userHeadTilt, -0.62, 0.62);

  // When user tilts torso with Lean Fwd / Peek Side sliders, rotate hands around hips so arms follow the leaning upper body!
  if (userLeanFwd !== 0 || userPeekSide !== 0) {
    const frontX = Math.sin(turn);
    const frontZ = Math.cos(turn);
    const rightX = -Math.cos(turn);
    const rightZ = Math.sin(turn);
    const rotateAroundHips = (pt: V3): V3 => {
      const rx = pt[0] - out.hips[0];
      const ry = pt[1] - out.hips[1];
      const rz = pt[2] - out.hips[2];
      // Project into character-local (right, up, front)
      let lr = rx * rightX + rz * rightZ;
      let lu = ry;
      let lf = rx * frontX + rz * frontZ;
      // Rotate forward around right axis (positive userLeanFwd leans +up toward +front)
      const cf = Math.cos(userLeanFwd);
      const sf = Math.sin(userLeanFwd);
      const lu1 = lu * cf - lf * sf;
      const lf1 = lu * sf + lf * cf;
      lu = lu1;
      lf = lf1;
      // Rotate sideways around front axis (positive userPeekSide leans +up toward -right / screen right)
      const cs = Math.cos(userPeekSide);
      const ss = Math.sin(userPeekSide);
      const lu2 = lu * cs + lr * ss;
      const lr2 = -lu * ss + lr * cs;
      lu = lu2;
      lr = lr2;
      return [
        out.hips[0] + rightX * lr + frontX * lf,
        out.hips[1] + lu,
        out.hips[2] + rightZ * lr + frontZ * lf,
      ];
    };
    out = {
      ...out,
      handR: rotateAroundHips(out.handR),
      handL: rotateAroundHips(out.handL),
    };
  }

  // Eyes lead naturally in the direction of head turn and vertical nod!
  lookX = clamp(lookX + userHeadTurn * 0.52, -0.88, 0.88);
  lookY = clamp(lookY - userHeadNod * 0.58, -0.78, 0.78);

  const hasLocalLean =
    rig.posture !== "stand" || rig.leanFwdDeg !== 0 || rig.peekSideDeg !== 0 || out.localLean !== undefined;

  out.localLean = hasLocalLean ? [sideLean, fwdLean] : undefined;
  if (hasLocalLean && rig.posture === "stand") {
    // Prevent double-leaning with legacy world lean when user adjusts lean sliders
    out.lean = [0, 0];
  }

  out.head = {
    ...(out.head ?? {}),
    turn: headTurn,
    pitch: headPitch,
    roll: headRoll,
  };
  out.face = {
    ...out.face,
    look: [lookX, lookY],
  };

  return out;
}
