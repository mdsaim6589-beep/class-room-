import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  CAST_LIST,
  D_SCALE,
  buildCastPose,
  getLineupLayout,
  type CastGroupId,
  type CharacterId,
  type EmotionMode,
  type GestureMode,
  type LineupSlot,
} from "../cast/steinsGateCast";
import { buildCharacter, disposeCharacter } from "../kit/build";
import {
  createClothState,
  stepClothForFrame,
  toChainSway,
  type ClothBodyState,
} from "../kit/clothPhysics";
import { addSkeletonOverlay } from "../kit/debug";
import { applyHumanPosture, type HumanRigControl } from "../kit/humanPoser";
import { LIGHTING_PRESETS, type LightingPresetId } from "../scene/lightingPresets";
import { createCastStage } from "../scene/stage";

export type ViewFocus = "lineup" | CharacterId;

export interface CastViewportProps {
  castGroup: CastGroupId;
  focus: ViewFocus;
  gesture: GestureMode;
  emotion: EmotionMode;
  humanRig: HumanRigControl;
  lighting: LightingPresetId;
  turnDeg: number;
  turntable: boolean;
  breeze: boolean;
  showSkeleton: boolean;
  showHeightGrid: boolean;
  onSelectCharacter: (id: CharacterId) => void;
}

interface CameraGoal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

function getCameraGoal(focus: ViewFocus, slots: LineupSlot[]): CameraGoal {
  if (focus === "lineup") {
    if (slots.length >= 8) {
      return {
        pos: new THREE.Vector3(0, 1.2, 10.45),
        target: new THREE.Vector3(0, 0.86, 0),
      };
    }
    if (slots.length === 5) {
      return {
        pos: new THREE.Vector3(0, 1.08, 6.45),
        target: new THREE.Vector3(0, 0.85, 0),
      };
    }
    return {
      pos: new THREE.Vector3(0, 1.06, 5.55),
      target: new THREE.Vector3(0, 0.84, 0),
    };
  }
  const slot = slots.find((s) => s.member.id === focus) ?? slots[0];
  const targetY = (slot.member.heightCm / 100) * 0.48;
  return {
    pos: new THREE.Vector3(slot.x, targetY + 0.1, 3.68),
    target: new THREE.Vector3(slot.x, targetY, 0),
  };
}

/** Staggered natural eye blink wave (0 = open, 1 = closed). */
function blinkAmount(timeSec: number, offset: number): number {
  const period = 4.6 + (offset % 1.3);
  const phase = (timeSec + offset) % period;
  if (phase > 0.16) return 0;
  return Math.sin((phase / 0.16) * Math.PI);
}

const PHASE_SEEDS: Record<CharacterId, number> = {
  mayuri: 0.4,
  okabe: 1.7,
  kurisu: 3.1,
  daru: 4.5,
  faris: 0.9,
  luka: 2.3,
  moeka: 3.8,
  rounder: 5.1,
  braun: 5.9,
};

export function CastViewport({
  castGroup,
  focus,
  gesture,
  emotion,
  humanRig,
  lighting,
  turnDeg,
  turntable,
  breeze,
  showSkeleton,
  showHeightGrid,
  onSelectCharacter,
}: CastViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    castGroup,
    focus,
    gesture,
    emotion,
    humanRig,
    lighting,
    turnDeg,
    turntable,
    breeze,
    showSkeleton,
    showHeightGrid,
    onSelectCharacter,
  });
  stateRef.current = {
    castGroup,
    focus,
    gesture,
    emotion,
    humanRig,
    lighting,
    turnDeg,
    turntable,
    breeze,
    showSkeleton,
    showHeightGrid,
    onSelectCharacter,
  };

  const wakeRef = useRef<
    | ((opts?: {
        refocus?: boolean;
        rosterChanged?: boolean;
        lightingChanged?: boolean;
        forceRebuild?: boolean;
        impulse?: boolean;
      }) => void)
    | null
  >(null);

  useEffect(() => {
    wakeRef.current?.({ rosterChanged: true, refocus: true, forceRebuild: true, impulse: true });
  }, [castGroup]);

  useEffect(() => {
    wakeRef.current?.({ refocus: true, forceRebuild: true });
  }, [focus]);

  useEffect(() => {
    wakeRef.current?.({ lightingChanged: true, forceRebuild: true });
  }, [lighting]);

  useEffect(() => {
    wakeRef.current?.({ forceRebuild: true, impulse: true });
  }, [gesture, turnDeg, humanRig.posture, humanRig.grabItem, humanRig.grabHand]);

  useEffect(() => {
    wakeRef.current?.({ forceRebuild: true });
  }, [
    emotion,
    turntable,
    breeze,
    showSkeleton,
    showHeightGrid,
    humanRig.handPose,
    humanRig.headTurnDeg,
    humanRig.headNodDeg,
    humanRig.headTiltDeg,
    humanRig.leanFwdDeg,
    humanRig.peekSideDeg,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = false;
    try {
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa/i.test(rendererStr);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialPreset = LIGHTING_PRESETS[stateRef.current.lighting];
    scene.background = new THREE.Color(initialPreset.backgroundHex);
    scene.fog = new THREE.FogExp2(initialPreset.fogHex, initialPreset.siteLight.fogDensity ?? 0.016);

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 1440) / Math.max(container.clientHeight || 900, 1),
      0.1,
      60
    );
    const initialSlots = getLineupLayout(stateRef.current.castGroup);
    const startGoal = getCameraGoal(stateRef.current.focus, initialSlots);
    camera.position.copy(startGoal.pos);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = initialPreset.id === "night" ? 0.22 : 0.25;
    pmrem.dispose();

    const sunLight = new THREE.DirectionalLight(initialPreset.sunHex, initialPreset.sunIntensity);
    sunLight.position.set(...initialPreset.sunDir).multiplyScalar(6);
    sunLight.castShadow = true;
    const shadowSize = isSoftwareGl ? 1024 : 2048;
    sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    sunLight.shadow.camera.left = -5.6;
    sunLight.shadow.camera.right = 5.6;
    sunLight.shadow.camera.top = 3.2;
    sunLight.shadow.camera.bottom = -2.2;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 18;
    sunLight.shadow.bias = -0.0008;
    sunLight.shadow.normalBias = 0.02;
    sunLight.shadow.radius = 2.4;
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight(
      initialPreset.hemiSkyHex,
      initialPreset.hemiGroundHex,
      initialPreset.hemiIntensity
    );
    scene.add(hemiLight);

    const stage = createCastStage();
    stage.updateRoster(initialSlots, initialPreset.id === "night");
    stage.applyLighting(initialPreset);
    stage.heightChart.visible = stateRef.current.showHeightGrid;
    scene.add(stage.group);

    const castRoot = new THREE.Group();
    castRoot.scale.setScalar(D_SCALE);
    scene.add(castRoot);

    const activeCharacters = new Map<CharacterId, THREE.Group>();
    const clothStates = new Map<CharacterId, ClothBodyState>();
    for (const m of CAST_LIST) {
      clothStates.set(m.id, createClothState(m.lineupTurn, 1.21));
    }

    let lastCamDir = new THREE.Vector3();
    let walkFrame = 0;
    let simTime = 0;
    let turntableRad = 0;
    let physicsSettleFrames = 0;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(startGoal.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.25;
    controls.maxDistance = 14.5;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.enablePan = true;
    controls.update();

    let camGoal: CameraGoal | null = null;
    let isPointerDown = false;
    let pointerDownPos = { x: 0, y: 0 };

    const clearCharacters = () => {
      for (const grp of activeCharacters.values()) {
        castRoot.remove(grp);
        disposeCharacter(grp);
      }
      activeCharacters.clear();
    };

    const kickClothImpulse = () => {
      for (const m of CAST_LIST) {
        const st = clothStates.get(m.id);
        if (!st) continue;
        const dir = m.id === "kurisu" || m.id === "daru" || m.id === "faris" ? -1 : 1;
        st.midVelX += dir * 1.45;
        st.tipVelX += dir * 0.9;
        st.billowVel += 0.95;
      }
    };

    const rebuildCast = (dt: number) => {
      const st = stateRef.current;
      const preset = LIGHTING_PRESETS[st.lighting];
      const slots = getLineupLayout(st.castGroup);
      clearCharacters();

      const camD: [number, number, number] = [
        camera.position.x / D_SCALE,
        camera.position.y / D_SCALE,
        camera.position.z / D_SCALE,
      ];
      const turnOffsetRad = (st.turnDeg * Math.PI) / 180 + turntableRad;
      const breezeLevel = st.breeze ? 0.96 : isSoftwareGl ? 0.14 : 0.22;

      for (const slot of slots) {
        const member = slot.member;
        const atD: [number, number] = [slot.x / D_SCALE, 0];
        const baseTurn = st.focus === "lineup" ? slot.turn : 0;
        const turn = baseTurn + turnOffsetRad;

        const blink = isSoftwareGl ? 0 : blinkAmount(simTime, PHASE_SEEDS[member.id]);
        const basePrelim = buildCastPose(member.id, {
          atD,
          turn,
          gesture: st.gesture,
          emotion: st.emotion,
          frame: walkFrame,
          blink,
          time: simTime,
        });
        const prelim = applyHumanPosture(
          basePrelim,
          member.id,
          st.humanRig,
          simTime,
          member.style.width ?? 1
        );

        const prevCloth = clothStates.get(member.id) ?? createClothState(turn, prelim.hips[1]);
        const gestureDriveZ =
          st.gesture === "shock" ? -0.36 : st.gesture === "laugh" ? -0.22 : st.gesture === "point" ? -0.16 : 0;
        const walkDriveX = st.gesture === "walk" ? (prelim.coat ?? 0) * 0.58 : (prelim.coat ?? 0) * 0.22;
        const nextCloth =
          dt > 0
            ? stepClothForFrame(
                prevCloth,
                {
                  turn,
                  hipY: prelim.hips[1],
                  driveX: walkDriveX,
                  driveZ: gestureDriveZ,
                  breeze: breezeLevel,
                  stiffness:
                    member.id === "faris"
                      ? 15
                      : member.id === "kurisu"
                        ? 17
                        : member.id === "mayuri" || member.id === "luka"
                          ? 23
                          : 21,
                  damping:
                    member.id === "faris"
                      ? 3.8
                      : member.id === "kurisu"
                        ? 4.4
                        : member.id === "mayuri" || member.id === "luka"
                          ? 5.0
                          : 5.4,
                  phaseSeed: PHASE_SEEDS[member.id],
                },
                dt
              )
            : prevCloth;
        clothStates.set(member.id, nextCloth);

        const pose = {
          ...prelim,
          clothSway: toChainSway(nextCloth),
        };

        const charGroup = buildCharacter(pose, member.style, {
          cam: camD,
          light: preset.sunDir,
          ground: 0,
          shadow: preset.shadowHex,
          shadowStrength: preset.shadowStrength,
          shadowLength: preset.shadowLength,
          site: preset.siteLight,
        });
        charGroup.userData.characterId = member.id;

        if (st.showSkeleton) {
          addSkeletonOverlay(charGroup, 0.036);
        }

        charGroup.traverse((obj) => {
          obj.userData.characterId = member.id;
        });

        castRoot.add(charGroup);
        activeCharacters.set(member.id, charGroup);
      }

      lastCamDir.copy(camera.position).sub(controls.target).normalize();
    };

    const applySceneLighting = () => {
      const preset = LIGHTING_PRESETS[stateRef.current.lighting];
      scene.background = new THREE.Color(preset.backgroundHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(preset.fogHex);
        scene.fog.density = preset.siteLight.fogDensity ?? 0.016;
      } else if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(preset.fogHex);
      }
      sunLight.color.set(preset.sunHex);
      sunLight.intensity = preset.sunIntensity;
      sunLight.position.set(...preset.sunDir).multiplyScalar(6);
      hemiLight.color.set(preset.hemiSkyHex);
      hemiLight.groundColor.set(preset.hemiGroundHex);
      hemiLight.intensity = preset.hemiIntensity;
      scene.environmentIntensity = preset.id === "night" ? 0.22 : 0.25;
      stage.applyLighting(preset);
    };

    rebuildCast(0);

    let disposed = false;
    let drawPending = false;
    let animId = 0;
    let timerId = 0;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      if (!isSoftwareGl) {
        animId = requestAnimationFrame(cb);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(cb, 45);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        timerId = window.setTimeout(cb, 45);
      }
    };

    const isContinuousActive = () => {
      const st = stateRef.current;
      return (
        !isSoftwareGl ||
        st.gesture === "walk" ||
        st.humanRig.posture === "climb" ||
        st.humanRig.posture === "wave" ||
        st.turntable ||
        st.breeze
      );
    };

    const renderFrame = (forceRebuild = false, dt = 0) => {
      if (disposed) return;
      stage.heightChart.visible = stateRef.current.showHeightGrid;

      const curDir = camera.position.clone().sub(controls.target).normalize();
      if (forceRebuild || curDir.angleTo(lastCamDir) > 0.025) {
        rebuildCast(dt);
      }
      renderer.render(scene, camera);
    };

    const scheduleStep = (forceRebuild = false) => {
      if (disposed || drawPending) return;
      drawPending = true;
      afterDraw(() => {
        drawPending = false;
        if (disposed) return;

        const now = performance.now();
        const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
        lastTime = now;

        let keepGoing = false;
        let needsRebuild = forceRebuild;

        if (camGoal) {
          if (isSoftwareGl) {
            camera.position.copy(camGoal.pos);
            controls.target.copy(camGoal.target);
            camGoal = null;
          } else {
            const lambda = 7.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoal.pos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoal.pos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoal.pos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoal.target.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoal.target.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoal.target.z, lambda, dt);
            if (
              camera.position.distanceTo(camGoal.pos) < 0.012 &&
              controls.target.distanceTo(camGoal.target) < 0.012
            ) {
              camera.position.copy(camGoal.pos);
              controls.target.copy(camGoal.target);
              camGoal = null;
            } else {
              keepGoing = true;
            }
          }
          controls.update();
        } else if (controls.enableDamping) {
          const moved = controls.update();
          if (moved) keepGoing = true;
        }

        const st = stateRef.current;
        if (st.turntable) {
          turntableRad = (turntableRad + dt * 0.72) % (Math.PI * 2);
          needsRebuild = true;
          keepGoing = true;
        }

        if (st.gesture === "walk") {
          walkFrame = (walkFrame + dt * 30) % 212;
          needsRebuild = true;
          keepGoing = true;
        }

        if (st.breeze || st.humanRig.posture === "climb" || st.humanRig.posture === "wave" || !isSoftwareGl) {
          simTime += dt;
          needsRebuild = true;
          keepGoing = true;
        } else if (physicsSettleFrames > 0) {
          simTime += dt;
          physicsSettleFrames--;
          needsRebuild = true;
          keepGoing = true;
        }

        renderFrame(needsRebuild, needsRebuild ? dt : 0);

        if (keepGoing || isContinuousActive()) {
          scheduleStep(false);
        }
      });
    };

    wakeRef.current = (opts) => {
      const st = stateRef.current;
      const slots = getLineupLayout(st.castGroup);
      if (opts?.rosterChanged) {
        stage.updateRoster(slots, st.lighting === "night");
      }
      if (opts?.lightingChanged) {
        applySceneLighting();
      }
      if (opts?.refocus) {
        camGoal = getCameraGoal(st.focus, slots);
      }
      if (opts?.impulse) {
        kickClothImpulse();
      }
      if (opts?.forceRebuild) {
        physicsSettleFrames = isSoftwareGl ? 6 : 28;
      }
      lastTime = performance.now();
      scheduleStep(Boolean(opts?.forceRebuild));
    };

    const onControlStart = () => {
      camGoal = null;
      renderer.domElement.style.cursor = "grabbing";
    };
    const onControlEnd = () => {
      renderer.domElement.style.cursor = "grab";
    };
    const onControlChange = () => {
      scheduleStep(false);
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);
    controls.addEventListener("change", onControlChange);

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (distMoved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      const hits = raycaster.intersectObjects(castRoot.children, true);
      for (const h of hits) {
        const cid = h.object.userData.characterId as CharacterId | undefined;
        if (cid) {
          stateRef.current.onSelectCharacter(cid);
          break;
        }
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      scheduleStep(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(entry.contentRect.width, 1);
      const h = Math.max(entry.contentRect.height, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderFrame(false, 0);
    });
    ro.observe(container);

    renderFrame(false, 0);
    if (!isSoftwareGl) {
      scheduleStep(false);
    }

    return () => {
      disposed = true;
      wakeRef.current = null;
      cancelAnimationFrame(animId);
      clearTimeout(timerId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.removeEventListener("change", onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      clearCharacters();
      stage.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      data-testid="cast-viewport"
      data-cast-group={castGroup}
      data-focus={focus}
      data-gesture={gesture}
      data-emotion={emotion}
      data-posture={humanRig.posture}
      data-hand-pose={humanRig.handPose}
      data-grab-item={humanRig.grabItem}
      data-lighting={lighting}
      data-turntable={turntable ? "on" : "off"}
      data-breeze={breeze ? "on" : "off"}
    >
      <div ref={mountRef} className="h-full w-full" />
      {contextLost && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#F1ECE3]/90 text-sm font-medium text-[#321D26]">
          Restoring 3D stage context...
        </div>
      )}
    </div>
  );
}
