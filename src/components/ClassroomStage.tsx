import { RotateCcw, MessageSquareQuote, ArrowLeftRight, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { FACULTY_ANIME, getAnimeExpressionForEnv } from '../anime/oakridgeCast';
import { CLASSROOM_ASSETS, FACULTY } from '../data/characters';
import {
  ClassroomMetrics,
  ClassroomMoment,
  EnvironmentMode,
  SelectionTarget,
  Student,
} from '../types/classroom';
import {
  ARCHETYPE_META,
  computeBenchChemistry,
  ENVIRONMENT_META,
  getBenchStudents,
} from '../utils/classroomLogic';
import { AnimePortrait } from './AnimePortrait';
import { RoleIcon } from './RoleIcon';
import { StudentAvatar } from './StudentAvatar';

interface ClassroomStageProps {
  students: Student[];
  environment: EnvironmentMode;
  metrics: ClassroomMetrics;
  selection: SelectionTarget;
  swapSourceId: string | null;
  activeMoment: ClassroomMoment | null;
  isDirtySeating: boolean;
  onChangeEnvironment: (env: EnvironmentMode) => void;
  onSelectStudent: (id: string) => void;
  onSelectFaculty: (id: 'joj' | 'thiory') => void;
  onResetSeating: () => void;
  onCancelSwap: () => void;
}

const ENV_ORDER: EnvironmentMode[] = ['thiory', 'joj', 'free'];

const LEVEL_STYLES = {
  calm: { text: 'text-[#1F6E54]', bg: 'bg-[#E7F3EE]', label: 'Calm' },
  lively: { text: 'text-[#A9600E]', bg: 'bg-[#FBF1E3]', label: 'Lively' },
  tense: { text: 'text-[#8C520D]', bg: 'bg-[#F7EAD5]', label: 'Watch' },
  quarrel: { text: 'text-[#A1322E]', bg: 'bg-[#F9EAE9]', label: 'Quarrel' },
};

export function ClassroomStage({
  students,
  environment,
  metrics,
  selection,
  swapSourceId,
  activeMoment,
  isDirtySeating,
  onChangeEnvironment,
  onSelectStudent,
  onSelectFaculty,
  onResetSeating,
  onCancelSwap,
}: ClassroomStageProps) {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const envMeta = ENVIRONMENT_META[environment];
  const swapSource = swapSourceId ? students.find((s) => s.id === swapSourceId) : null;

  return (
    <section aria-label="Interactive classroom stage" className="min-w-0 space-y-5">
      {/* Intro & Environment Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#525B56]">
            Room 204 · 24 Students · 12 Benches · 2 Seats per Bench
          </p>
          <h1 className="font-display mt-0.5 text-[clamp(1.75rem,3vw,2.35rem)] font-semibold leading-tight text-[#1C2320] text-balance">
            {envMeta.label}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Classroom environment"
            className="inline-flex items-center rounded-lg border border-[#DDD7CB] bg-[#EFECE4] p-1"
          >
            {ENV_ORDER.map((mode) => {
              const active = environment === mode;
              return (
                <button
                  key={mode}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => onChangeEnvironment(mode)}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E352D] ${
                    active
                      ? 'bg-white text-[#1C2320] shadow-xs'
                      : 'text-[#525B56] hover:text-[#1C2320]'
                  }`}
                >
                  {ENVIRONMENT_META[mode].shortLabel}
                </button>
              );
            })}
          </div>

          {isDirtySeating && (
            <button
              type="button"
              onClick={onResetSeating}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-[#DDD7CB] bg-white px-3 py-2 text-xs font-medium text-[#1C2320] transition-colors hover:bg-[#EFECE4]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Seating</span>
            </button>
          )}
        </div>
      </div>

      {/* Swap Mode Notice */}
      {swapSource && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E352D] bg-[#E7F3EE] px-4 py-2.5 text-xs text-[#1C2320]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <ArrowLeftRight className="h-4 w-4 text-[#1F6E54]" aria-hidden="true" />
            Swap mode active: click any other student to trade seats with{' '}
            <strong>
              {swapSource.name} (Bench {swapSource.benchNumber}
              {swapSource.seat})
            </strong>
            .
          </span>
          <button
            type="button"
            onClick={onCancelSwap}
            className="cursor-pointer font-semibold text-[#1E352D] underline hover:opacity-80"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Illustrated Front of Classroom Stage (Chalkboard + Faculty) */}
      <div className="relative overflow-hidden rounded-xl border border-[#CFC7B7] bg-[#2D3831]">
        {!backdropFailed && (
          <img
            src={CLASSROOM_ASSETS.classroomBackdrop}
            alt="Classic sunlit high school physics classroom interior"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        <div className={`absolute inset-0 transition-colors duration-300 ${envMeta.overlayClass}`} />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161F1B]/80 via-[#161F1B]/35 to-[#161F1B]/25" />

        <div className="relative z-10 grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-[1fr_auto] md:items-center">
          {/* Chalkboard */}
          <div
            className={`rounded-lg border-[6px] border-[#6B4D33] ${envMeta.boardTint} px-4 py-3.5 text-[#F1EFE7] shadow-inner transition-colors duration-300`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2">
              <p className="font-display text-sm font-medium tracking-wide text-[#F4F1E8] sm:text-base">
                {envMeta.boardHeading}
              </p>
              <span className="font-mono text-[11px] text-[#DCE6DF]">
                {envMeta.ambientTone}
              </span>
            </div>
            <div className="mt-2.5 space-y-1 font-mono text-xs text-[#E8EEEA] sm:text-[13px]">
              {envMeta.boardLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <p className="mt-2.5 text-xs text-[#C9D6CE]">{envMeta.atmosphereNote}</p>
          </div>

          {/* Faculty On Stage */}
          <div className="flex flex-col gap-2.5 sm:flex-row md:flex-col md:gap-3">
            {(['joj', 'thiory'] as const).map((fid) => {
              const member = FACULTY[fid];
              const isLeading = environment === fid;
              const isSelected = selection.kind === 'faculty' && selection.id === fid;
              return (
                <button
                  key={fid}
                  type="button"
                  onClick={() => onSelectFaculty(fid)}
                  className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left transition-all md:w-[225px] ${
                    isSelected
                      ? 'border-[#F5EFE2] bg-white text-[#1C2320] shadow-sm'
                      : isLeading
                        ? 'border-[#F3E5C2] bg-[#FCF8EE]/95 text-[#1C2320]'
                        : 'border-white/25 bg-[#1B2621]/75 text-[#F4F1E8] hover:bg-[#1B2621]/90'
                  }`}
                >
                  <div className="shrink-0 overflow-hidden rounded-full border border-[#C9C2B3]">
                    <AnimePortrait
                      spec={FACULTY_ANIME[fid]}
                      size={44}
                      mode="bust"
                      bg={fid === 'joj' ? '#E9F0EC' : '#F3E7E2'}
                      options={getAnimeExpressionForEnv('faculty', fid, environment, 0)}
                      label={member.name}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold sm:text-sm">{member.name}</p>
                    <p
                      className={`truncate text-[11px] ${
                        isSelected || isLeading ? 'text-[#525B56]' : 'text-[#CDD6D0]'
                      }`}
                    >
                      {isLeading ? `${member.title} · Leading` : member.title}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Classroom Moment Banner */}
      {activeMoment && (
        <div
          role="status"
          aria-live="polite"
          className="animate-bubble rounded-xl border border-[#DDD7CB] bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525B56]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E352D]">
              <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
              Bench {activeMoment.benchNumber} · {activeMoment.tag}
            </span>
            <span className="font-mono tabular-nums">Moment #{activeMoment.id}</span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <p className="text-[#1C2320]">
              <strong>{activeMoment.speakerName}:</strong> “{activeMoment.line}”
            </p>
            {activeMoment.replyName && activeMoment.replyLine && (
              <p className="text-[#3E4742]">
                <strong>{activeMoment.replyName}:</strong> “{activeMoment.replyLine}”
              </p>
            )}
          </div>
          <p className="mt-2 border-t border-[#ECE7DD] pt-2 text-xs text-[#525B56]">
            {activeMoment.teacherReaction}
          </p>
        </div>
      )}

      {/* Room Mood Summary Row (4 clean tabular metrics) */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#DDD7CB] bg-white p-4 sm:grid-cols-4">
        {[
          { label: 'Room Tension', value: metrics.tension, color: '#A1322E' },
          { label: 'Class Harmony', value: metrics.harmony, color: '#1F6E54' },
          { label: 'Study Focus', value: metrics.focus, color: '#3A5B7A' },
          { label: 'Noise Level', value: metrics.noise, color: '#A9600E' },
        ].map((item) => (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-1 text-xs">
              <span className="text-[#525B56]">{item.label}</span>
              <span className="font-mono font-semibold text-[#1C2320] tabular-nums">
                {item.value}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${item.value}%`, backgroundColor: item.color }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Archetype Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#525B56]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {(['good', 'funny', 'quiet', 'brilliant'] as const).map((type) => (
            <span
              key={type}
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: ARCHETYPE_META[type].color }}
            >
              <RoleIcon archetype={type} className="h-3.5 w-3.5" />
              <span>
                {ARCHETYPE_META[type].shortLabel} ({ARCHETYPE_META[type].expectedCount})
              </span>
            </span>
          ))}
        </div>
        <span className="text-xs text-[#525B56]">
          Click any student to inspect or swap seats
        </span>
      </div>

      {/* 12 Benches Grid (3 columns × 4 rows on desktop) */}
      <div
        data-testid="benches-grid"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
      >
        {Array.from({ length: 12 }, (_, idx) => idx + 1).map((benchNum) => {
          const pair = getBenchStudents(students, benchNum);
          if (pair.length < 2) return null;
          const chem = computeBenchChemistry(pair[0], pair[1], environment);
          const levelStyle = LEVEL_STYLES[chem.level];
          const isMomentBench = activeMoment?.benchNumber === benchNum;

          return (
            <article
              key={benchNum}
              data-testid={`bench-${benchNum}`}
              className={`rounded-xl border transition-all ${
                isMomentBench
                  ? 'border-[#1E352D] bg-white shadow-sm ring-1 ring-[#1E352D]/20'
                  : 'border-[#D8D0C0] bg-[#FAF8F4]'
              }`}
            >
              {/* Bench Top Header (Walnut wood strip feel) */}
              <div className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-[#E5DEC9] bg-[#EFE9DC] px-3 py-2">
                <span className="font-mono text-[11px] font-semibold text-[#4A3727] tabular-nums">
                  Bench {String(benchNum).padStart(2, '0')}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${levelStyle.text}`}
                >
                  {chem.level === 'quarrel' && (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )}
                  {chem.level === 'calm' && (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  {chem.level === 'lively' && (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{chem.title}</span>
                </span>
              </div>

              {/* Two Student Seats */}
              <div className="grid grid-cols-2 divide-x divide-[#EAE3D5]">
                {pair.map((student) => {
                  const meta = ARCHETYPE_META[student.archetype];
                  const isSelected =
                    selection.kind === 'student' && selection.id === student.id;
                  const isSwapSource = swapSourceId === student.id;
                  const isSpeaking =
                    activeMoment?.speakerId === student.id && isMomentBench;

                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => onSelectStudent(student.id)}
                      aria-label={`Select ${student.name}, Bench ${benchNum}${student.seat}, ${meta.shortLabel}`}
                      aria-pressed={isSelected}
                      className={`group flex cursor-pointer flex-col items-center px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E352D] ${
                        isSwapSource
                          ? 'bg-[#E7F3EE]'
                          : isSelected
                            ? 'bg-white'
                            : swapSourceId
                              ? 'hover:bg-[#E7F3EE]/60'
                              : 'hover:bg-white/80'
                      }`}
                    >
                      <div className="relative">
                        <StudentAvatar
                          student={student}
                          environment={environment}
                          size="md"
                          className={`transition-transform duration-150 group-hover:scale-105 ${
                            isSelected || isSwapSource
                              ? 'ring-2 ring-[#1E352D] ring-offset-1'
                              : ''
                          }`}
                        />
                        {isSpeaking && (
                          <span
                            title="Speaking right now"
                            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#1E352D] text-[10px] text-white"
                          >
                            <MessageSquareQuote className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </div>

                      <span className="mt-2 max-w-full truncate text-xs font-semibold text-[#1C2320]">
                        {student.name.split(' ')[0]}
                      </span>
                      <span
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium"
                        style={{ color: meta.color }}
                      >
                        <RoleIcon archetype={student.archetype} className="h-3 w-3" />
                        <span>{meta.shortLabel}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Subtle walnut front desk edge */}
              <div className="flex items-center justify-between gap-2 rounded-b-[11px] border-t border-[#E6DFD0] bg-[#F3EFE6] px-3 py-1.5 font-mono text-[10px] text-[#5D4C3B] tabular-nums">
                <span>Noise {chem.noiseScore}</span>
                <span>Quarrel {chem.quarrelScore}</span>
                <span>
                  {environment === 'thiory'
                    ? `Risk ${chem.punishmentRisk}`
                    : `Harm. ${chem.harmonyScore}`}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
