import { Search, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Archetype, EnvironmentMode, Student } from '../types/classroom';
import {
  ARCHETYPE_META,
  ARCHETYPE_ORDER,
  ENVIRONMENT_META,
  filterStudents,
  getArchetypeCounts,
} from '../utils/classroomLogic';
import { RoleIcon } from './RoleIcon';
import { StudentAvatar } from './StudentAvatar';

interface StudentsViewProps {
  students: Student[];
  environment: EnvironmentMode;
  onInspectStudent: (id: string) => void;
}

export function StudentsView({
  students,
  environment,
  onInspectStudent,
}: StudentsViewProps) {
  const [filter, setFilter] = useState<Archetype | 'all'>('all');
  const [query, setQuery] = useState('');

  const counts = getArchetypeCounts(students);
  const filtered = filterStudents(students, filter, query);
  const calmShowcase = students.filter((s) => ['stu-01', 'stu-02', 'stu-06', 'stu-07'].includes(s.id));
  const sparkShowcase = students.filter((s) => ['stu-03', 'stu-04', 'stu-09', 'stu-12'].includes(s.id));

  return (
    <section aria-label="All 24 students directory" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#525B56]">
            Complete Room 204 Roster · Showing behaviors under {ENVIRONMENT_META[environment].shortLabel}
          </p>
          <h1 className="font-display mt-1 text-[clamp(1.9rem,3.4vw,2.6rem)] font-semibold leading-tight text-[#1C2320]">
            All 24 students
          </h1>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B736E]"
            aria-hidden="true"
          />
          <label htmlFor="roster-search" className="sr-only">
            Search students
          </label>
          <input
            id="roster-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, trait, or bench..."
            className="w-full rounded-lg border border-[#D8D1C4] bg-white py-2 pl-9 pr-3 text-sm text-[#1C2320] placeholder:text-[#7B837E] focus:border-[#1E352D] focus:outline-none focus:ring-1 focus:ring-[#1E352D]"
          />
        </div>
      </div>

      {/* Cel-Shaded Anime Group Vignette Pair */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#DDD7CB] bg-white p-4 sm:flex-row sm:items-center">
          <div className="flex shrink-0 -space-x-3">
            {calmShowcase.map((stu) => (
              <StudentAvatar
                key={stu.id}
                student={stu}
                environment={environment}
                size={58}
                className="ring-2 ring-white"
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#1F6E54]">
              Good ({counts.good}) & Quiet ({counts.quiet})
            </p>
            <h2 className="font-display mt-0.5 text-lg font-semibold text-[#1C2320]">
              Calm anchors of the hall
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#525B56]">
              Four respectful, dependable students and four silently observant classmates who rarely speak a word.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#DDD7CB] bg-white p-4 sm:flex-row sm:items-center">
          <div className="flex shrink-0 -space-x-3">
            {sparkShowcase.map((stu) => (
              <StudentAvatar
                key={stu.id}
                student={stu}
                environment={environment}
                size={58}
                className="ring-2 ring-white"
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#A1322E]">
              Funny ({counts.funny}) & Brilliant ({counts.brilliant})
            </p>
            <h2 className="font-display mt-0.5 text-lg font-semibold text-[#1C2320]">
              Sparks, laughter & rivalries
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#525B56]">
              Eight nonstop jokers brightening every bench and eight sharp minds who turn disagreements into quarrels.
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter students by behavior"
        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#DDD7CB] bg-[#EFECE4] p-1"
      >
        <button
          role="tab"
          type="button"
          aria-selected={filter === 'all'}
          onClick={() => setFilter('all')}
          className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors tabular-nums ${
            filter === 'all'
              ? 'bg-white text-[#1C2320] shadow-xs'
              : 'text-[#525B56] hover:text-[#1C2320]'
          }`}
        >
          All ({students.length})
        </button>
        {ARCHETYPE_ORDER.map((type) => (
          <button
            key={type}
            role="tab"
            type="button"
            aria-selected={filter === type}
            onClick={() => setFilter(type)}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors tabular-nums ${
              filter === type
                ? 'bg-white text-[#1C2320] shadow-xs'
                : 'text-[#525B56] hover:text-[#1C2320]'
            }`}
          >
            <RoleIcon archetype={type} className="h-3.5 w-3.5" />
            <span>
              {ARCHETYPE_META[type].shortLabel} ({counts[type]})
            </span>
          </button>
        ))}
      </div>

      {/* Roster Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#DDD7CB] bg-white p-10 text-center">
          <p className="text-sm font-medium text-[#1C2320]">No students match “{query}”.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
            className="mt-3 cursor-pointer text-xs font-semibold text-[#1E352D] underline"
          >
            Clear search & filters
          </button>
        </div>
      ) : (
        <div
          data-testid="roster-grid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {filtered.map((student) => {
            const meta = ARCHETYPE_META[student.archetype];
            return (
              <article
                key={student.id}
                className="flex flex-col justify-between rounded-xl border border-[#DDD7CB] bg-white p-4 transition-colors hover:border-[#B9B09E]"
              >
                <div>
                  <div className="flex items-start gap-3">
                    <StudentAvatar student={student} environment={environment} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] text-[#525B56] tabular-nums">
                        #{String(student.rollNumber).padStart(2, '0')} · Bench {student.benchNumber}
                        {student.seat}
                      </p>
                      <h3 className="truncate text-sm font-semibold text-[#1C2320]">
                        {student.name}
                      </h3>
                      <p
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold"
                        style={{ color: meta.color }}
                      >
                        <RoleIcon archetype={student.archetype} className="h-3 w-3" />
                        <span>{meta.shortLabel}</span>
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#3E4742]">
                    {student.behaviors[environment]}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#EFECE4] pt-3">
                  <span className="font-mono text-[11px] text-[#525B56] tabular-nums">
                    Punishments: {student.punishmentCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectStudent(student.id)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#1E352D] hover:underline"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    <span>View Seat</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
