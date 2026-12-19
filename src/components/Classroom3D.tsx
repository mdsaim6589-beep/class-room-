import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { FACULTY } from '../data/characters';
import { buildCharacter, disposeCharacter, type Env } from '../kit/build';
import {
  createClothState,
  stepClothPhysics,
  toChainSway,
  type ClothBodyState,
} from '../kit/clothPhysics';
import type { SiteLight } from '../kit/paint';
import { buildBangladeshiClassroom, RoomHandles } from '../three/bangladeshiRoom';
import {
  buildClassroomStudentPose,
  buildClassroomTeacherPose,
  getRoomFacultySpec,
  getRoomStudentSpec,
  KIT_D_SCALE,
} from '../three/classroomKitCast';
import {
  getActivityLabel,
  getStudentActivity,
  type StudentActivityKind,
  type TeacherAwareness,
} from '../three/studentActivities';
import { EnvironmentMode, SelectionTarget, Student } from '../types/classroom';
import {
  CAMERA_PRESETS,
  CameraPreset,
  clampCameraInsideRoom,
  getFacultyCoord,
  getFocusCameraForActor,
  getStudentCoord,
  ROOM_BOUNDS,
} from '../utils/classroomCoords';
import {
  computeAspectFrameDimensions,
  computeCharacterTickPlan,
  computeExportFrameCount,
  DEFAULT_DIRECTOR_SHOTS,
  evaluateDirectorSequence,
  EXPORT_RESOLUTIONS,
  getSequenceTotalDuration,
  type AspectFrameMode,
  type CameraPosePair,
  type DirectorShot,
  type DirectorShotTarget,
  type QualityMode,
} from '../utils/directorSequence';
import { DirectorShotsPanel } from './DirectorShotsPanel';
import {
  VideoExportModal,
  type VideoExportConfig,
  type VideoExportProgress,
} from './VideoExportModal';

interface Classroom3DProps {
  students: Student[];
  environment: EnvironmentMode;
  onChangeEnvironment: (env: EnvironmentMode) => void;
}

type DockTab = 'camera' | 'shots';

interface PoseMetaCache {
  turn: number;
  hipY: number;
  isWalking?: boolean;
  activity?: StudentActivityKind;
}

interface ExportEngineHandle {
  startDeterministicExport: (
    config: VideoExportConfig,
    shots: DirectorShot[],
    onProgress: (frame: number, totalFrames: number, statusText: string) => void,
    onDone: (error: string | null, cancelled: boolean) => void,
  ) => void;
  cancelExport: () => void;
}

const ENV_MODES: Array<{ id: EnvironmentMode; label: string }> = [
  { id: 'thiory', label: 'Mr. Thiory' },
  { id: 'joj', label: 'Mr. Joj Sir' },
  { id: 'free', label: 'Tiffin Break' },
];

const ASPECT_OPTIONS: Array<{ id: AspectFrameMode; label: string; title: string }> = [
  { id: 'full', label: 'Full', title: 'Full viewport framing' },
  { id: '16:9', label: '16:9', title: '16:9 YouTube framing' },
  { id: '9:16', label: '9:16', title: '9:16 Shorts / Reels framing' },
];

const ROOM_SUN_DIR: [number, number, number] = [-0.52, 0.78, 0.34];

const ROOM_SITE_LIGHTS: Record<EnvironmentMode, SiteLight> = {
  thiory: {
    lightDir: [-0.54, 0.77, 0.34],
    skyColor: '#EAF4FA',
    groundColor: '#A88A6B',
    color: '#FFF1D4',
    ambient: '#D8CFC1',
  },
  joj: {
    lightDir: [-0.50, 0.80, 0.32],
    skyColor: '#EFF7FC',
    groundColor: '#B59876',
    color: '#FFF5DD',
    ambient: '#DFD6C7',
  },
  free: {
    lightDir: [-0.52, 0.78, 0.34],
    skyColor: '#ECF5FB',
    groundColor: '#AE9272',
    color: '#FFF3D8',
    ambient: '#DCD3C4',
  },
};

function probeSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const str = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return false;
  }
}

function setCharacterCastShadow(grp: THREE.Object3D, enabled: boolean): void {
  grp.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material | undefined;
    // Never cast shadows from BackSide ink outlines, contact shadow blobs, or face decals
    if (
      mat &&
      (mat.side === THREE.BackSide ||
        (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial ||
        mesh.renderOrder < 0)
    ) {
      mesh.castShadow = false;
      return;
    }
    mesh.castShadow = enabled;
  });
}

function pickSupportedWebmMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function waitForWebGLFrame(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  shouldAbort: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    const finishOnFrame = () => {
      if (shouldAbort()) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      window.requestAnimationFrame(done);
      window.setTimeout(done, 48);
    };

    gl.flush();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        finishOnFrame();
        return;
      }
      gl.flush();
      const deadline = performance.now() + 1500;
      const poll = () => {
        if (shouldAbort() || performance.now() >= deadline) {
          gl.deleteSync(sync);
          resolve();
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          window.setTimeout(poll, 8);
        } else {
          gl.deleteSync(sync);
          finishOnFrame();
        }
      };
      window.setTimeout(poll, 4);
    } else {
      finishOnFrame();
    }
  });
}

export function Classroom3D({
  students,
  environment,
  onChangeEnvironment,
}: Classroom3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const envRef = useRef<EnvironmentMode>(environment);
  const isPlayingRef = useRef(true);
  const selectedRef = useRef<SelectionTarget | null>(null);
  const qualityModeRef = useRef<QualityMode>('preview');
  const aspectModeRef = useRef<AspectFrameMode>('full');
  const hudHiddenRef = useRef(false);

  const [activePreset, setActivePreset] = useState<CameraPreset['id']>('overview');
  const [isPlaying, setIsPlaying] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('camera');
  const [hudHidden, setHudHidden] = useState(false);
  const [selected, setSelected] = useState<SelectionTarget | null>(null);
  const [qualityMode, setQualityMode] = useState<QualityMode>('preview');
  const [aspectMode, setAspectMode] = useState<AspectFrameMode>('full');
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });

  // Director Mode (Camera Shot Sequencer)
  const [shots, setShots] = useState<DirectorShot[]>(DEFAULT_DIRECTOR_SHOTS);
  const [isSequencePlaying, setIsSequencePlaying] = useState(false);
  const [activeShotIndex, setActiveShotIndex] = useState<number | null>(null);
  const shotsRef = useRef<DirectorShot[]>(DEFAULT_DIRECTOR_SHOTS);
  const seqPlaybackRef = useRef<{
    active: boolean;
    seqTime: number;
    lastReportedIdx: number;
  }>({
    active: false,
    seqTime: 0,
    lastReportedIdx: -1,
  });

  // Deterministic Video Export state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportConfig, setExportConfig] = useState<VideoExportConfig>({
    resolutionId: '1080p-16:9',
    fps: 60,
    durationSec: 5,
    useDirectorSequence: false,
  });
  const [exportProgress, setExportProgress] = useState<VideoExportProgress>({
    active: false,
    frame: 0,
    totalFrames: 0,
    statusText: 'Preparing Studio renderer...',
    error: null,
  });
  const exportAspectLockRef = useRef<AspectFrameMode | null>(null);
  const [exportAspectLock, setExportAspectLock] = useState<AspectFrameMode | null>(null);

  const exportEngineRef = useRef<ExportEngineHandle | null>(null);

  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS[0].pos),
    target: new THREE.Vector3(...CAMERA_PRESETS[0].target),
    active: false,
  });

  const roomRef = useRef<RoomHandles | null>(null);
  const elapsedRef = useRef(0);

  useEffect(() => {
    envRef.current = environment;
    roomRef.current?.updateEnvironment(environment);
  }, [environment]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    qualityModeRef.current = qualityMode;
  }, [qualityMode]);

  useEffect(() => {
    aspectModeRef.current = aspectMode;
  }, [aspectMode]);

  useEffect(() => {
    hudHiddenRef.current = hudHidden;
  }, [hudHidden]);

  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);

  // Measure outer viewport for exact 16:9 / 9:16 letterbox & pillarbox framing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      setViewportSize({
        w: Math.max(el.clientWidth, 320),
        h: Math.max(el.clientHeight, 240),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keyboard shortcuts: H hides ALL overlays for clean recording; Escape closes card/modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        if (!exportModalOpen) {
          setHudHidden((prev) => !prev);
        }
      }
      if (e.key === 'Escape') {
        if (exportModalOpen && !exportProgress.active) {
          setExportModalOpen(false);
        } else if (hudHiddenRef.current) {
          setHudHidden(false);
        } else {
          setSelected(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportModalOpen, exportProgress.active]);

  const resolveDirectorTarget = useCallback(
    (target: DirectorShotTarget, atElapsedSec: number): CameraPosePair => {
      if (target.kind === 'preset') {
        const preset = CAMERA_PRESETS.find((p) => p.id === target.presetId) ?? CAMERA_PRESETS[0];
        return { pos: preset.pos, target: preset.target };
      }
      if (target.kind === 'faculty') {
        const coord =
          getFacultyCoord(target.facultyId, envRef.current, atElapsedSec) ??
          getFacultyCoord(target.facultyId, target.facultyId === 'joj' ? 'joj' : 'thiory', atElapsedSec);
        if (coord) return getFocusCameraForActor(coord);
        return { pos: CAMERA_PRESETS[0].pos, target: CAMERA_PRESETS[0].target };
      }
      const stu = students.find((s) => s.id === target.studentId) ?? students[0];
      return getFocusCameraForActor(getStudentCoord(stu));
    },
    [students],
  );

  const stopSequence = useCallback(() => {
    seqPlaybackRef.current.active = false;
    seqPlaybackRef.current.lastReportedIdx = -1;
    setIsSequencePlaying(false);
    setActiveShotIndex(null);
  }, []);

  const applyCameraPreset = useCallback(
    (presetId: CameraPreset['id']) => {
      stopSequence();
      const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
      setActivePreset(preset.id);
      cameraGoalRef.current = {
        pos: new THREE.Vector3(...preset.pos),
        target: new THREE.Vector3(...preset.target),
        active: true,
      };
    },
    [stopSequence],
  );

  const previewShot = useCallback(
    (shot: DirectorShot) => {
      stopSequence();
      const pair = resolveDirectorTarget(shot.target, elapsedRef.current);
      if (shot.target.kind === 'preset') {
        setActivePreset(shot.target.presetId);
      }
      cameraGoalRef.current = {
        pos: new THREE.Vector3(...pair.pos),
        target: new THREE.Vector3(...pair.target),
        active: true,
      };
    },
    [resolveDirectorTarget, stopSequence],
  );

  const focusSelected = useCallback(() => {
    if (!selected) return;
    stopSequence();
    if (selected.kind === 'student') {
      const stu = students.find((s) => s.id === selected.id);
      if (!stu) return;
      const focus = getFocusCameraForActor(getStudentCoord(stu));
      cameraGoalRef.current = {
        pos: new THREE.Vector3(...focus.pos),
        target: new THREE.Vector3(...focus.target),
        active: true,
      };
    } else {
      const coord = getFacultyCoord(selected.id, envRef.current, elapsedRef.current);
      if (!coord) return;
      const focus = getFocusCameraForActor(coord);
      cameraGoalRef.current = {
        pos: new THREE.Vector3(...focus.pos),
        target: new THREE.Vector3(...focus.target),
        active: true,
      };
    }
  }, [selected, students, stopSequence]);

  const togglePlaySequence = useCallback(() => {
    if (seqPlaybackRef.current.active) {
      stopSequence();
      return;
    }
    if (shotsRef.current.length === 0) return;
    cameraGoalRef.current.active = false;
    seqPlaybackRef.current = {
      active: true,
      seqTime: 0,
      lastReportedIdx: 0,
    };
    setIsSequencePlaying(true);
    setActiveShotIndex(0);
    if (!isPlayingRef.current) {
      setIsPlaying(true);
    }
  }, [stopSequence]);

  const openExportModal = useCallback(
    (useDirectorSequence: boolean) => {
      stopSequence();
      const seqDur = Math.max(1, Math.round(getSequenceTotalDuration(shotsRef.current)));
      setExportConfig((prev) => ({
        ...prev,
        useDirectorSequence,
        resolutionId:
          aspectModeRef.current === '9:16'
            ? '1080x1920-9:16'
            : aspectModeRef.current === '16:9'
              ? '1080p-16:9'
              : prev.resolutionId,
        durationSec: useDirectorSequence ? seqDur : prev.durationSec,
      }));
      setExportProgress({
        active: false,
        frame: 0,
        totalFrames: 0,
        statusText: '',
        error: null,
      });
      setExportModalOpen(true);
    },
    [stopSequence],
  );

  const handleStartExport = useCallback(() => {
    const engine = exportEngineRef.current;
    if (!engine) return;
    const effectiveDur = exportConfig.useDirectorSequence
      ? Math.max(1, getSequenceTotalDuration(shotsRef.current))
      : exportConfig.durationSec;
    const totalFrames = computeExportFrameCount(effectiveDur, exportConfig.fps);
    const resSpec = EXPORT_RESOLUTIONS[exportConfig.resolutionId];

    exportAspectLockRef.current = resSpec.aspectMode;
    setExportAspectLock(resSpec.aspectMode);
    setExportProgress({
      active: true,
      frame: 0,
      totalFrames,
      statusText: 'Switching to Studio (Max) quality...',
      error: null,
    });

    engine.startDeterministicExport(
      { ...exportConfig, durationSec: effectiveDur },
      shotsRef.current,
      (frame, total, statusText) => {
        setExportProgress({
          active: true,
          frame,
          totalFrames: total,
          statusText,
          error: null,
        });
      },
      (error, cancelled) => {
        exportAspectLockRef.current = null;
        setExportAspectLock(null);
        if (cancelled) {
          setExportProgress({
            active: false,
            frame: 0,
            totalFrames: 0,
            statusText: '',
            error: null,
          });
          return;
        }
        if (error) {
          setExportProgress((prev) => ({
            ...prev,
            active: false,
            error,
          }));
        } else {
          setExportProgress({
            active: false,
            frame: totalFrames,
            totalFrames,
            statusText: 'Export complete',
            error: null,
          });
          setExportModalOpen(false);
        }
      },
    );
  }, [exportConfig]);

  const handleCancelExport = useCallback(() => {
    setExportProgress((prev) => ({
      ...prev,
      statusText: 'Cancelling export...',
    }));
    exportEngineRef.current?.cancelExport();
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const isSoftwareGl = probeSoftwareWebGL();

    // Preview (Fast) default: pixelRatio 1, preserveDrawingBuffer false on real GPUs (true only on software WebGL to avoid blank frames during throttled idle gaps)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      preserveDrawingBuffer: isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#D7E8F0');
    scene.fog = new THREE.Fog('#EBE3D4', 16.5, 31);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.34;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.12, 60);
    camera.position.set(...CAMERA_PRESETS[0].pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS[0].target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minPolarAngle = 0.18;
    controls.minDistance = 0.85;
    controls.maxDistance = 10.5;
    controls.panSpeed = 0.7;
    controls.rotateSpeed = 0.65;
    controls.update();

    const onControlStart = () => {
      cameraGoalRef.current.active = false;
      if (seqPlaybackRef.current.active) {
        seqPlaybackRef.current.active = false;
        seqPlaybackRef.current.lastReportedIdx = -1;
        setIsSequencePlaying(false);
        setActiveShotIndex(null);
      }
    };
    controls.addEventListener('start', onControlStart);

    // 1. Build High-Detail Room 204 Environment (shared materials + instanced details)
    const room = buildBangladeshiClassroom(renderer, envRef.current, !isSoftwareGl);
    scene.add(room.root);
    roomRef.current = room;

    // 2. Mount Cartoon Shorts Kit Character Stage scaled by KIT_D_SCALE (0.44 m / D)
    const castRoot = new THREE.Group();
    castRoot.scale.setScalar(KIT_D_SCALE);
    scene.add(castRoot);

    // Per-character 2-tier coupled pendulum cloth & hair physics states
    const clothStates = new Map<string, ClothBodyState>();
    const poseMetaCache = new Map<string, PoseMetaCache>();
    for (const stu of students) {
      clothStates.set(stu.id, createClothState(Math.PI, 1.0));
    }
    clothStates.set('thiory', createClothState(0, 1.21));
    clothStates.set('joj', createClothState(0, 1.21));

    const activeGroups = new Map<string, THREE.Group>();

    // Golden selection highlight ring in world space
    const selectRingGeo = new THREE.RingGeometry(0.28, 0.36, 32);
    selectRingGeo.rotateX(-Math.PI / 2);
    const selectRingMat = new THREE.MeshBasicMaterial({
      color: '#E7B04C',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const selectRing = new THREE.Mesh(selectRingGeo, selectRingMat);
    selectRing.visible = false;
    scene.add(selectRing);

    // 3. Raycasting for clicking any kit student or teacher directly in 3D
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      const hits = raycaster.intersectObjects(castRoot.children, true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur) {
          if (cur.userData?.targetKind && cur.userData?.targetId) {
            const target: SelectionTarget =
              cur.userData.targetKind === 'faculty'
                ? { kind: 'faculty', id: cur.userData.targetId }
                : { kind: 'student', id: cur.userData.targetId };
            setSelected(target);
            return;
          }
          cur = cur.parent;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let isExporting = false;
    let exportCancelRequested = false;
    let hasBuiltOnce = false;

    const handleResize = () => {
      if (!container || isExporting) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (hasBuiltOnce) {
        renderer.render(scene, camera);
      }
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Helper to swap a character group in `castRoot` without leaking geometry/materials
    const mountKitGroup = (
      key: string,
      nextGroup: THREE.Group | null,
      targetKind: 'student' | 'faculty',
      targetId: string,
      allowCastShadow: boolean,
    ) => {
      const prev = activeGroups.get(key);
      if (prev) {
        castRoot.remove(prev);
        disposeCharacter(prev);
        activeGroups.delete(key);
      }
      if (nextGroup) {
        setCharacterCastShadow(nextGroup, allowCastShadow);
        nextGroup.userData.targetKind = targetKind;
        nextGroup.userData.targetId = targetId;
        castRoot.add(nextGroup);
        activeGroups.set(key, nextGroup);
      }
    };

    const applyQualitySettings = (mode: QualityMode, forExport = false) => {
      const wantStudio = mode === 'studio' || forExport;
      if (forExport) {
        // Exact target pixel dimensions are passed to renderer.setSize(W, H, false), so pixelRatio stays 1
        renderer.setPixelRatio(1);
      } else {
        renderer.setPixelRatio(
          wantStudio && !isSoftwareGl ? Math.min(window.devicePixelRatio || 1, 2) : 1,
        );
      }
      const shadowsOn = !isSoftwareGl;
      renderer.shadowMap.enabled = shadowsOn;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      room.setShadowQuality(!shadowsOn ? 'off' : wantStudio ? 'studio' : 'preview');

      // Update shadow casting on already-mounted seated student groups immediately
      const studentShadows = shadowsOn && wantStudio;
      for (const stu of students) {
        const grp = activeGroups.get(stu.id);
        if (grp) setCharacterCastShadow(grp, studentShadows);
      }
      for (const fid of ['thiory', 'joj'] as const) {
        const grp = activeGroups.get(fid);
        if (grp) setCharacterCastShadow(grp, shadowsOn);
      }
    };

    // 4. Live Animation Loop (Zero rebuilds when paused; smooth 60 FPS continuous motion for all characters & props!)
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastNow = performance.now();
    let elapsed = 0;
    let lastBuiltEnv: EnvironmentMode = envRef.current;
    let lastBuiltQuality: QualityMode = qualityModeRef.current;
    let lastTeacherRebuildElapsed = -Infinity;
    const lastStudentRebuildElapsed = new Array<number>(students.length).fill(-Infinity);
    let staggerCursor = 0;
    let characterRebuilds = 0;
    let renderFrames = 0;
    let fpsSampleStart = performance.now();
    let fpsSampleFrames = 0;
    let liveFps = 60;

    let activeTeacherInfo: TeacherAwareness | null = null;
    let lastThioryPos: [number, number] = [0, 0];
    let lastIsWritingBoard = false;
    let lastBoardProgress = 1;
    const facultyEvalMap = new Map<'thiory' | 'joj', ReturnType<typeof buildClassroomTeacherPose>>();
    const lastActivities = new Map<string, StudentActivityKind>();

    const rebuildCharacterPass = (
      activeEnv: EnvironmentMode,
      activeQuality: QualityMode,
      curElapsed: number,
      rebuildTeachers: boolean,
      studentIndices: number[],
      forceStudioShadows = false,
    ) => {
      const siteLight = ROOM_SITE_LIGHTS[activeEnv];
      const camD: [number, number, number] = [
        camera.position.x / KIT_D_SCALE,
        camera.position.y / KIT_D_SCALE,
        camera.position.z / KIT_D_SCALE,
      ];
      const shadowsOn = !isSoftwareGl;
      const teacherCastShadow = shadowsOn;
      const studentCastShadow = shadowsOn && (activeQuality === 'studio' || forceStudioShadows);

      if (rebuildTeachers) {
        const teacherStepDt = Number.isFinite(lastTeacherRebuildElapsed)
          ? Math.max(0, Math.min(curElapsed - lastTeacherRebuildElapsed, 0.15))
          : 0;
        activeTeacherInfo = null;
        let boardUpdated = false;

        for (const fid of ['thiory', 'joj'] as const) {
          const spec = getRoomFacultySpec(fid);
          const prevCloth = clothStates.get(fid) ?? createClothState(0, 1.21);
          const prevMeta = poseMetaCache.get(fid);

          // Step cloth physics using previous tick's cached pose metadata -> avoids duplicate pose evaluation!
          let nextCloth = prevCloth;
          if (prevMeta && teacherStepDt > 0) {
            nextCloth = stepClothPhysics(
              prevCloth,
              {
                turn: prevMeta.turn,
                hipY: prevMeta.hipY,
                driveX: prevMeta.isWalking ? Math.sin(curElapsed * 5.2) * 0.14 : 0,
                driveZ: prevMeta.isWalking ? -0.18 : 0,
                breeze: 0.22,
                stiffness: spec.clothStiffness,
                damping: spec.clothDamping,
                phaseSeed: spec.phaseSeed,
              },
              teacherStepDt,
            );
            clothStates.set(fid, nextCloth);
          }

          // Single pose evaluation per teacher
          const evaluated = buildClassroomTeacherPose(fid, activeEnv, curElapsed, toChainSway(nextCloth));
          facultyEvalMap.set(fid, evaluated);
          poseMetaCache.set(fid, {
            turn: evaluated.pose.turn,
            hipY: evaluated.pose.hips[1],
            isWalking: evaluated.isWalking,
          });

          if (evaluated.visible) {
            if (fid === 'thiory') {
              lastThioryPos = [evaluated.worldX, evaluated.worldZ];
            }
            if (
              (activeEnv === 'thiory' && fid === 'thiory') ||
              (activeEnv === 'joj' && fid === 'joj')
            ) {
              activeTeacherInfo = {
                x: evaluated.worldX,
                z: evaluated.worldZ,
                headingRad: evaluated.headingRad,
                isWritingBoard: evaluated.isWritingBoard,
              };
              lastIsWritingBoard = evaluated.isWritingBoard;
              if (evaluated.chalkState) {
                lastBoardProgress = evaluated.chalkState.progress;
                room.updateBlackboardWriting(
                  activeEnv,
                  evaluated.chalkState.progress,
                  evaluated.isWritingBoard && evaluated.chalkState.isDrawing
                    ? { x: evaluated.chalkState.canvasX, y: evaluated.chalkState.canvasY }
                    : null,
                );
                boardUpdated = true;
              }
            }
            const kitEnv: Env = {
              cam: camD,
              light: siteLight.lightDir ?? ROOM_SUN_DIR,
              ground: evaluated.groundD,
              shadow: '#321D26',
              shadowStrength: 0.34,
              site: siteLight,
            };
            const grp = buildCharacter(evaluated.pose, spec.style, kitEnv);
            mountKitGroup(fid, grp, 'faculty', fid, teacherCastShadow);
          } else {
            mountKitGroup(fid, null, 'faculty', fid, false);
          }
        }
        if (!boardUpdated) {
          lastIsWritingBoard = false;
          lastBoardProgress = 1;
          room.updateBlackboardWriting(activeEnv, 1, null);
        }
        lastTeacherRebuildElapsed = curElapsed;
        characterRebuilds++;
      }

      if (studentIndices.length > 0) {
        for (const idx of studentIndices) {
          const stu = students[idx];
          if (!stu) continue;
          const spec = getRoomStudentSpec(stu);
          const prevCloth = clothStates.get(stu.id) ?? createClothState(Math.PI, 1.0);
          const prevMeta = poseMetaCache.get(stu.id);
          const prevT = lastStudentRebuildElapsed[idx];
          const studentStepDt = Number.isFinite(prevT)
            ? Math.max(0, Math.min(curElapsed - prevT, 0.15))
            : 0;

          // Step cloth physics using cached previous pose metadata -> single buildClassroomStudentPose call!
          let nextCloth = prevCloth;
          if (prevMeta && studentStepDt > 0) {
            nextCloth = stepClothPhysics(
              prevCloth,
              {
                turn: prevMeta.turn,
                hipY: prevMeta.hipY,
                driveX:
                  prevMeta.activity === 'talking_friend'
                    ? Math.sin(curElapsed * 3.1 + spec.phaseSeed) * 0.06
                    : 0,
                driveZ: 0,
                breeze: 0.24,
                stiffness: spec.clothStiffness,
                damping: spec.clothDamping,
                phaseSeed: spec.phaseSeed,
              },
              studentStepDt,
            );
            clothStates.set(stu.id, nextCloth);
          }

          // Single pose evaluation per student with real-classroom teacher awareness
          const evaluated = buildClassroomStudentPose(
            stu,
            activeEnv,
            curElapsed,
            activeTeacherInfo,
            toChainSway(nextCloth),
          );
          poseMetaCache.set(stu.id, {
            turn: evaluated.headTurn,
            hipY: evaluated.hipY,
            activity: evaluated.activity,
          });
          lastActivities.set(stu.id, evaluated.activity);

          const kitEnv: Env = {
            cam: camD,
            light: siteLight.lightDir ?? ROOM_SUN_DIR,
            ground: evaluated.groundD,
            seatSurface: evaluated.seatSurfaceD,
            shadow: '#321D26',
            shadowStrength: 0.26,
            site: siteLight,
          };
          const grp = buildCharacter(evaluated.pose, spec.style, kitEnv);
          mountKitGroup(stu.id, grp, 'student', stu.id, studentCastShadow);
          lastStudentRebuildElapsed[idx] = curElapsed;
        }
        characterRebuilds++;
      }
    };

    const updateSelectionRing = () => {
      const sel = selectedRef.current;
      let shown = false;
      if (sel?.kind === 'student') {
        const stu = students.find((s) => s.id === sel.id);
        if (stu) {
          const coord = getStudentCoord(stu);
          selectRing.position.set(coord.x, 0.02, coord.y);
          selectRing.visible = true;
          shown = true;
        }
      } else if (sel?.kind === 'faculty') {
        const fe = facultyEvalMap.get(sel.id);
        if (fe?.visible) {
          selectRing.position.set(fe.worldX, fe.worldY + 0.02, fe.worldZ);
          selectRing.visible = true;
          shown = true;
        }
      }
      if (!shown) selectRing.visible = false;
    };

    const scheduleNext = (fn: () => void) => {
      if (disposed || isExporting) return;
      if (isSoftwareGl) {
        const gl = renderer.getContext();
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed || isExporting) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (status === gl.UNSIGNALED) {
              timerId = window.setTimeout(poll, 16);
            } else {
              if (sync) gl.deleteSync(sync);
              timerId = window.setTimeout(fn, 110);
            }
          };
          timerId = window.setTimeout(poll, 16);
        } else {
          timerId = window.setTimeout(fn, 140);
        }
      } else {
        rafId = window.requestAnimationFrame(fn);
      }
    };

    // Pre-allocated scratch vectors for zero GC in render loop
    const _seqPos = new THREE.Vector3();
    const _seqTarget = new THREE.Vector3();

    const tick = () => {
      if (disposed || isExporting) return;
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;

      const playing = isPlayingRef.current;
      if (playing) {
        elapsed += dt;
        elapsedRef.current = elapsed;
      }

      // 1. Director Sequence camera choreography (60 FPS smooth cubic easing)
      if (seqPlaybackRef.current.active && shotsRef.current.length > 0) {
        seqPlaybackRef.current.seqTime += dt;
        const evalSeq = evaluateDirectorSequence(
          shotsRef.current,
          seqPlaybackRef.current.seqTime,
          (t) => resolveDirectorTarget(t, elapsed),
        );
        if (evalSeq) {
          _seqPos.set(...evalSeq.pos);
          _seqTarget.set(...evalSeq.target);
          camera.position.copy(_seqPos);
          controls.target.copy(_seqTarget);
          if (evalSeq.shotIndex !== seqPlaybackRef.current.lastReportedIdx) {
            seqPlaybackRef.current.lastReportedIdx = evalSeq.shotIndex;
            setActiveShotIndex(evalSeq.shotIndex);
          }
          if (evalSeq.completed) {
            seqPlaybackRef.current.active = false;
            seqPlaybackRef.current.lastReportedIdx = -1;
            setIsSequencePlaying(false);
            setActiveShotIndex(null);
          }
        }
      } else if (cameraGoalRef.current.active) {
        // 2. Smooth damped camera preset/focus transitions (60 FPS)
        const k = isSoftwareGl ? 0.55 : 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(cameraGoalRef.current.pos, k);
        controls.target.lerp(cameraGoalRef.current.target, k);
        if (
          camera.position.distanceTo(cameraGoalRef.current.pos) < 0.03 &&
          controls.target.distanceTo(cameraGoalRef.current.target) < 0.03
        ) {
          camera.position.copy(cameraGoalRef.current.pos);
          controls.target.copy(cameraGoalRef.current.target);
          cameraGoalRef.current.active = false;
        }
      }

      controls.update();

      const [cx, ch, cz] = clampCameraInsideRoom([
        camera.position.x,
        camera.position.y,
        camera.position.z,
      ]);
      camera.position.set(cx, ch, cz);
      controls.target.x = Math.max(ROOM_BOUNDS.minX + 0.35, Math.min(ROOM_BOUNDS.maxX - 0.35, controls.target.x));
      controls.target.y = Math.max(0.45, Math.min(ROOM_BOUNDS.roofH - 0.45, controls.target.y));
      controls.target.z = Math.max(0.15, Math.min(ROOM_BOUNDS.maxY - 0.35, controls.target.z));

      // 3. Always animate ceiling fans, mango trees, and dust smoothly at 60 FPS when live
      const stepDt = playing ? dt : 0;
      if (stepDt > 0) {
        for (let i = 0; i < room.ceilingFans.length; i++) {
          room.ceilingFans[i].rotation.y += stepDt * (4.6 + i * 0.25);
        }
        for (let i = 0; i < room.treeCanopies.length; i++) {
          room.treeCanopies[i].rotation.z = Math.sin(elapsed * 0.9 + i * 1.4) * 0.035;
        }
        room.updateDust(elapsed);
      }

      // 4. Quality switch sync (Preview vs Studio)
      const activeEnv = envRef.current;
      const activeQuality = qualityModeRef.current;
      const envChanged = activeEnv !== lastBuiltEnv;
      const qualityChanged = activeQuality !== lastBuiltQuality;
      if (qualityChanged || !hasBuiltOnce) {
        applyQualitySettings(activeQuality, false);
      }

      // 5. Pure character rebuild scheduler: skips completely when paused + unchanged!
      const plan = computeCharacterTickPlan({
        isPlaying: playing,
        hasBuiltOnce,
        envChanged,
        qualityChanged,
        forceRebuildAll: false,
        qualityMode: activeQuality,
        elapsed,
        lastTeacherRebuildElapsed,
        studentCount: students.length,
        staggerCursor,
        lastStudentRebuildElapsed,
      });

      if (!plan.skipAllRebuilds) {
        rebuildCharacterPass(
          activeEnv,
          activeQuality,
          elapsed,
          plan.rebuildTeachers,
          plan.studentIndicesToRebuild,
        );
        hasBuiltOnce = true;
        lastBuiltEnv = activeEnv;
        lastBuiltQuality = activeQuality;
        staggerCursor = plan.nextStaggerCursor;
      }

      updateSelectionRing();
      renderer.render(scene, camera);
      renderFrames++;
      fpsSampleFrames++;
      const fpsWindowMs = now - fpsSampleStart;
      if (fpsWindowMs >= 500) {
        liveFps = Math.round((fpsSampleFrames * 1000) / fpsWindowMs);
        fpsSampleStart = now;
        fpsSampleFrames = 0;
      }

      // Expose inspectable runtime telemetry for diagnostics & verification
      const vals = Array.from(lastActivities.values());
      const firstStudentGrp = activeGroups.get(students[0]?.id ?? '');
      let seatedStudentCastShadow = false;
      if (firstStudentGrp) {
        firstStudentGrp.traverse((c) => {
          if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).castShadow) {
            seatedStudentCastShadow = true;
          }
        });
      }

      (window as unknown as Record<string, unknown>).__ROOM204_STATE__ = {
        elapsed: Number(elapsed.toFixed(2)),
        fanAngle: Number((room.ceilingFans[0]?.rotation.y ?? 0).toFixed(2)),
        camPos: [Number(cx.toFixed(2)), Number(ch.toFixed(2)), Number(cz.toFixed(2))],
        target: [
          Number(controls.target.x.toFixed(2)),
          Number(controls.target.y.toFixed(2)),
          Number(controls.target.z.toFixed(2)),
        ],
        studentCount: students.length,
        sleepingCount: vals.filter((a) => a === 'sleeping').length,
        thinkingCount: vals.filter((a) => a === 'thinking').length,
        talkingCount: vals.filter((a) => a === 'talking_friend' || a === 'debating').length,
        thioryPos: [Number(lastThioryPos[0].toFixed(2)), Number(lastThioryPos[1].toFixed(2))],
        isWritingBoard: lastIsWritingBoard,
        boardProgress: Number(lastBoardProgress.toFixed(3)),
        cueSpriteCount: 0,
        rigEngine: 'cartoon-shorts-kit',
        isSoftwareGl,
        qualityMode: activeQuality,
        pixelRatio: renderer.getPixelRatio(),
        shadowMapSize: room.sunLight.shadow.mapSize.width,
        seatedStudentCastShadow,
        characterRebuilds,
        renderFrames,
        liveFps,
        targetFps: 60,
        isPlaying: playing,
        aspectMode: exportAspectLockRef.current ?? aspectModeRef.current,
        hudHidden: hudHiddenRef.current,
        isSequencePlaying: seqPlaybackRef.current.active,
        isExporting,
      };

      scheduleNext(tick);
    };

    // 5. Deterministic Video Export Engine (Studio Max quality + 1/fps stepping + WebM MediaRecorder)
    exportEngineRef.current = {
      cancelExport: () => {
        exportCancelRequested = true;
      },
      startDeterministicExport: (config, seqShots, onProgress, onDone) => {
        if (isExporting || disposed) return;

        const mimeType = pickSupportedWebmMimeType();
        if (typeof MediaRecorder === 'undefined' || !mimeType) {
          onDone('WebM MediaRecorder is not supported in this browser.', false);
          return;
        }

        isExporting = true;
        exportCancelRequested = false;
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);

        const prevCamPos = camera.position.clone();
        const prevCamTarget = controls.target.clone();
        const prevAspect = camera.aspect;
        const prevElapsed = elapsed;
        const prevQuality = qualityModeRef.current;
        const prevSelectVisible = selectRing.visible;

        const resSpec = EXPORT_RESOLUTIONS[config.resolutionId];
        const totalFrames = computeExportFrameCount(config.durationSec, config.fps);
        const stepDt = 1 / config.fps;

        const runExport = async () => {
          let recorder: MediaRecorder | null = null;
          let stream: MediaStream | null = null;
          const chunks: BlobPart[] = [];

          try {
            // Lock renderer to exact Studio Max resolution (updateStyle=false preserves CSS layout)
            applyQualitySettings('studio', true);
            camera.aspect = resSpec.width / resSpec.height;
            camera.updateProjectionMatrix();
            renderer.setSize(resSpec.width, resSpec.height, false);
            selectRing.visible = false;

            const canvasEl = renderer.domElement as HTMLCanvasElement & {
              captureStream?: (fps?: number) => MediaStream;
            };
            if (!canvasEl.captureStream) {
              throw new Error('Canvas captureStream API is unavailable in this browser.');
            }
            stream = canvasEl.captureStream(0);
            const videoTrack = stream.getVideoTracks()[0] as
              | (MediaStreamTrack & { requestFrame?: () => void })
              | undefined;

            recorder = new MediaRecorder(stream, {
              mimeType,
              videoBitsPerSecond: config.fps >= 60 ? 14_000_000 : 10_000_000,
            });
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) chunks.push(ev.data);
            };
            const stopPromise = new Promise<void>((resolve) => {
              if (!recorder) {
                resolve();
                return;
              }
              recorder.onstop = () => resolve();
            });

            recorder.start();

            // Yield briefly so the progress modal paints before heavy Studio frame 0 work begins
            await new Promise<void>((resolve) => window.setTimeout(resolve, 20));

            const allStudentIndices = Array.from({ length: students.length }, (_, i) => i);
            const activeEnv = envRef.current;
            let exportElapsed = prevElapsed;

            for (let f = 0; f < totalFrames; f++) {
              if (disposed || exportCancelRequested) break;

              exportElapsed += stepDt;
              const seqTime = f * stepDt;

              // Update Director camera choreography if exporting a sequence
              if (config.useDirectorSequence && seqShots.length > 0) {
                const evalSeq = evaluateDirectorSequence(seqShots, seqTime, (t) =>
                  resolveDirectorTarget(t, exportElapsed),
                );
                if (evalSeq) {
                  const [ecx, ech, ecz] = clampCameraInsideRoom(evalSeq.pos);
                  camera.position.set(ecx, ech, ecz);
                  controls.target.set(...evalSeq.target);
                  camera.lookAt(controls.target);
                }
              }

              // Step fans, trees, dust deterministically by 1 / fps
              for (let i = 0; i < room.ceilingFans.length; i++) {
                room.ceilingFans[i].rotation.y += stepDt * (4.6 + i * 0.25);
              }
              for (let i = 0; i < room.treeCanopies.length; i++) {
                room.treeCanopies[i].rotation.z = Math.sin(exportElapsed * 0.9 + i * 1.4) * 0.035;
              }
              room.updateDust(exportElapsed);

              // Rebuild all 26 characters cleanly at Studio quality for this exact frame
              rebuildCharacterPass(activeEnv, 'studio', exportElapsed, true, allStudentIndices, true);

              renderer.render(scene, camera);
              await waitForWebGLFrame(renderer.getContext(), () => disposed || exportCancelRequested);
              if (disposed || exportCancelRequested) break;

              if (videoTrack && typeof videoTrack.requestFrame === 'function') {
                videoTrack.requestFrame();
              }

              const label = config.useDirectorSequence
                ? `Rendering Director sequence (${resSpec.shortLabel})...`
                : `Rendering Studio clip (${resSpec.shortLabel})...`;
              onProgress(f + 1, totalFrames, label);

              // Yield a short slice so Cancel clicks and React progress updates process immediately
              await new Promise<void>((resolve) => window.setTimeout(resolve, 4));
            }

            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            await Promise.race([
              stopPromise,
              new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
            ]);

            if (!exportCancelRequested && !disposed && chunks.length > 0) {
              const blob = new Blob(chunks, { type: mimeType });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              const suffix = config.useDirectorSequence ? 'sequence' : activeEnv;
              link.download = `room204-${suffix}-${resSpec.width}x${resSpec.height}-${config.fps}fps.webm`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(url), 4000);
            }

            const wasCancelled = exportCancelRequested;
            // Restore live viewport & previous quality cleanly
            isExporting = false;
            camera.position.copy(prevCamPos);
            controls.target.copy(prevCamTarget);
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
            controls.update();
            selectRing.visible = prevSelectVisible;
            applyQualitySettings(prevQuality, false);
            hasBuiltOnce = true;
            handleResize();
            hasBuiltOnce = false; // Force a clean live resync frame on next tick
            lastNow = performance.now();

            onDone(null, wasCancelled);
            if (!disposed) scheduleNext(tick);
          } catch (err) {
            isExporting = false;
            camera.position.copy(prevCamPos);
            controls.target.copy(prevCamTarget);
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
            controls.update();
            selectRing.visible = prevSelectVisible;
            applyQualitySettings(prevQuality, false);
            hasBuiltOnce = true;
            handleResize();
            hasBuiltOnce = false;
            lastNow = performance.now();

            const msg = err instanceof Error ? err.message : 'Video export failed.';
            onDone(msg, false);
            if (!disposed) scheduleNext(tick);
          } finally {
            stream?.getTracks().forEach((t) => t.stop());
          }
        };

        void runExport();
      },
    };

    tick();

    return () => {
      disposed = true;
      exportCancelRequested = true;
      exportEngineRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      for (const grp of activeGroups.values()) {
        castRoot.remove(grp);
        disposeCharacter(grp);
      }
      activeGroups.clear();
      selectRingGeo.dispose();
      selectRingMat.dispose();
      room.disposables.forEach((d) => d.dispose());
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [students, resolveDirectorTarget]);

  const effectiveAspectMode: AspectFrameMode = exportAspectLock ?? aspectMode;
  const frameDims = computeAspectFrameDimensions(
    viewportSize.w,
    viewportSize.h,
    effectiveAspectMode,
  );
  const isFramed = effectiveAspectMode !== 'full';

  const selectedStudent =
    selected?.kind === 'student'
      ? students.find((s) => s.id === selected.id) ?? null
      : null;
  const selectedFaculty =
    selected?.kind === 'faculty' ? FACULTY[selected.id] : null;

  const sequenceDurationSec = getSequenceTotalDuration(shots);

  return (
    <section
      ref={stageRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0D1411]"
    >
      {/* Aspect-Locked or Full-Viewport 3D Classroom Canvas */}
      <div
        className={`relative overflow-hidden bg-[#16211C] transition-shadow ${
          isFramed ? 'border border-white/18 shadow-2xl' : 'h-full w-full'
        }`}
        style={
          isFramed
            ? { width: `${frameDims.width}px`, height: `${frameDims.height}px` }
            : undefined
        }
      >
        <div
          ref={mountRef}
          data-testid="room204-canvas-mount"
          className="h-full w-full cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D Room 204 Classroom"
        />

        {/* Subtle Aspect Frame Corner Marker when letterboxed/pillarboxed (hidden in Clean HUD mode) */}
        {isFramed && !hudHidden && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 rounded bg-black/55 px-2 py-0.5 font-mono text-[10px] text-[#D7E0DA] tabular-nums">
            {effectiveAspectMode} Frame
          </div>
        )}
      </div>

      {/* ALL Overlays hidden when hudHidden is true for clean recording */}
      {!hudHidden && (
        <>
          {/* Minimal Top-Left Scene Title (No backdrop-blur over WebGL) */}
          <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 rounded-md border border-white/15 bg-[#16231E]/92 px-3 py-1.5 text-xs text-[#F4F1E8]">
            <span className="font-display font-semibold tracking-tight">Room 204</span>
            <span className="text-[#9DB2A6]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#D2DDD6]">
              {environment === 'thiory'
                ? 'Physics with Mr. Thiory'
                : environment === 'joj'
                  ? 'Mr. Joj Sir Visiting'
                  : 'Tiffin Break'}
            </span>
            {isSequencePlaying && activeShotIndex !== null && shots[activeShotIndex] && (
              <>
                <span className="text-[#9DB2A6]" aria-hidden="true">
                  ·
                </span>
                <span className="font-medium text-[#E6C07B] tabular-nums">
                  Shot {activeShotIndex + 1}/{shots.length}: {shots[activeShotIndex].label}
                </span>
              </>
            )}
          </div>

          {/* Discreet Top-Right Inspect Card ONLY when user clicks a character in 3D */}
          {(selectedStudent || selectedFaculty) && (
            <div className="absolute top-3 right-3 w-[256px] rounded-lg border border-white/15 bg-[#15221D]/94 p-3 text-[#F3EFE6] shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold">
                    {selectedStudent ? selectedStudent.name : selectedFaculty?.name}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[#B8C7BF]">
                    {selectedStudent
                      ? `Bench ${selectedStudent.benchNumber}${selectedStudent.seat} · ${getRoomStudentSpec(selectedStudent).buildLabel}`
                      : selectedFaculty?.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="cursor-pointer rounded p-1 text-[#A7B8AF] hover:bg-white/10 hover:text-white"
                  aria-label="Close character card"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-[#E6C07B]">
                {selectedStudent
                  ? getActivityLabel(getStudentActivity(selectedStudent, environment))
                  : environment === 'free'
                    ? 'Observing classroom'
                    : 'Writing on board & teaching class'}
              </p>
              <button
                type="button"
                onClick={focusSelected}
                className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#D89B3C] px-2.5 py-1 text-xs font-medium text-[#141A17] hover:bg-[#E2AA52]"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Look Closer</span>
              </button>
            </div>
          )}

          {/* Sleek Collapsible Bottom-Center Control Dock */}
          <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-col items-center">
            <div className="pointer-events-auto w-full max-w-[1080px] overflow-hidden rounded-lg border border-white/15 bg-[#15221D]/95 text-[#F3EFE6] shadow-xl">
              {/* Primary Row: Environment | Quality | Framing | Playback + Export + Hide HUD */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5">
                {/* Environment Switcher */}
                <div className="flex flex-wrap items-center gap-1">
                  {ENV_MODES.map((m) => {
                    const active = environment === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeEnvironment(m.id)}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#D89B3C] text-[#141A17]'
                            : 'bg-white/10 text-[#E5E2D8] hover:bg-white/20'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Production Controls: Quality, Framing, Playback, Export, Clean HUD */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Preview (Fast) vs Studio (Max) Toggle */}
                  <div
                    className="flex items-center rounded-md bg-black/35 p-0.5"
                    role="group"
                    aria-label="Render quality mode"
                  >
                    <button
                      type="button"
                      onClick={() => setQualityMode('preview')}
                      className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        qualityMode === 'preview'
                          ? 'bg-[#2C6B52] text-white'
                          : 'text-[#C5D2CA] hover:text-white'
                      }`}
                      title="Smooth 60 FPS, 1x pixel ratio, lightweight shadows"
                    >
                      <Zap className="h-3 w-3" aria-hidden="true" />
                      <span>Preview (Fast)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setQualityMode('studio')}
                      className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        qualityMode === 'studio'
                          ? 'bg-[#D89B3C] text-[#141A17]'
                          : 'text-[#C5D2CA] hover:text-white'
                      }`}
                      title="Max quality at 60 FPS: HiDPI, 2048px soft shadows on all characters"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>Studio (Max)</span>
                    </button>
                  </div>

                  {/* Aspect Ratio Framing Toggle */}
                  <div
                    className="flex items-center rounded-md bg-black/35 p-0.5"
                    role="group"
                    aria-label="Aspect ratio framing"
                  >
                    {ASPECT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAspectMode(opt.id)}
                        title={opt.title}
                        className={`cursor-pointer whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                          aspectMode === opt.id
                            ? 'bg-white/20 text-white'
                            : 'text-[#B8C7BF] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Play / Pause */}
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-[#F3EFE6] hover:bg-white/20"
                    aria-label={isPlaying ? 'Pause classroom motion' : 'Play classroom motion'}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Live</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Paused</span>
                      </>
                    )}
                  </button>

                  {/* Export Video Button */}
                  <button
                    type="button"
                    onClick={() => openExportModal(false)}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md bg-[#2C6B52] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#357E60]"
                    aria-label="Export Video"
                  >
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export Video</span>
                  </button>

                  {/* Reset Camera */}
                  <button
                    type="button"
                    onClick={() => applyCameraPreset('overview')}
                    className="inline-flex cursor-pointer items-center rounded-md bg-white/10 p-1.5 text-xs text-[#D7DED9] hover:bg-white/20"
                    title="Reset camera to overview"
                    aria-label="Reset camera to overview"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {/* Clean HUD Hide All Overlays (H) */}
                  <button
                    type="button"
                    onClick={() => setHudHidden(true)}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md bg-white/10 px-2 py-1 text-xs text-[#D7DED9] hover:bg-white/20"
                    title="Hide all overlays for clean recording (Shortcut: H)"
                    aria-label="Hide all overlays"
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Clean HUD</span>
                  </button>

                  {/* Collapse / Expand Lower Drawer */}
                  <button
                    type="button"
                    onClick={() => setDockOpen((o) => !o)}
                    className="inline-flex cursor-pointer items-center rounded-md bg-white/10 p-1.5 text-xs text-[#D7DED9] hover:bg-white/20"
                    aria-label={dockOpen ? 'Collapse camera and shots drawer' : 'Expand camera and shots drawer'}
                    aria-expanded={dockOpen}
                  >
                    {dockOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Tab Switcher + Drawer Body (Camera Presets | Director Shots) */}
              {dockOpen && (
                <>
                  <div className="flex items-center justify-between border-t border-white/10 bg-black/15 px-3 py-1">
                    <div className="flex items-center gap-1" role="tablist" aria-label="Dock panels">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={dockTab === 'camera'}
                        onClick={() => setDockTab('camera')}
                        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          dockTab === 'camera'
                            ? 'bg-white/16 text-white'
                            : 'text-[#A9B9B0] hover:text-white'
                        }`}
                      >
                        <Camera className="h-3 w-3" aria-hidden="true" />
                        <span>Camera Presets</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={dockTab === 'shots'}
                        onClick={() => setDockTab('shots')}
                        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          dockTab === 'shots'
                            ? 'bg-white/16 text-white'
                            : 'text-[#A9B9B0] hover:text-white'
                        }`}
                      >
                        <Clapperboard className="h-3 w-3" aria-hidden="true" />
                        <span>Shots ({shots.length})</span>
                      </button>
                    </div>
                    <span className="hidden text-[10px] text-[#9FB0A6] md:inline">
                      Drag to orbit · Scroll to zoom · Click character · Press H for clean recording
                    </span>
                  </div>

                  {dockTab === 'camera' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/25 px-3 py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CAMERA_PRESETS.map((p) => {
                          const active = activePreset === p.id && !isSequencePlaying;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => applyCameraPreset(p.id)}
                              className={`cursor-pointer whitespace-nowrap rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                                active
                                  ? 'bg-[#2C6B52] text-white'
                                  : 'bg-white/8 text-[#CFD9D2] hover:bg-white/16 hover:text-white'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <DirectorShotsPanel
                      shots={shots}
                      students={students}
                      selectedActor={selected}
                      isSequencePlaying={isSequencePlaying}
                      activeShotIndex={activeShotIndex}
                      onChangeShots={setShots}
                      onTogglePlaySequence={togglePlaySequence}
                      onExportSequence={() => openExportModal(true)}
                      onPreviewShot={previewShot}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Invisible-until-hover restore handle when all overlays are hidden (keeps recordings 100% clean) */}
      {hudHidden && (
        <button
          type="button"
          onClick={() => setHudHidden(false)}
          className="fixed right-3 bottom-3 z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/20 bg-[#15221D]/92 px-3 py-1.5 text-xs font-medium text-[#F4F1E8] opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
          aria-label="Show overlays"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Show HUD (H)</span>
        </button>
      )}

      {/* Deterministic Video Export Modal */}
      <VideoExportModal
        open={exportModalOpen}
        config={exportConfig}
        sequenceDurationSec={sequenceDurationSec}
        sequenceShotCount={shots.length}
        progress={exportProgress}
        onChangeConfig={setExportConfig}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
        onClose={() => setExportModalOpen(false)}
      />
    </section>
  );
}
