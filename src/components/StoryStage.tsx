import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, ChevronLeft, ChevronRight, MessageSquare, Pause, Play, RotateCcw } from 'lucide-react';
import { STAGE_FPS, STAGE_H, STAGE_W } from '../anime/animeKit';
import {
  getShotAtTime,
  getShotStartTime,
  getTotalStoryDuration,
  renderStoryFrame,
  STORY_SHOTS,
} from '../anime/oakridgeStory';
import { EnvironmentMode } from '../types/classroom';

interface StoryStageProps {
  onApplyEnvironment: (env: EnvironmentMode) => void;
  onOpen3DRoom: () => void;
  onOpenChat: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25] as const;

export function StoryStage({
  onApplyEnvironment,
  onOpen3DRoom,
  onOpenChat,
}: StoryStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [timeSec, setTimeSec] = useState(0);

  const totalDuration = useMemo(() => getTotalStoryDuration(), []);
  const current = useMemo(() => getShotAtTime(timeSec), [timeSec]);
  const timeRef = useRef(0);
  const speedRef = useRef(speed);
  const playingRef = useRef(isPlaying);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const backW = 720;
    const backH = 1280;
    canvas.width = backW;
    canvas.height = backH;

    let rafId = 0;
    let lastNow = performance.now();
    let lastDraw = 0;
    let lastStatePush = 0;
    const frameInterval = 1000 / STAGE_FPS;

    const renderNow = (t: number) => {
      const { shot, localT } = getShotAtTime(t);
      ctx.save();
      ctx.setTransform(backW / STAGE_W, 0, 0, backH / STAGE_H, 0, 0);
      renderStoryFrame(ctx, shot, localT, t);
      ctx.restore();
    };

    renderNow(timeRef.current);

    const loop = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;

      if (playingRef.current) {
        timeRef.current = (timeRef.current + dt * speedRef.current) % totalDuration;
        if (now - lastDraw >= frameInterval) {
          lastDraw = now;
          renderNow(timeRef.current);
          if (now - lastStatePush >= 120) {
            lastStatePush = now;
            setTimeSec(timeRef.current);
          }
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [totalDuration]);

  // Redraw immediately on manual scrub / shot jump when paused
  const seekTo = (nextT: number) => {
    const clamped = ((nextT % totalDuration) + totalDuration) % totalDuration;
    timeRef.current = clamped;
    setTimeSec(clamped);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const { shot, localT } = getShotAtTime(clamped);
      ctx.save();
      ctx.setTransform(canvas.width / STAGE_W, 0, 0, canvas.height / STAGE_H, 0, 0);
      renderStoryFrame(ctx, shot, localT, clamped);
      ctx.restore();
    }
  };

  const jumpToShot = (shotId: string) => {
    seekTo(getShotStartTime(shotId) + 0.05);
  };

  const stepShot = (delta: number) => {
    const idx = STORY_SHOTS.findIndex((s) => s.id === current.shot.id);
    const nextIdx = (idx + delta + STORY_SHOTS.length) % STORY_SHOTS.length;
    jumpToShot(STORY_SHOTS[nextIdx].id);
  };

  const actTone =
    current.shot.environment === 'thiory'
      ? 'text-[#7C2C2A] border-[#D8BEB8] bg-[#FBF2F0]'
      : current.shot.environment === 'joj'
        ? 'text-[#1E352D] border-[#C6D5CD] bg-[#EEF4F0]'
        : 'text-[#8C5B18] border-[#DFCFAF] bg-[#FBF6EA]';

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-[364px_1fr] xl:gap-8">
      {/* Vertical 9:16 Anime Stage */}
      <div className="flex flex-col items-center">
        <div className="relative w-full max-w-[356px] overflow-hidden rounded-xl border-2 border-[#18161B] bg-[#18161B] shadow-[0_14px_36px_rgba(24,22,27,0.18)]">
          <canvas
            ref={canvasRef}
            className="block aspect-[9/16] w-full"
            aria-label={`Oakridge Hall Room 204 anime storyboard: ${current.shot.title}`}
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 to-transparent px-3.5 py-2.5 text-[11px] font-medium text-[#FFF6DC]">
            <span className="font-mono uppercase tracking-wider">
              Shot {String(current.shot.index).padStart(2, '0')} / {STORY_SHOTS.length}
            </span>
            <span className="font-mono tabular-nums">
              {timeSec.toFixed(1)}s / {totalDuration.toFixed(1)}s
            </span>
          </div>
        </div>

        {/* Transport controls */}
        <div className="mt-3 w-full max-w-[356px] rounded-lg border border-[#DDD7CB] bg-[#FFFDF9] p-3">
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.05}
            value={timeSec}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Storyboard timeline scrubber"
            className="mb-2.5 h-1.5 w-full cursor-pointer accent-[#1E352D]"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepShot(-1)}
                aria-label="Previous shot"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[#D4CEC2] bg-[#F6F4EE] text-[#1C2320] transition-colors hover:bg-[#EAE5DA]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-[#1E352D] px-3 text-xs font-medium text-[#F7F5F0] transition-colors hover:bg-[#27463B]"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => stepShot(1)}
                aria-label="Next shot"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[#D4CEC2] bg-[#F6F4EE] text-[#1C2320] transition-colors hover:bg-[#EAE5DA]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => seekTo(0)}
                aria-label="Restart storyboard"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[#D4CEC2] bg-[#F6F4EE] text-[#525B56] transition-colors hover:bg-[#EAE5DA] hover:text-[#1C2320]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSpeed(opt)}
                  className={`cursor-pointer whitespace-nowrap rounded px-2 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                    speed === opt
                      ? 'bg-[#1C2320] text-[#FFFDF9]'
                      : 'text-[#525B56] hover:bg-[#ECE7DC]'
                  }`}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Storyboard Director Panel & 14-Shot Rail */}
      <div className="flex min-w-0 flex-col gap-5">
        <div className="rounded-xl border border-[#DDD7CB] bg-[#FFFDF9] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#525B56]">
                Oakridge Hall · Room 204 · {current.shot.act}
              </p>
              <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight text-[#1C2320] sm:text-3xl">
                {current.shot.title}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => onApplyEnvironment(current.shot.environment)}
              className={`cursor-pointer whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-85 ${actTone}`}
            >
              Open in Classroom ·{' '}
              {current.shot.environment === 'joj'
                ? 'Mr. Joj Sir'
                : current.shot.environment === 'thiory'
                  ? 'Mr. Thiory'
                  : 'Free Period'}
            </button>
          </div>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#3D4641]">
            {current.shot.caption}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#ECE7DC] pt-4 text-xs">
            <span className="font-mono uppercase tracking-wider text-[#525B56]">
              Focus: <strong className="font-semibold text-[#1C2320]">{current.shot.speaker}</strong>
            </span>
            {current.shot.callout && (
              <span className="font-marker rounded bg-[#18161B] px-2 py-0.5 text-xs tracking-wide text-[#FFE45E]">
                {current.shot.callout}
              </span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpen3DRoom}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-[#C9C1B2] bg-[#F6F4EE] px-3 py-1.5 text-xs font-medium text-[#1C2320] transition-colors hover:bg-[#EAE5DA]"
              >
                <Box className="h-3.5 w-3.5" />
                <span>Explore 3D Room</span>
              </button>
              <button
                type="button"
                onClick={onOpenChat}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-[#1E352D] px-3 py-1.5 text-xs font-medium text-[#F7F5F0] transition-colors hover:bg-[#27463B]"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Talk to Cast</span>
              </button>
            </div>
          </div>
        </div>

        {/* 14-Shot Storyboard Grid */}
        <div className="rounded-xl border border-[#DDD7CB] bg-[#FFFDF9] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C2320]">Storyboard Cuts</h2>
            <span className="font-mono text-xs text-[#525B56] tabular-nums">
              {STORY_SHOTS.length} shots · {totalDuration.toFixed(1)}s loop
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STORY_SHOTS.map((shot) => {
              const isActive = shot.id === current.shot.id;
              return (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => jumpToShot(shot.id)}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                    isActive
                      ? 'border-[#1E352D] bg-[#EEF4F0]'
                      : 'border-[#E6E1D6] bg-[#FAF8F3] hover:border-[#C9C1B2] hover:bg-[#F3EFE6]'
                  }`}
                >
                  <span
                    className={`font-mono mt-0.5 shrink-0 text-xs font-semibold tabular-nums ${
                      isActive ? 'text-[#1E352D]' : 'text-[#6A736E]'
                    }`}
                  >
                    {String(shot.index).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#1C2320]">
                        {shot.title}
                      </span>
                      <span className="font-mono shrink-0 text-[11px] text-[#525B56] tabular-nums">
                        {shot.duration.toFixed(1)}s
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#525B56]">
                      {shot.speaker} · {shot.act}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
