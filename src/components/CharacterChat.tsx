import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Send, Trash2 } from 'lucide-react';
import {
  buildStudentAnimeSpec,
  FACULTY_ANIME,
  getAnimeExpressionForEnv,
} from '../anime/oakridgeCast';
import { FACULTY } from '../data/characters';
import { EnvironmentMode, SelectionTarget, Student } from '../types/classroom';
import { ARCHETYPE_META, ENVIRONMENT_META } from '../utils/classroomLogic';
import { AnimePortrait } from './AnimePortrait';

interface CharacterChatProps {
  students: Student[];
  environment: EnvironmentMode;
  initialTarget: SelectionTarget;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const MODELS = [
  { id: 'gemini-helium', label: 'Balanced', detail: 'gemini-helium' },
  { id: 'gemini-3.5-flash-lite', label: 'Quick', detail: 'gemini-3.5-flash-lite' },
] as const;

function targetKey(t: SelectionTarget): string {
  return `${t.kind}:${t.id}`;
}

function buildSystemInstruction(
  target: SelectionTarget,
  students: Student[],
  env: EnvironmentMode,
): string {
  const modeLabel = ENVIRONMENT_META[env].label;
  if (target.kind === 'faculty') {
    const f = FACULTY[target.id];
    if (f.id === 'joj') {
      return `You are Mr. Joj Sir, Headmaster of Oakridge Hall (Room 204). You are handsome, gentlemanly, deeply wise, fair, and always quiet and calm — you never raise your voice. Current room mode: ${modeLabel}. Flaws: ${f.flaws.join(', ')}. Keep answers concise (2-4 sentences), serene, warm, and wise. Signature line: "${f.signatureQuote}".`;
    }
    return `You are Mr. Thiory, Physics teacher of Room 204 at Oakridge Hall. You are always angry, impatient, strict, quick to threaten detention or standing outside, and have a poor temperament. Current room mode: ${modeLabel}. Keep answers concise (2-3 sentences), blustery, irritable, and focused on physics rules/punishments without being hateful or abusive. Signature line: "${f.signatureQuote}".`;
  }
  const s = students.find((st) => st.id === target.id) ?? students[0];
  const mate = students.find((st) => st.benchNumber === s.benchNumber && st.id !== s.id);
  const roleHint =
    s.archetype === 'quiet'
      ? 'You are extraordinarily quiet and barely speak. Often reply with "... " and a tiny quiet action in parentheses, at most one short gentle phrase.'
      : s.archetype === 'funny'
        ? 'You are hilarious and constantly make jokes or Mr. Thiory impressions behind notebooks, though you respect Mr. Joj Sir immediately.'
        : s.archetype === 'brilliant'
          ? 'You are academically brilliant but short-tempered and quarrelsome, eager to argue over physics proofs with peers (yet respectful to Mr. Joj Sir).'
          : 'You are a genuinely good, polite, helpful, and calm student who keeps neat notes and encourages classmates.';

  return `You are ${s.name} (Roll #${s.rollNumber}), seated at Bench ${s.benchNumber}${s.seat}${mate ? ` next to ${mate.name} (${mate.archetype})` : ''} in Oakridge Hall Room 204 Physics Classroom. ${roleHint} Current room mode: ${modeLabel}. In this mode you behave like: "${s.behaviors[env]}". Stay fully in character in 1-3 crisp sentences. Signature quote: "${s.signatureQuote}".`;
}

function starterPromptsFor(target: SelectionTarget, students: Student[]): string[] {
  if (target.kind === 'faculty') {
    return target.id === 'joj'
      ? [
          'Why do the loudest students go silent when you walk in?',
          'What do you think of Mr. Thiory’s teaching style?',
          'Who in Room 204 needs the most patience today?',
        ]
      : [
          'Why did you slam the ruler on the podium?',
          'Is Bench 5 getting detention again today?',
          'Who actually got the cosine factor right?',
        ];
  }
  const s = students.find((st) => st.id === target.id);
  if (!s) return ['How is class going today?'];
  switch (s.archetype) {
    case 'good':
      return [
        'Can I borrow your force-diagram notes?',
        'How do you stay calm when Bench 2 starts arguing?',
      ];
    case 'funny':
      return [
        'Do your best Mr. Thiory impression right now.',
        'What is the funniest thing that happened in Period 3?',
      ];
    case 'quiet':
      return [
        'What are you sketching in the margin?',
        'Do you prefer when Mr. Joj Sir visits Room 204?',
      ];
    case 'brilliant':
      return [
        'Why are you arguing with your benchmate again?',
        'Was Mr. Thiory’s chalkboard equation actually wrong?',
      ];
  }
}

export function CharacterChat({
  students,
  environment,
  initialTarget,
}: CharacterChatProps) {
  const [selected, setSelected] = useState<SelectionTarget>(initialTarget);
  const [model, setModel] = useState<string>(MODELS[0].id);
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelected(initialTarget);
    setError(null);
  }, [initialTarget]);

  const activeKey = targetKey(selected);
  const messages = threads[activeKey] ?? [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, loading]);

  const selectedStudent =
    selected.kind === 'student'
      ? students.find((s) => s.id === selected.id) ?? null
      : null;

  const activeSpec = useMemo(() => {
    if (selected.kind === 'faculty') return FACULTY_ANIME[selected.id];
    return buildStudentAnimeSpec(selectedStudent ?? students[0]);
  }, [selected, selectedStudent, students]);

  const activeExpr = useMemo(() => {
    if (selected.kind === 'faculty') {
      return getAnimeExpressionForEnv('faculty', selected.id, environment, 0);
    }
    const s = selectedStudent ?? students[0];
    return getAnimeExpressionForEnv('student', s.archetype, environment, s.rollNumber);
  }, [selected, selectedStudent, students, environment]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.archetype.toLowerCase().includes(q) ||
        `bench ${s.benchNumber}`.includes(q),
    );
  }, [students, search]);

  const activeName =
    selected.kind === 'faculty'
      ? FACULTY[selected.id].name
      : selectedStudent?.name ?? 'Student';

  const activeRole =
    selected.kind === 'faculty'
      ? `${FACULTY[selected.id].title} · ${FACULTY[selected.id].temperament}`
      : selectedStudent
        ? `Bench ${selectedStudent.benchNumber}${selectedStudent.seat} · ${ARCHETYPE_META[selectedStudent.archetype].label}`
        : '';

  const starters = useMemo(() => starterPromptsFor(selected, students), [selected, students]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;
    setError(null);
    setDraft('');

    const nextHistory: ChatMessage[] = [...messages, { role: 'user', text: trimmed }];
    setThreads((prev) => ({ ...prev, [activeKey]: nextHistory }));
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: nextHistory,
          systemInstruction: buildSystemInstruction(selected, students, environment),
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) {
        const prefix =
          res.status === 400 || res.status === 403 || res.status === 429
            ? 'Check Settings > Secrets for your Gemini API key. '
            : '';
        setError(`${prefix}${data.error || `Request failed (${res.status}).`}`);
        return;
      }
      if (data.text) {
        setThreads((prev) => ({
          ...prev,
          [activeKey]: [...nextHistory, { role: 'assistant', text: data.text! }],
        }));
      }
    } catch {
      setError('Could not reach the Oakridge Hall server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const clearThread = () => {
    setThreads((prev) => {
      const next = { ...prev };
      delete next[activeKey];
      return next;
    });
    setError(null);
  };

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_1fr]">
      {/* Character Picker Sidebar */}
      <aside className="flex max-h-[680px] flex-col rounded-xl border border-[#DDD7CB] bg-[#FFFDF9] p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525B56]">
          Faculty
        </h2>
        <div className="mt-2 space-y-1.5">
          {(['joj', 'thiory'] as const).map((id) => {
            const isSel = selected.kind === 'faculty' && selected.id === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSelected({ kind: 'faculty', id });
                  setError(null);
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-left transition-colors ${
                  isSel
                    ? 'border-[#1E352D] bg-[#EEF4F0]'
                    : 'border-transparent hover:bg-[#F3EFE6]'
                }`}
              >
                <div className="overflow-hidden rounded-full border border-[#C9C1B2]">
                  <AnimePortrait
                    spec={FACULTY_ANIME[id]}
                    size={38}
                    mode="bust"
                    bg={id === 'joj' ? '#E9F0EC' : '#F3E7E2'}
                    options={getAnimeExpressionForEnv('faculty', id, environment, 0)}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#1C2320]">{FACULTY[id].name}</p>
                  <p className="truncate text-[11px] text-[#525B56]">{FACULTY[id].title}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525B56]">
            Students (24)
          </h2>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, role, bench..."
          aria-label="Filter students to chat with"
          className="mt-2 w-full rounded-md border border-[#D4CEC2] bg-[#FAF8F3] px-2.5 py-1.5 text-xs text-[#1C2320] placeholder:text-[#7A827D] focus:border-[#1E352D] focus:outline-none"
        />
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto pr-1">
          {filteredStudents.map((stu) => {
            const isSel = selected.kind === 'student' && selected.id === stu.id;
            return (
              <button
                key={stu.id}
                type="button"
                onClick={() => {
                  setSelected({ kind: 'student', id: stu.id });
                  setError(null);
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-1.5 text-left transition-colors ${
                  isSel
                    ? 'border-[#1E352D] bg-[#EEF4F0]'
                    : 'border-transparent hover:bg-[#F3EFE6]'
                }`}
              >
                <div className="overflow-hidden rounded-full border border-[#C9C1B2]">
                  <AnimePortrait
                    spec={buildStudentAnimeSpec(stu)}
                    size={32}
                    mode="bust"
                    options={getAnimeExpressionForEnv('student', stu.archetype, environment, stu.rollNumber)}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#1C2320]">{stu.name}</p>
                  <p className="truncate text-[11px] text-[#525B56]">
                    Bench {stu.benchNumber}
                    {stu.seat} · {ARCHETYPE_META[stu.archetype].shortLabel}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Conversation Pane */}
      <div className="flex h-[680px] flex-col overflow-hidden rounded-xl border border-[#DDD7CB] bg-[#FFFDF9]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E1D6] bg-[#FAF8F3] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="overflow-hidden rounded-full border border-[#C9C1B2]">
              <AnimePortrait
                spec={activeSpec}
                size={48}
                mode="bust"
                bg={selected.kind === 'faculty' && selected.id === 'thiory' ? '#F3E7E2' : '#E9F0EC'}
                options={activeExpr}
                animate
              />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold leading-tight text-[#1C2320]">
                {activeName}
              </h1>
              <p className="text-xs text-[#525B56]">{activeRole}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-md border border-[#D4CEC2] bg-white p-0.5">
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModel(m.id)}
                  title={m.detail}
                  className={`cursor-pointer whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    model === m.id
                      ? 'bg-[#1E352D] text-[#FFFDF9]'
                      : 'text-[#525B56] hover:text-[#1C2320]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearThread}
              disabled={messages.length === 0}
              aria-label="Clear conversation"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[#D4CEC2] bg-white text-[#525B56] transition-colors hover:bg-[#EFECE4] hover:text-[#1C2320] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center py-8 text-center">
              <div className="overflow-hidden rounded-xl border border-[#C9C1B2] bg-[#EFE8D8]">
                <AnimePortrait
                  spec={activeSpec}
                  width={150}
                  height={165}
                  mode="bust"
                  options={activeExpr}
                  animate
                />
              </div>
              <p className="mt-4 text-sm font-medium text-[#1C2320]">
                Start a conversation with {activeName}
              </p>
              <p className="mt-1 text-xs text-[#525B56]">
                Room mode: {ENVIRONMENT_META[environment].label}
              </p>
              <div className="mt-5 flex w-full flex-col gap-2">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="cursor-pointer rounded-lg border border-[#DDD7CB] bg-[#FAF8F3] px-3.5 py-2.5 text-left text-xs text-[#2E3732] transition-colors hover:border-[#1E352D] hover:bg-[#EEF4F0]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div
                key={`${i}-${msg.role}`}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[78%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#1E352D] text-[#F7F5F0]'
                      : 'border border-[#E2DCD0] bg-[#FAF8F3] text-[#1C2320]'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-[#E2DCD0] bg-[#FAF8F3] px-4 py-2.5 text-xs text-[#525B56]">
                {activeName} is thinking…
              </div>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#D8B4AF] bg-[#FBF1EF] px-3.5 py-2.5 text-xs text-[#7C2C2A]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(draft);
          }}
          className="flex items-center gap-2 border-t border-[#E6E1D6] bg-[#FAF8F3] p-3.5"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Ask ${activeName} something...`}
            disabled={loading}
            className="flex-1 rounded-md border border-[#CFC7B7] bg-white px-3.5 py-2 text-sm text-[#1C2320] placeholder:text-[#7A827D] focus:border-[#1E352D] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !draft.trim()}
            className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-[#1E352D] px-4 text-sm font-medium text-[#F7F5F0] transition-colors hover:bg-[#27463B] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
