import { ArrowLeftRight, Check, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FACULTY_ANIME, getAnimeExpressionForEnv } from '../anime/oakridgeCast';
import { FACULTY } from '../data/characters';
import { EnvironmentMode, SelectionTarget, Student } from '../types/classroom';
import {
  ARCHETYPE_META,
  computeBenchChemistry,
  ENVIRONMENT_META,
  getBenchStudents,
} from '../utils/classroomLogic';
import { AnimePortrait } from './AnimePortrait';
import { RoleIcon } from './RoleIcon';
import { StudentAvatar } from './StudentAvatar';

interface CharacterDossierProps {
  selection: SelectionTarget;
  students: Student[];
  environment: EnvironmentMode;
  swapSourceId: string | null;
  notes: Record<string, string>;
  onSelectStudent: (id: string) => void;
  onStartSwap: (id: string) => void;
  onCancelSwap: () => void;
  onSaveNote: (studentId: string, note: string) => void;
}

export function CharacterDossier({
  selection,
  students,
  environment,
  swapSourceId,
  notes,
  onSelectStudent,
  onStartSwap,
  onCancelSwap,
  onSaveNote,
}: CharacterDossierProps) {
  const [noteDraft, setNoteDraft] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  const selectedStudent =
    selection.kind === 'student'
      ? students.find((s) => s.id === selection.id) ?? null
      : null;

  useEffect(() => {
    if (selectedStudent) {
      setNoteDraft(notes[selectedStudent.id] ?? '');
      setSavedToast(false);
    }
  }, [selectedStudent, notes]);

  if (selection.kind === 'faculty') {
    const member = FACULTY[selection.id];

    return (
      <aside
        aria-label={`${member.name} dossier`}
        className="flex flex-col rounded-xl border border-[#DDD7CB] bg-white p-5"
      >
        <div className="mb-4 flex items-center justify-center overflow-hidden rounded-lg border border-[#E5E0D5] bg-[#EFE8D8]">
          <AnimePortrait
            spec={FACULTY_ANIME[selection.id]}
            width={280}
            height={265}
            mode="bust"
            bg={selection.id === 'joj' ? '#E9F0EC' : '#F3E7E2'}
            options={getAnimeExpressionForEnv('faculty', selection.id, environment, 0)}
            animate
            label={`${member.name} — ${member.title}`}
          />
        </div>

        <p className="text-xs font-medium text-[#525B56]">
          {member.title} · {member.subject}
        </p>
        <h2 className="font-display mt-1 text-2xl font-semibold text-[#1C2320]">
          {member.name}
        </h2>
        <p className="mt-1 text-sm font-medium text-[#1E352D]">{member.temperament}</p>

        <p className="mt-3 text-sm leading-relaxed text-[#3E4742]">{member.summary}</p>

        <blockquote className="mt-4 rounded-lg bg-[#F6F4EE] p-3.5 text-sm italic text-[#2B332F]">
          “{member.signatureQuote}”
        </blockquote>

        <div className="mt-4 space-y-3 border-t border-[#EAE5DA] pt-4 text-xs">
          <div>
            <p className="font-semibold text-[#1C2320]">Effect on Room 204</p>
            <p className="mt-1 leading-relaxed text-[#525B56]">{member.classroomEffect}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <p className="font-semibold text-[#1F6E54]">Strengths</p>
              <ul className="mt-1 space-y-1 text-[#525B56]">
                {member.strengths.map((item) => (
                  <li key={item}>— {item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-[#A1322E]">Flaws</p>
              <ul className="mt-1 space-y-1 text-[#525B56]">
                {member.flaws.map((item) => (
                  <li key={item}>— {item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  if (!selectedStudent) return null;

  const meta = ARCHETYPE_META[selectedStudent.archetype];
  const benchPair = getBenchStudents(students, selectedStudent.benchNumber);
  const mate = benchPair.find((s) => s.id !== selectedStudent.id) ?? null;
  const chemistry = mate
    ? computeBenchChemistry(selectedStudent, mate, environment)
    : null;
  const isSwapSource = swapSourceId === selectedStudent.id;

  const handleSave = () => {
    onSaveNote(selectedStudent.id, noteDraft.trim());
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <aside
      aria-label={`${selectedStudent.name} dossier`}
      className="flex flex-col rounded-xl border border-[#DDD7CB] bg-white p-4"
    >
      {/* Header */}
      <div className="flex items-start gap-3.5">
        <StudentAvatar student={selectedStudent} environment={environment} size={76} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-[#525B56] tabular-nums">
            Roll #{String(selectedStudent.rollNumber).padStart(2, '0')} · Bench {selectedStudent.benchNumber}
            {selectedStudent.seat}
          </p>
          <h2 className="font-display mt-0.5 text-xl font-semibold leading-tight text-[#1C2320]">
            {selectedStudent.name}
          </h2>
          <p
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold"
            style={{ color: meta.color }}
          >
            <RoleIcon archetype={selectedStudent.archetype} className="h-3.5 w-3.5" />
            <span>{meta.label}</span>
          </p>
        </div>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-[#3E4742]">{selectedStudent.tagline}</p>

      {/* Seat swap action */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {isSwapSource ? (
          <button
            type="button"
            onClick={onCancelSwap}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#A1322E] bg-[#F9EAE9] px-3 py-1.5 text-xs font-semibold text-[#A1322E] transition-colors hover:bg-[#F3D8D6]"
          >
            <span>Cancel Seat Swap</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onStartSwap(selectedStudent.id)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#1E352D] bg-[#F6F4EE] px-3 py-1.5 text-xs font-semibold text-[#1E352D] transition-colors hover:bg-[#EAE6DC]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Swap Seat</span>
          </button>
        )}
        <span className="text-xs text-[#525B56] tabular-nums">
          Thiory punishments: <strong className="text-[#1C2320]">{selectedStudent.punishmentCount}</strong>
        </span>
      </div>

      {/* Live reaction under active room mode */}
      <div className="mt-3 rounded-lg bg-[#F6F4EE] p-3">
        <p className="text-xs font-semibold text-[#1C2320]">
          Right now · {ENVIRONMENT_META[environment].shortLabel}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#3E4742]">
          {selectedStudent.behaviors[environment]}
        </p>
        <p className="mt-1.5 text-xs italic text-[#525B56]">
          “{selectedStudent.dialogues[environment]}”
        </p>
      </div>

      {/* Benchmate & Chemistry */}
      {mate && chemistry && (
        <div className="mt-3 border-t border-[#EAE5DA] pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1C2320]">
              Bench {selectedStudent.benchNumber} Chemistry
            </p>
            <span className="text-xs font-medium text-[#525B56]">{chemistry.title}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#525B56]">{chemistry.description}</p>
          <button
            type="button"
            onClick={() => onSelectStudent(mate.id)}
            className="mt-2 flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-[#E5E0D5] bg-[#FAF9F6] p-2 text-left transition-colors hover:border-[#C7BFA9]"
          >
            <StudentAvatar student={mate} environment={environment} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#1C2320]">
                Benchmate: {mate.name}
              </p>
              <p className="text-[11px] text-[#525B56]">
                {ARCHETYPE_META[mate.archetype].shortLabel} · Seat {mate.benchNumber}
                {mate.seat}
              </p>
            </div>
          </button>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center font-mono text-[11px] tabular-nums">
            <div className="rounded bg-[#F6F4EE] py-1">
              <p className="text-[#525B56]">Noise</p>
              <p className="font-semibold text-[#1C2320]">{chemistry.noiseScore}</p>
            </div>
            <div className="rounded bg-[#F6F4EE] py-1">
              <p className="text-[#525B56]">Quarrel</p>
              <p className="font-semibold text-[#1C2320]">{chemistry.quarrelScore}</p>
            </div>
            <div className="rounded bg-[#F6F4EE] py-1">
              <p className="text-[#525B56]">Harmony</p>
              <p className="font-semibold text-[#1C2320]">{chemistry.harmonyScore}</p>
            </div>
          </div>
        </div>
      )}

      {/* Behavior across all 3 environments */}
      <div className="mt-3 space-y-1 border-t border-[#EAE5DA] pt-3 text-xs">
        <p className="font-semibold text-[#1C2320]">Character Traits</p>
        <p className="text-[#525B56]">{selectedStudent.traits.join(' · ')}</p>
        <p className="pt-0.5 text-[#3E4742]">
          <strong className="text-[#1F6E54]">Strength:</strong> {selectedStudent.strength}
        </p>
        <p className="text-[#3E4742]">
          <strong className="text-[#A1322E]">Flaw:</strong> {selectedStudent.flaw}
        </p>
      </div>

      {/* Persistent Teacher Note */}
      <div className="mt-3 border-t border-[#EAE5DA] pt-3">
        <label
          htmlFor="student-note"
          className="block text-xs font-semibold text-[#1C2320]"
        >
          Class Note (saved locally)
        </label>
        <textarea
          id="student-note"
          rows={2}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder={`Write an observation about ${selectedStudent.name}...`}
          className="mt-1 w-full resize-none rounded-md border border-[#D8D1C4] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C2320] placeholder:text-[#7B837E] focus:border-[#1E352D] focus:outline-none focus:ring-1 focus:ring-[#1E352D]"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#1E352D] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#29493E]"
          >
            {savedToast ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Note</span>
              </>
            )}
          </button>
          <span className="truncate text-[11px] italic text-[#525B56]">
            “{selectedStudent.signatureQuote}”
          </span>
        </div>
      </div>
    </aside>
  );
}
