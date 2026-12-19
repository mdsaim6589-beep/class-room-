import { Film, X } from 'lucide-react';
import {
  computeExportFrameCount,
  EXPORT_RESOLUTIONS,
  type ExportFps,
  type ExportResolutionId,
} from '../utils/directorSequence';

export interface VideoExportConfig {
  resolutionId: ExportResolutionId;
  fps: ExportFps;
  durationSec: number;
  useDirectorSequence: boolean;
}

export interface VideoExportProgress {
  active: boolean;
  frame: number;
  totalFrames: number;
  statusText: string;
  error: string | null;
}

interface VideoExportModalProps {
  open: boolean;
  config: VideoExportConfig;
  sequenceDurationSec: number;
  sequenceShotCount: number;
  progress: VideoExportProgress;
  onChangeConfig: (next: VideoExportConfig) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onClose: () => void;
}

export function VideoExportModal({
  open,
  config,
  sequenceDurationSec,
  sequenceShotCount,
  progress,
  onChangeConfig,
  onStartExport,
  onCancelExport,
  onClose,
}: VideoExportModalProps) {
  if (!open) return null;

  const effectiveDuration = config.useDirectorSequence
    ? Math.max(1, sequenceDurationSec)
    : Math.max(1, Math.min(60, config.durationSec));
  const totalFrames = computeExportFrameCount(effectiveDuration, config.fps);
  const resSpec = EXPORT_RESOLUTIONS[config.resolutionId];
  const pct =
    progress.totalFrames > 0
      ? Math.min(100, Math.round((progress.frame / progress.totalFrames) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-export-title"
    >
      <div className="w-full max-w-[460px] rounded-xl border border-white/15 bg-[#15221D] text-[#F4F1E8] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-[#D89B3C]" aria-hidden="true" />
            <h2 id="video-export-title" className="font-display text-base font-semibold tracking-tight">
              Export Video
            </h2>
          </div>
          {!progress.active && (
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md p-1.5 text-[#A7B8AF] hover:bg-white/10 hover:text-white"
              aria-label="Close export modal"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="space-y-4 px-5 py-4">
          {/* Capture Source Toggle */}
          <div>
            <span className="block text-xs font-medium text-[#C4D3CB]">Camera Mode</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg bg-black/30 p-1">
              <button
                type="button"
                disabled={progress.active}
                onClick={() => onChangeConfig({ ...config, useDirectorSequence: false })}
                className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  !config.useDirectorSequence
                    ? 'bg-[#2C6B52] text-white'
                    : 'text-[#C4D3CB] hover:bg-white/8 hover:text-white'
                }`}
              >
                Current Camera
              </button>
              <button
                type="button"
                disabled={progress.active || sequenceShotCount === 0}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    useDirectorSequence: true,
                    durationSec: Math.max(1, Math.round(sequenceDurationSec)),
                  })
                }
                className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                  config.useDirectorSequence
                    ? 'bg-[#2C6B52] text-white'
                    : 'text-[#C4D3CB] hover:bg-white/8 hover:text-white'
                }`}
              >
                Director Sequence ({sequenceShotCount})
              </button>
            </div>
          </div>

          {/* Resolution */}
          <div>
            <span className="block text-xs font-medium text-[#C4D3CB]">Resolution & Aspect Ratio</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['1080p-16:9', '1080x1920-9:16'] as ExportResolutionId[]).map((id) => {
                const spec = EXPORT_RESOLUTIONS[id];
                const selected = config.resolutionId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={progress.active}
                    onClick={() => onChangeConfig({ ...config, resolutionId: id })}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                      selected
                        ? 'border-[#D89B3C] bg-[#D89B3C]/15 text-white'
                        : 'border-white/12 bg-white/5 text-[#CFD9D2] hover:bg-white/10'
                    }`}
                  >
                    <div className="text-xs font-semibold whitespace-nowrap">{spec.shortLabel}</div>
                    <div className="mt-0.5 text-[11px] text-[#A8B9B0]">
                      {id === '1080p-16:9' ? 'YouTube · Landscape' : 'Shorts / Reels · Vertical'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* FPS & Duration */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-medium text-[#C4D3CB]">Frame Rate</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-black/30 p-1">
                {([24, 30, 60] as ExportFps[]).map((fpsVal) => (
                  <button
                    key={fpsVal}
                    type="button"
                    disabled={progress.active}
                    onClick={() => onChangeConfig({ ...config, fps: fpsVal })}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 ${
                      config.fps === fpsVal
                        ? 'bg-[#D89B3C] text-[#141A17]'
                        : 'text-[#CFD9D2] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {fpsVal} fps
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="export-duration-input" className="block text-xs font-medium text-[#C4D3CB]">
                Duration (seconds)
              </label>
              {config.useDirectorSequence ? (
                <div className="mt-1.5 flex h-[34px] items-center justify-between rounded-lg border border-white/12 bg-black/25 px-3 text-xs text-[#E5E2D8] tabular-nums">
                  <span>{effectiveDuration}s</span>
                  <span className="text-[11px] text-[#9FB0A6]">Sequence length</span>
                </div>
              ) : (
                <input
                  id="export-duration-input"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  disabled={progress.active}
                  value={config.durationSec}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    onChangeConfig({
                      ...config,
                      durationSec: Number.isFinite(parsed) ? Math.max(1, Math.min(60, parsed)) : 5,
                    });
                  }}
                  className="mt-1.5 h-[34px] w-full rounded-lg border border-white/15 bg-black/35 px-3 text-xs text-white tabular-nums outline-none focus:border-[#D89B3C] disabled:opacity-50"
                />
              )}
            </div>
          </div>

          {/* Deterministic Render Spec Summary (quiet unboxed metadata) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-[11px] text-[#A8B9B0] tabular-nums">
            <span>Studio (Max) quality</span>
            <span aria-hidden="true">·</span>
            <span>
              {resSpec.width}×{resSpec.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>{totalFrames} deterministic frames</span>
            <span aria-hidden="true">·</span>
            <span>WebM video</span>
          </div>

          {/* Progress Bar (during export) */}
          {progress.active && (
            <div className="space-y-1.5 rounded-lg border border-white/12 bg-black/30 p-3">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium text-[#F4F1E8]">{progress.statusText}</span>
                <span className="font-mono text-[#E6C07B]">{pct}%</span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-white/12"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-[#D89B3C] transition-[width] duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11px] text-[#9FB0A6] tabular-nums">
                Frame {progress.frame} of {progress.totalFrames} · Stepping cleanly at 1/{config.fps}s per frame
              </p>
            </div>
          )}

          {/* Error Feedback */}
          {progress.error && (
            <p className="rounded-lg border border-[#A1322E]/60 bg-[#A1322E]/20 px-3 py-2 text-xs text-[#F5C6C4]">
              {progress.error}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
          {progress.active ? (
            <button
              type="button"
              onClick={onCancelExport}
              className="cursor-pointer whitespace-nowrap rounded-md border border-[#A1322E]/70 bg-[#A1322E]/25 px-4 py-1.5 text-xs font-semibold text-[#FAD5D3] hover:bg-[#A1322E]/40"
            >
              Cancel Export
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer whitespace-nowrap rounded-md bg-white/8 px-3.5 py-1.5 text-xs font-medium text-[#D2DDD6] hover:bg-white/15"
              >
                Close
              </button>
              <button
                type="button"
                onClick={onStartExport}
                className="cursor-pointer whitespace-nowrap rounded-md bg-[#D89B3C] px-4 py-1.5 text-xs font-semibold text-[#141A17] hover:bg-[#E3AA52]"
              >
                Start Export
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
