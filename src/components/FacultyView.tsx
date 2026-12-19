import { ArrowRight } from 'lucide-react';
import { FACULTY_ANIME, getAnimeExpressionForEnv } from '../anime/oakridgeCast';
import { FACULTY } from '../data/characters';
import { Archetype, EnvironmentMode } from '../types/classroom';
import { ARCHETYPE_META, ARCHETYPE_ORDER } from '../utils/classroomLogic';
import { AnimePortrait } from './AnimePortrait';
import { RoleIcon } from './RoleIcon';

interface FacultyViewProps {
  onApplyEnvironment: (env: EnvironmentMode) => void;
}

export function FacultyView({ onApplyEnvironment }: FacultyViewProps) {
  const members = [FACULTY.joj, FACULTY.thiory];

  return (
    <section aria-label="Faculty profiles" className="space-y-8">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#525B56]">Oakridge Hall Leadership & Staff</p>
        <h1 className="font-display mt-1 text-[clamp(1.9rem,3.4vw,2.6rem)] font-semibold leading-tight text-[#1C2320] text-balance">
          Two opposing voices shaping one classroom
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#525B56]">
          The same 24 students transform completely depending on whether calm, dignified{' '}
          <strong className="text-[#1C2320]">Mr. Joj Sir</strong> or angry, strict{' '}
          <strong className="text-[#1C2320]">Mr. Thiory</strong> stands at the front of Room 204.
        </p>
      </div>

      {/* Side-by-side Faculty Portraits */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {members.map((member) => (
          <article
            key={member.id}
            className="flex flex-col overflow-hidden rounded-xl border border-[#DDD7CB] bg-white sm:flex-row"
          >
            <div className="flex w-full shrink-0 items-center justify-center bg-[#EFE8D8] sm:w-[235px]">
              <AnimePortrait
                spec={FACULTY_ANIME[member.id]}
                width={235}
                height={310}
                mode="full"
                bg={member.id === 'joj' ? '#E9F0EC' : '#F3E7E2'}
                options={getAnimeExpressionForEnv('faculty', member.id, member.id, 0)}
                animate
                label={`${member.name} — ${member.title}`}
              />
            </div>

            <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
              <div>
                <p className="text-xs font-medium text-[#525B56]">
                  {member.title} · {member.subject}
                </p>
                <h2 className="font-display mt-1 text-2xl font-semibold text-[#1C2320]">
                  {member.name}
                </h2>
                <p
                  className={`mt-1 text-xs font-semibold ${
                    member.id === 'joj' ? 'text-[#1F6E54]' : 'text-[#A1322E]'
                  }`}
                >
                  {member.temperament}
                </p>

                <p className="mt-3 text-sm leading-relaxed text-[#3E4742]">{member.summary}</p>

                <blockquote className="mt-4 rounded-lg bg-[#F6F4EE] p-3 text-xs italic leading-relaxed text-[#2B332F]">
                  “{member.signatureQuote}”
                </blockquote>

                <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[#1F6E54]">Strengths</p>
                    <ul className="mt-1 space-y-1 text-[#525B56]">
                      {member.strengths.map((s) => (
                        <li key={s}>— {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-[#A1322E]">Flaws</p>
                    <ul className="mt-1 space-y-1 text-[#525B56]">
                      {member.flaws.map((f) => (
                        <li key={f}>— {f}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-[#EAE5DA] pt-4">
                <button
                  type="button"
                  onClick={() => onApplyEnvironment(member.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#1E352D] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#29493E]"
                >
                  <span>
                    Open Classroom with {member.id === 'joj' ? 'Mr. Joj Sir' : 'Mr. Thiory'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Behavior Comparison Table */}
      <div className="overflow-hidden rounded-xl border border-[#DDD7CB] bg-white">
        <div className="border-b border-[#EAE5DA] px-5 py-4">
          <h3 className="font-display text-xl font-semibold text-[#1C2320]">
            How each student group reacts to both leaders
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#EAE5DA] bg-[#F6F4EE] text-xs font-semibold text-[#525B56]">
                <th className="px-5 py-3">Student Group</th>
                <th className="px-5 py-3">Under Mr. Joj Sir (Quiet & Wise)</th>
                <th className="px-5 py-3">Under Mr. Thiory (Angry & Strict)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {ARCHETYPE_ORDER.map((type: Archetype) => {
                const meta = ARCHETYPE_META[type];
                return (
                  <tr key={type}>
                    <td className="px-5 py-3.5 align-top">
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-semibold"
                        style={{ color: meta.color }}
                      >
                        <RoleIcon archetype={type} className="h-3.5 w-3.5" />
                        <span>{meta.label}</span>
                      </span>
                      <p className="mt-0.5 font-mono text-[11px] text-[#525B56] tabular-nums">
                        {meta.expectedCount} students
                      </p>
                    </td>
                    <td className="px-5 py-3.5 align-top text-xs leading-relaxed text-[#3E4742]">
                      {FACULTY.joj.studentResponse[type]}
                    </td>
                    <td className="px-5 py-3.5 align-top text-xs leading-relaxed text-[#3E4742]">
                      {FACULTY.thiory.studentResponse[type]}
                    </td>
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
