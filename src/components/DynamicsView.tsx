import { EnvironmentMode, Student } from '../types/classroom';
import {
  ARCHETYPE_META,
  ARCHETYPE_ORDER,
  computeBenchChemistry,
  computeClassroomMetrics,
  ENVIRONMENT_META,
  getArchetypeCounts,
  getBenchStudents,
  getInteractionMatrix,
} from '../utils/classroomLogic';
import { RoleIcon } from './RoleIcon';
import { StudentAvatar } from './StudentAvatar';

interface DynamicsViewProps {
  students: Student[];
  environment: EnvironmentMode;
  onChangeEnvironment: (env: EnvironmentMode) => void;
  onInspectStudent: (id: string) => void;
}

export function DynamicsView({
  students,
  environment,
  onChangeEnvironment,
  onInspectStudent,
}: DynamicsViewProps) {
  const counts = getArchetypeCounts(students);
  const metrics = computeClassroomMetrics(students, environment);
  const matrix = getInteractionMatrix(environment);
  const topPunished = [...students]
    .sort((a, b) => b.punishmentCount - a.punishmentCount)
    .slice(0, 6);

  return (
    <section aria-label="Classroom behavior dynamics" className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#525B56]">
            Live analysis based on current bench seating
          </p>
          <h1 className="font-display mt-1 text-[clamp(1.9rem,3.4vw,2.6rem)] font-semibold leading-tight text-[#1C2320]">
            Bench chemistry & dynamics
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="Compare environment"
          className="inline-flex items-center rounded-lg border border-[#DDD7CB] bg-[#EFECE4] p-1"
        >
          {(['thiory', 'joj', 'free'] as EnvironmentMode[]).map((mode) => (
            <button
              key={mode}
              role="tab"
              type="button"
              aria-selected={environment === mode}
              onClick={() => onChangeEnvironment(mode)}
              className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                environment === mode
                  ? 'bg-white text-[#1C2320] shadow-xs'
                  : 'text-[#525B56] hover:text-[#1C2320]'
              }`}
            >
              {ENVIRONMENT_META[mode].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Distribution + Punishment Watch */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Exact 4/8/4/8 Breakdown */}
        <div className="rounded-xl border border-[#DDD7CB] bg-white p-5">
          <h2 className="font-display text-xl font-semibold text-[#1C2320]">
            Class composition (24 students)
          </h2>
          <p className="mt-1 text-xs text-[#525B56]">{metrics.moodSummary}</p>

          <div className="mt-5 space-y-4">
            {ARCHETYPE_ORDER.map((type) => {
              const meta = ARCHETYPE_META[type];
              const pct = Math.round((counts[type] / students.length) * 100);
              return (
                <div key={type} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className="inline-flex items-center gap-1.5 font-semibold"
                      style={{ color: meta.color }}
                    >
                      <RoleIcon archetype={type} className="h-3.5 w-3.5" />
                      <span>{meta.label}</span>
                    </span>
                    <span className="font-mono text-[#1C2320] tabular-nums">
                      {counts[type]} students ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: meta.color }}
                    />
                  </div>
                  <p className="text-[11px] text-[#525B56]">{meta.summary}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Most Punished by Mr. Thiory */}
        <div className="rounded-xl border border-[#DDD7CB] bg-white p-5">
          <h2 className="font-display text-xl font-semibold text-[#1C2320]">
            Frequent punishment list (Mr. Thiory)
          </h2>
          <p className="mt-1 text-xs text-[#525B56]">
            Jokes and sharp back-talk draw Mr. Thiory’s ruler far more often than quiet study.
          </p>
          <ul className="mt-4 divide-y divide-[#EFECE4]">
            {topPunished.map((student) => {
              const meta = ARCHETYPE_META[student.archetype];
              return (
                <li key={student.id} className="flex items-center justify-between gap-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onInspectStudent(student.id)}
                    className="flex min-w-0 cursor-pointer items-center gap-3 text-left hover:opacity-80"
                  >
                    <StudentAvatar student={student} environment={environment} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#1C2320]">
                        {student.name}
                      </p>
                      <p className="text-xs text-[#525B56]">
                        Bench {student.benchNumber}
                        {student.seat} ·{' '}
                        <span style={{ color: meta.color }}>{meta.shortLabel}</span>
                      </p>
                    </div>
                  </button>
                  <span className="font-mono text-xs font-semibold text-[#A1322E] tabular-nums">
                    {student.punishmentCount}×
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* 4x4 Interaction Matrix */}
      <div className="overflow-hidden rounded-xl border border-[#DDD7CB] bg-white">
        <div className="border-b border-[#EAE5DA] px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-[#1C2320]">
            Pair chemistry matrix · {ENVIRONMENT_META[environment].shortLabel}
          </h2>
          <p className="mt-1 text-xs text-[#525B56]">
            How any two students behave when seated together on the same bench.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAE5DA] bg-[#F6F4EE]">
                <th className="px-4 py-3 font-semibold text-[#525B56]">Seat A \ Seat B</th>
                {ARCHETYPE_ORDER.map((col) => (
                  <th
                    key={col}
                    className="px-4 py-3 font-semibold"
                    style={{ color: ARCHETYPE_META[col].color }}
                  >
                    {ARCHETYPE_META[col].shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {matrix.map((row) => (
                <tr key={row.row}>
                  <td
                    className="bg-[#FAF9F6] px-4 py-3 font-semibold"
                    style={{ color: ARCHETYPE_META[row.row].color }}
                  >
                    {ARCHETYPE_META[row.row].shortLabel}
                  </td>
                  {row.cells.map((cell) => {
                    const tone =
                      cell.level === 'quarrel'
                        ? 'bg-[#F9EAE9]/70 text-[#7F2622]'
                        : cell.level === 'tense'
                          ? 'bg-[#FBF1E3]/80 text-[#7A460A]'
                          : cell.level === 'lively'
                            ? 'bg-[#F6F1E6] text-[#4C4332]'
                            : 'bg-[#EAF3EE]/60 text-[#1B5743]';
                    return (
                      <td key={cell.col} className={`border-l border-[#EFECE4] px-4 py-3 ${tone}`}>
                        <p className="font-semibold">{cell.title}</p>
                        <p className="mt-0.5 text-[11px] opacity-85">{cell.shortNote}</p>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* All 12 Benches Table */}
      <div className="overflow-hidden rounded-xl border border-[#DDD7CB] bg-white">
        <div className="border-b border-[#EAE5DA] px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-[#1C2320]">
            All 12 benches right now
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAE5DA] bg-[#F6F4EE] text-[#525B56]">
                <th className="px-4 py-3 font-semibold">Bench</th>
                <th className="px-4 py-3 font-semibold">Seated Pair</th>
                <th className="px-4 py-3 font-semibold">Chemistry</th>
                <th className="px-4 py-3 font-semibold">Noise</th>
                <th className="px-4 py-3 font-semibold">Quarrel</th>
                <th className="px-4 py-3 font-semibold">Harmony</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((benchNum) => {
                const pair = getBenchStudents(students, benchNum);
                const chem = computeBenchChemistry(pair[0], pair[1], environment);
                return (
                  <tr key={benchNum} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#1C2320] tabular-nums">
                      Bench {String(benchNum).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-2.5 text-[#1C2320]">
                      {pair[0].name} ({ARCHETYPE_META[pair[0].archetype].shortLabel}) &{' '}
                      {pair[1].name} ({ARCHETYPE_META[pair[1].archetype].shortLabel})
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#3E4742]">{chem.title}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{chem.noiseScore}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{chem.quarrelScore}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{chem.harmonyScore}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
