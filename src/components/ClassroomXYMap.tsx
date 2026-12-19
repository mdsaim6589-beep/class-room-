import { useMemo, useState } from 'react';
import { Crosshair, Eye, MessageSquare, UserRound } from 'lucide-react';
import { getStudentGender } from '../anime/oakridgeCast';
import { FACULTY } from '../data/characters';
import { getActivityLabel, getStudentActivity } from '../three/studentActivities';
import { Archetype, EnvironmentMode, SelectionTarget, Student } from '../types/classroom';
import {
  ActorCoord,
  BENCH_COORDS,
  CameraTelemetry,
  computeCameraVisibility,
  getFacultyCoord,
  getStudentCoord,
  ROOM_BOUNDS,
} from '../utils/classroomCoords';

interface ClassroomXYMapProps {
  students: Student[];
  environment: EnvironmentMode;
  cameraTelemetry: CameraTelemetry;
  simTime: number;
  selected: SelectionTarget | null;
  onSelectTarget: (target: SelectionTarget) => void;
  onFocusActor: (actor: ActorCoord) => void;
  onInspectTarget: (target: SelectionTarget) => void;
  onChatWithTarget: (target: SelectionTarget) => void;
}

const ARCH_COLOR: Record<Archetype, string> = {
  good: '#1D6B4E',
  funny: '#C07016',
  quiet: '#33618C',
  brilliant: '#9B2D2A',
};

// SVG architectural coordinate projection:
// Room X: [-4.8 .. +4.8] -> svgX: [38 .. 294]
// Room Y: [0.0 .. 10.8]  -> svgY: [34 .. 322]
const PAD_L = 38;
const PAD_R = 18;
const PAD_T = 34;
const PAD_B = 26;
const SVG_W = 312;
const SVG_H = 348;
const INNER_W = SVG_W - PAD_L - PAD_R; // 256
const INNER_H = SVG_H - PAD_T - PAD_B; // 288

function toSvgX(x: number): number {
  const u = (x - ROOM_BOUNDS.minX) / ROOM_BOUNDS.width;
  return PAD_L + u * INNER_W;
}

function toSvgY(y: number): number {
  const u = (y - ROOM_BOUNDS.minY) / ROOM_BOUNDS.depth;
  return PAD_T + u * INNER_H;
}

export function ClassroomXYMap({
  students,
  environment,
  cameraTelemetry,
  simTime,
  selected,
  onSelectTarget,
  onFocusActor,
  onInspectTarget,
  onChatWithTarget,
}: ClassroomXYMapProps) {
  const [listFilter, setListFilter] = useState<'visible' | 'all'>('visible');

  const actors = useMemo(() => {
    const list: ActorCoord[] = students.map(getStudentCoord);
    const thiory = getFacultyCoord('thiory', environment, simTime);
    const joj = getFacultyCoord('joj', environment, simTime);
    if (thiory) list.push(thiory);
    if (joj) list.push(joj);
    return list;
  }, [students, environment, simTime]);

  const visibility = useMemo(
    () => computeCameraVisibility(cameraTelemetry, actors),
    [cameraTelemetry, actors],
  );

  const visibleSet = useMemo(() => new Set(visibility.visibleIds), [visibility.visibleIds]);

  const visibleStudentCount = useMemo(
    () => students.filter((s) => visibleSet.has(s.id)).length,
    [students, visibleSet],
  );

  const selectedActor = useMemo(() => {
    if (!selected) return null;
    return actors.find((a) => a.kind === selected.kind && a.id === selected.id) ?? null;
  }, [actors, selected]);

  const selectedStudent =
    selected?.kind === 'student'
      ? students.find((s) => s.id === selected.id) ?? null
      : null;
  const selectedFaculty =
    selected?.kind === 'faculty' ? FACULTY[selected.id] : null;

  const conePointsAttr = useMemo(
    () =>
      visibility.conePolygon
        .map(([px, py]) => `${toSvgX(px).toFixed(1)},${toSvgY(py).toFixed(1)}`)
        .join(' '),
    [visibility.conePolygon],
  );

  const filteredStudents = useMemo(() => {
    const sorted = [...students].sort((a, b) => a.benchNumber - b.benchNumber || (a.seat === 'A' ? -1 : 1));
    if (listFilter === 'visible') {
      return sorted.filter((s) => visibleSet.has(s.id));
    }
    return sorted;
  }, [students, listFilter, visibleSet]);

  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-[#D8D1C4] bg-[#FCFBF7] p-3.5 shadow-sm">
      {/* Header & Live Visibility Summary */}
      <div className="flex items-start justify-between gap-2 border-b border-[#E5DFD3] pb-2.5">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#1C2320]">
            X–Y Axis &amp; Camera Sightline
          </h2>
          <p className="text-[11px] text-[#5B655F]">
            Exact meter coordinates &amp; live FOV frustum
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md bg-[#E6F2EC] px-2 py-1 text-[11px] font-semibold text-[#185A3F]">
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{visibleStudentCount} / 24 in view</span>
        </div>
      </div>

      {/* Live Camera Coordinate Bar */}
      <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#E6E0D4] bg-[#F5F2EA] px-2.5 py-1.5 font-mono text-[10px] text-[#323C36]">
        <div>
          <span className="text-[#6B746E]">CAM X </span>
          <span className="font-semibold">{cameraTelemetry.pos[0].toFixed(2)}m</span>
        </div>
        <div>
          <span className="text-[#6B746E]">CAM Y </span>
          <span className="font-semibold">{cameraTelemetry.pos[2].toFixed(2)}m</span>
        </div>
        <div>
          <span className="text-[#6B746E]">HT </span>
          <span className="font-semibold">{cameraTelemetry.pos[1].toFixed(2)}m</span>
        </div>
      </div>

      {/* Interactive Architectural X-Y Floorplan SVG */}
      <div className="overflow-hidden rounded-lg border border-[#DDD6C8] bg-[#F7F4EC] p-1">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Room 204 X-Y coordinate floorplan showing 24 seated students and live camera visibility cone"
        >
          {/* Room Floor Interior */}
          <rect
            x={PAD_L}
            y={PAD_T}
            width={INNER_W}
            height={INNER_H}
            fill="#FBF9F4"
            stroke="#59685E"
            strokeWidth="1.5"
          />

          {/* Raised Teacher Dais shading (Y: 0..2.05m) */}
          <rect
            x={toSvgX(-4.0)}
            y={toSvgY(0)}
            width={toSvgX(3.6) - toSvgX(-4.0)}
            height={toSvgY(ROOM_BOUNDS.daisDepth) - toSvgY(0)}
            fill="#ECE9DF"
            stroke="#CFC9BA"
            strokeWidth="0.75"
          />

          {/* X-axis Grid Lines (-4, -2, 0, +2, +4) */}
          {[-4, -2, 0, 2, 4].map((gx) => {
            const sx = toSvgX(gx);
            return (
              <g key={`gx-${gx}`}>
                <line
                  x1={sx}
                  y1={PAD_T}
                  x2={sx}
                  y2={PAD_T + INNER_H}
                  stroke={gx === 0 ? '#CBD3CE' : '#E8E4DA'}
                  strokeDasharray={gx === 0 ? '3,3' : '2,3'}
                  strokeWidth={gx === 0 ? '1' : '0.75'}
                />
                <text
                  x={sx}
                  y={SVG_H - 9}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontFamily="monospace"
                  fill="#5A635D"
                >
                  {gx > 0 ? `+${gx}` : gx}
                </text>
              </g>
            );
          })}

          {/* Y-axis Grid Lines (0, 2, 4, 6, 8, 10) */}
          {[0, 2, 4, 6, 8, 10].map((gy) => {
            const sy = toSvgY(gy);
            return (
              <g key={`gy-${gy}`}>
                <line
                  x1={PAD_L}
                  y1={sy}
                  x2={PAD_L + INNER_W}
                  y2={sy}
                  stroke="#E8E4DA"
                  strokeDasharray="2,3"
                  strokeWidth="0.75"
                />
                <text
                  x={PAD_L - 6}
                  y={sy + 3}
                  textAnchor="end"
                  fontSize="8.5"
                  fontFamily="monospace"
                  fill="#5A635D"
                >
                  {gy}m
                </text>
              </g>
            );
          })}

          {/* Axis Labels */}
          <text x={PAD_L + INNER_W / 2} y={13} textAnchor="middle" fontSize="9" fontWeight="700" fill="#1D3A2F">
            CHALKBOARD (Y = 0m)
          </text>
          <text x={PAD_L + INNER_W / 2} y={SVG_H - 1} textAnchor="middle" fontSize="7.5" fill="#6D7670">
            X-Axis (meters) · Left Window (-X) to Right Door (+X)
          </text>

          {/* Left Wall Veranda Windows markers */}
          {[2.65, 5.55, 8.45].map((wz, idx) => (
            <rect
              key={`win-${idx}`}
              x={PAD_L - 3.5}
              y={toSvgY(wz - 0.92)}
              width={4}
              height={toSvgY(wz + 0.92) - toSvgY(wz - 0.92)}
              fill="#4E96B8"
              rx="1"
            />
          ))}

          {/* Front Blackboard bar */}
          <rect
            x={toSvgX(-2.5)}
            y={PAD_T - 3}
            width={toSvgX(2.1) - toSvgX(-2.5)}
            height={5}
            fill="#1D382E"
            rx="1"
          />

          {/* Right Doorway gap */}
          <rect
            x={PAD_L + INNER_W - 1.5}
            y={toSvgY(1.25)}
            width={4}
            height={toSvgY(2.35) - toSvgY(1.25)}
            fill="#8D5D38"
            rx="1"
          />

          {/* Live Camera FOV Visibility Wedge */}
          <polygon
            points={conePointsAttr}
            fill="rgba(26, 134, 92, 0.14)"
            stroke="rgba(26, 134, 92, 0.55)"
            strokeWidth="1.2"
          />

          {/* Camera Sightline Ray from Camera to Look Target */}
          <line
            x1={toSvgX(visibility.camXY[0])}
            y1={toSvgY(visibility.camXY[1])}
            x2={toSvgX(visibility.targetXY[0])}
            y2={toSvgY(visibility.targetXY[1])}
            stroke="#1A865C"
            strokeWidth="1.2"
            strokeDasharray="3,2.5"
          />
          <circle
            cx={toSvgX(visibility.targetXY[0])}
            cy={toSvgY(visibility.targetXY[1])}
            r="3"
            fill="none"
            stroke="#1A865C"
            strokeWidth="1.2"
          />

          {/* 12 Bangladeshi Wooden Long Benches */}
          {BENCH_COORDS.map((b) => {
            const x0 = toSvgX(b.x - b.width / 2);
            const w = toSvgX(b.x + b.width / 2) - x0;
            const deskTopY = toSvgY(b.deskY - 0.2);
            const benchBotY = toSvgY(b.seatY + 0.16);
            return (
              <g key={`bench-${b.benchNumber}`}>
                <rect
                  x={x0}
                  y={deskTopY}
                  width={w}
                  height={benchBotY - deskTopY}
                  rx="2.5"
                  fill="#E4D4BE"
                  stroke="#9C7A58"
                  strokeWidth="0.9"
                />
                {/* Desk writing plank highlight */}
                <rect
                  x={x0 + 1}
                  y={deskTopY + 1}
                  width={w - 2}
                  height={(benchBotY - deskTopY) * 0.44}
                  rx="1.5"
                  fill="#C49E76"
                  opacity="0.55"
                />
                <text
                  x={toSvgX(b.x)}
                  y={deskTopY + 8}
                  textAnchor="middle"
                  fontSize="6.8"
                  fontWeight="700"
                  fill="#5E432C"
                >
                  B{b.benchNumber}
                </text>
              </g>
            );
          })}

          {/* 24 Seated Students plotted at EXACT (X, Y) coordinates */}
          {students.map((stu) => {
            const c = getStudentCoord(stu);
            const sx = toSvgX(c.x);
            const sy = toSvgY(c.y);
            const isVis = visibleSet.has(stu.id);
            const isSel = selected?.kind === 'student' && selected.id === stu.id;
            const isFemale = getStudentGender(stu) === 'female';
            const fill = ARCH_COLOR[stu.archetype];

            return (
              <g
                key={stu.id}
                className="cursor-pointer"
                onClick={() => onSelectTarget({ kind: 'student', id: stu.id })}
              >
                <title>
                  {`${stu.name} (${isFemale ? 'Girl' : 'Boy'}, ${stu.archetype}) · Bench ${stu.benchNumber}${stu.seat} · X:${c.x}m, Y:${c.y}m · ${isVis ? 'IN CAMERA VIEW' : 'Outside view'}`}
                </title>
                {/* Visibility ring */}
                {isVis && (
                  <circle
                    cx={sx}
                    cy={sy}
                    r={isSel ? 8.2 : 6.4}
                    fill="none"
                    stroke={isSel ? '#D98E1F' : '#1A865C'}
                    strokeWidth={isSel ? '2' : '1.3'}
                  />
                )}
                {!isVis && isSel && (
                  <circle
                    cx={sx}
                    cy={sy}
                    r="8"
                    fill="none"
                    stroke="#D98E1F"
                    strokeWidth="2"
                  />
                )}
                {/* Distinct shape: diamond for girls, circle for boys */}
                {isFemale ? (
                  <rect
                    x={sx - 3.9}
                    y={sy - 3.9}
                    width="7.8"
                    height="7.8"
                    rx="1.2"
                    transform={`rotate(45 ${sx} ${sy})`}
                    fill={fill}
                    opacity={isVis ? 1 : 0.38}
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                ) : (
                  <circle
                    cx={sx}
                    cy={sy}
                    r="4.3"
                    fill={fill}
                    opacity={isVis ? 1 : 0.38}
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                )}
              </g>
            );
          })}

          {/* Active Faculty Markers (Mr. Thiory / Mr. Joj Sir) */}
          {(['thiory', 'joj'] as const).map((fid) => {
            const fc = getFacultyCoord(fid, environment, simTime);
            if (!fc) return null;
            const sx = toSvgX(fc.x);
            const sy = toSvgY(fc.y);
            const isVis = visibleSet.has(fid);
            const isSel = selected?.kind === 'faculty' && selected.id === fid;
            return (
              <g
                key={fid}
                className="cursor-pointer"
                onClick={() => onSelectTarget({ kind: 'faculty', id: fid })}
              >
                <title>{`${fc.label} · X:${fc.x}m, Y:${fc.y}m · ${isVis ? 'IN CAMERA VIEW' : 'Outside view'}`}</title>
                <circle
                  cx={sx}
                  cy={sy}
                  r={isSel ? 9 : 7.2}
                  fill={fid === 'joj' ? '#1E4C3E' : '#8A2B24'}
                  stroke={isSel ? '#F4B942' : isVis ? '#2FE082' : '#FFFFFF'}
                  strokeWidth={isSel ? '2.2' : '1.5'}
                />
                <text
                  x={sx}
                  y={sy + 2.8}
                  textAnchor="middle"
                  fontSize="7"
                  fontWeight="700"
                  fill="#FFFFFF"
                >
                  {fid === 'joj' ? 'J' : 'T'}
                </text>
              </g>
            );
          })}

          {/* Live 3D Camera Position Marker */}
          <g
            transform={`translate(${toSvgX(visibility.camXY[0])}, ${toSvgY(visibility.camXY[1])}) rotate(${(visibility.headingRad * 180) / Math.PI + 90})`}
          >
            <polygon
              points="0,-8 6,5 -6,5"
              fill="#111A16"
              stroke="#FFFFFF"
              strokeWidth="1.4"
            />
            <circle cx="0" cy="0" r="2" fill="#4ADE80" />
          </g>
        </svg>
      </div>

      {/* Compact Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] text-[#55605A]">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#1D6B4E]" />
          Girl
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D6B4E]" />
          Boy
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#1A865C]" />
          In Camera View
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#111A16]" />
          Camera
        </span>
      </div>

      {/* Selected Actor Coordinate Card + Instant Focus Camera */}
      {selectedActor && (
        <div className="rounded-lg border border-[#D4CBB9] bg-[#F5F1E8] p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#1C2320]">
                  {selectedActor.label}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    visibleSet.has(selectedActor.id)
                      ? 'bg-[#DFF2E8] text-[#17593D]'
                      : 'bg-[#ECE7DD] text-[#666E68]'
                  }`}
                >
                  {visibleSet.has(selectedActor.id) ? 'In View' : 'Out of View'}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-[10px] text-[#4E5A53]">
                X: {selectedActor.x >= 0 ? `+${selectedActor.x.toFixed(2)}` : selectedActor.x.toFixed(2)}m · Y: {selectedActor.y.toFixed(2)}m
                {selectedStudent
                  ? ` · Bench ${selectedStudent.benchNumber}${selectedStudent.seat} (${getStudentGender(selectedStudent) === 'female' ? 'Girl' : 'Boy'})`
                  : ''}
              </p>
              {selectedStudent && (
                <p className="mt-0.5 text-[11px] font-medium text-[#1E5640]">
                  Now: {getActivityLabel(getStudentActivity(selectedStudent, environment))}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onFocusActor(selectedActor)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-[#1E352D] px-2.5 py-1 text-[11px] font-medium text-[#F7F5F0] transition-colors hover:bg-[#28473C]"
            >
              <Crosshair className="h-3 w-3" aria-hidden="true" />
              <span>Look At</span>
            </button>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[#3D4741]">
            {selectedStudent
              ? selectedStudent.behaviors[environment]
              : selectedFaculty?.classroomEffect}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onInspectTarget(selected!)}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-[#CCC4B4] bg-[#FCFBF7] px-2 py-1 text-[11px] font-medium text-[#1C2320] hover:bg-[#EFECE4]"
            >
              <UserRound className="h-3 w-3" aria-hidden="true" />
              <span>Dossier</span>
            </button>
            <button
              type="button"
              onClick={() => onChatWithTarget(selected!)}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-[#1E352D] bg-[#FCFBF7] px-2 py-1 text-[11px] font-medium text-[#1E352D] hover:bg-[#EBF2EE]"
            >
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              <span>Chat</span>
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Student Coordinate Table (Visible in Camera vs All 24) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between border-b border-[#E5DFD3] pb-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setListFilter('visible')}
              className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                listFilter === 'visible'
                  ? 'bg-[#1E352D] text-[#F7F5F0]'
                  : 'text-[#55605A] hover:bg-[#EFECE4]'
              }`}
            >
              Camera Sees ({visibleStudentCount})
            </button>
            <button
              type="button"
              onClick={() => setListFilter('all')}
              className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                listFilter === 'all'
                  ? 'bg-[#1E352D] text-[#F7F5F0]'
                  : 'text-[#55605A] hover:bg-[#EFECE4]'
              }`}
            >
              All 24 Seats
            </button>
          </div>
          <span className="text-[10px] text-[#6E7771]">Click to focus</span>
        </div>

        <div className="max-h-[168px] space-y-1 overflow-y-auto pr-0.5">
          {filteredStudents.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-[#6E7771]">
              No students inside current camera angle — pan or choose a preset.
            </p>
          ) : (
            filteredStudents.map((stu) => {
              const c = getStudentCoord(stu);
              const isSel = selected?.kind === 'student' && selected.id === stu.id;
              const isVis = visibleSet.has(stu.id);
              const isFemale = getStudentGender(stu) === 'female';
              const actLabel = getActivityLabel(getStudentActivity(stu, environment));
              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => {
                    onSelectTarget({ kind: 'student', id: stu.id });
                    onFocusActor(c);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2 py-1 text-left transition-colors ${
                    isSel
                      ? 'border-[#1E352D] bg-[#E8F1EC]'
                      : 'border-transparent bg-[#F5F2EA]/70 hover:border-[#D6CFC0] hover:bg-[#EFEBE1]'
                  }`}
                >
                  <div className="flex min-w-0 flex-col">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`inline-block h-2 w-2 shrink-0 ${isFemale ? 'rotate-45 rounded-[1px]' : 'rounded-full'}`}
                        style={{ backgroundColor: ARCH_COLOR[stu.archetype] }}
                      />
                      <span className="truncate text-[11px] font-medium text-[#1C2320]">
                        {stu.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-[#66706A]">
                        B{stu.benchNumber}{stu.seat}
                      </span>
                    </div>
                    <span className="truncate pl-3.5 text-[10px] text-[#5B665F]">
                      {actLabel}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px]">
                    <span className="text-[#4F5A54]">
                      ({c.x.toFixed(1)}, {c.y.toFixed(1)})
                    </span>
                    {isVis && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#1A865C]" aria-hidden="true" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
