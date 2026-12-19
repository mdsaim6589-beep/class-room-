import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import {
  CLOTH_FIXED_DT,
  createClothState,
  preRollCloth,
  resolveClothVertexCollisions,
  sampleChainSway,
  stepClothForFrame,
  stepClothPhysics,
  toChainSway,
  type LegCapsule,
} from "./clothPhysics";

describe("Multi-Link Real-Life Hair & Cloth Pendulum Physics", () => {
  it("produces realistic 2-tier S-curve whip (tip follows mid with lag & greater amplitude) and settles smoothly", () => {
    let st = createClothState(0, 1.21);
    for (let i = 0; i < 30; i++) {
      st = stepClothPhysics(
        st,
        {
          turn: (i + 1) * 0.12,
          hipY: 1.21,
          driveX: 0,
          driveZ: 0,
          breeze: 0,
        },
        1 / 60
      );
    }
    assert.ok(Math.abs(st.midX) > 0.08, `midX should swing during turn, got ${st.midX}`);
    assert.ok(
      Math.abs(st.tipX) > Math.abs(st.midX),
      `tip should whip cleanly past mid with S-curve follow-through (midX=${st.midX}, tipX=${st.tipX})`
    );
    assert.ok(st.billow > 0.03, `spinning should billow hair/cloth outward, got ${st.billow}`);

    // Verify smooth Bezier sampling from anchored root (t=0) to tip (t=1)
    const chain = toChainSway(st);
    const root = sampleChainSway(chain, 0);
    const tip = sampleChainSway(chain, 1);
    assert.equal(root.x, 0);
    assert.ok(Math.abs(tip.x - st.tipX) < 1e-6);

    // Let settle with zero motion and zero breeze
    const finalTurn = 30 * 0.12;
    for (let i = 0; i < 240; i++) {
      st = stepClothPhysics(
        st,
        {
          turn: finalTurn,
          hipY: 1.21,
          driveX: 0,
          driveZ: 0,
          breeze: 0,
        },
        1 / 60
      );
    }
    assert.ok(Math.abs(st.midX) < 0.015, `midX should settle near 0, got ${st.midX}`);
    assert.ok(Math.abs(st.tipX) < 0.02, `tipX should settle near 0, got ${st.tipX}`);
    assert.ok(Math.abs(st.billow) < 0.015, `billow should settle near 0, got ${st.billow}`);
  });

  it("produces lively organic hair & fabric flutter under studio breeze", () => {
    let st = createClothState(0, 1.21);
    let maxTip = 0;
    for (let i = 0; i < 120; i++) {
      st = stepClothPhysics(
        st,
        {
          turn: 0,
          hipY: 1.21,
          driveX: 0,
          driveZ: 0,
          breeze: 1.0,
        },
        1 / 60
      );
      maxTip = Math.max(maxTip, Math.hypot(st.tipX, st.tipZ));
    }
    assert.ok(maxTip > 0.22, `breeze should drive visible real-life tip sway, maxTip=${maxTip}`);
    assert.ok(Number.isFinite(st.tipX) && Number.isFinite(st.billow));
  });

  it("strictly pushes cloth vertices outside leg capsules so clothes never intersect legs", () => {
    const legCapsules: LegCapsule[] = [
      { a: new THREE.Vector3(-0.18, 1.15, 0), b: new THREE.Vector3(-0.18, 0.62, 0.18), radius: 0.15 },
      { a: new THREE.Vector3(0.18, 1.15, 0), b: new THREE.Vector3(0.18, 0.62, -0.14), radius: 0.15 },
    ];
    const axisCenter = new THREE.Vector3(0, 0.85, 0);

    const p = new THREE.Vector3(-0.17, 0.85, 0.09);
    resolveClothVertexCollisions(p, axisCenter, legCapsules);

    const seg = new THREE.Vector3().subVectors(legCapsules[0].b, legCapsules[0].a);
    const t = Math.max(
      0,
      Math.min(1, new THREE.Vector3().subVectors(p, legCapsules[0].a).dot(seg) / seg.lengthSq())
    );
    const closest = legCapsules[0].a.clone().addScaledVector(seg, t);
    const dist = p.distanceTo(closest);
    assert.ok(
      dist >= legCapsules[0].radius - 1e-4,
      `cloth vertex must be pushed strictly outside leg capsule (dist=${dist}, radius=${legCapsules[0].radius})`
    );
  });

  it("stepClothForFrame sub-steps 30fps frames at 1/60s to match 60Hz preview identically", () => {
    let st60 = createClothState(0, 1.21);
    let st30 = createClothState(0, 1.21);
    const omega = 1.8; // rad/s constant rotation
    const baseInput = { hipY: 1.21, driveX: 0.25, driveZ: -0.1, breeze: 0.65, phaseSeed: 1.2 };

    // Simulate 1.0 second: 60 steps at 1/60s vs 30 steps at 1/30s
    for (let f = 1; f <= 30; f++) {
      const tMid = (f * 2 - 1) * CLOTH_FIXED_DT;
      const tEnd = f * 2 * CLOTH_FIXED_DT;
      st60 = stepClothPhysics(st60, { ...baseInput, turn: omega * tMid }, CLOTH_FIXED_DT);
      st60 = stepClothPhysics(st60, { ...baseInput, turn: omega * tEnd }, CLOTH_FIXED_DT);

      st30 = stepClothForFrame(st30, { ...baseInput, turn: omega * tEnd }, 1 / 30);
    }

    assert.ok(Math.abs(st30.midX - st60.midX) < 1e-9, `midX parity mismatch: ${st30.midX} vs ${st60.midX}`);
    assert.ok(Math.abs(st30.tipX - st60.tipX) < 1e-9, `tipX parity mismatch: ${st30.tipX} vs ${st60.tipX}`);
    assert.ok(Math.abs(st30.tipZ - st60.tipZ) < 1e-9, `tipZ parity mismatch: ${st30.tipZ} vs ${st60.tipZ}`);
    assert.ok(Math.abs(st30.billow - st60.billow) < 1e-9, `billow parity mismatch: ${st30.billow} vs ${st60.billow}`);
    assert.ok(Math.abs(st30.time - st60.time) < 1e-9, `time parity mismatch: ${st30.time} vs ${st60.time}`);
  });

  it("preRollCloth settles cloth & hair at fixed 1/60s steps into steady breeze", () => {
    const input = { turn: 0.2, hipY: 1.21, driveX: 0, driveZ: 0, breeze: 0.8, phaseSeed: 0.5 };
    const settled = preRollCloth(input, 1.5);
    assert.ok(Math.abs(settled.time - 1.5) < 1e-6);
    assert.ok(Math.hypot(settled.tipX, settled.tipZ) > 0.05, "pre-rolled cloth should already carry natural breeze sway");
    assert.ok(settled.billow > 0.05, "pre-rolled cloth should carry steady breeze billow");
  });
});
