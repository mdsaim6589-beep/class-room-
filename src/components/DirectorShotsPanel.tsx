import { useState } from 'react';
import { ChevronLeft, ChevronRight, Film, Play, Plus, Square, Trash2 } from 'lucide-react';
import { FACULTY } from '../data/characters';
import type { SelectionTarget, Student } from '../types/classroom';
import { CAMERA_PRESETS, type CameraPreset } from '../utils/classroomCoords';
import {
  getSequenceTotalDuration,
  type DirectorShot,
  type DirectorShotTarget,
} from '../utils/directorSequence';

interface DirectorShotsPanelProps {
  shots: DirectorShot[];
  students: Student[];
  selectedActor: SelectionTarget | null;
  isSequencePlaying: boolean;
  activeShotIndex: number | null;
  onChangeShots: (next: DirectorShot[]) => void;
  onTogglePlaySequence: () => void;
  onExportSequence: () => void;
  onPreviewShot: (shot: DirectorShot) => void;
}

export function DirectorShotsPanel({
  shots,
  students,
  selectedActor,
  isSequencePlaying,
  activeShotIndex,
  onChangeShots,
  onTogglePlaySequence,
  onExportSequence,
  onPreviewShot,
}: DirectorShotsPanelProps) {
  const [newTargetKey, setNewTargetKey] = useState<string>('preset:front');
  const [newDuration, setNewDuration] = useState<number>(3);

  const totalDuration = getSequenceTotalDuration(shots);

  const handleAddShot = () => {
    const [kind, id] = newTargetKey.split(':');
    let target: DirectorShotTarget;
    let label: string;

    if (kind === 'preset') {
      const preset = CAMERA_PRESETS.find((p) => p.id === id) ?? CAMERA_PRESETS[0];
      target = { kind: 'preset', presetId: preset.id as CameraPreset['id'] };
      label = preset.label;
    } else if (kind === 'faculty') {
      const fid = id === 'joj' ? 'joj' : 'thiory';
      target = { kind: 'faculty', facultyId: fid };
      label = FACULTY[fid].name;
    } else {
      const stu = students.find((s) => s.id === id) ?? students[0];
      target = { kind: 'student', studentId: stu.id };
      label = stu.name;
    }

    const nextShot: DirectorShot = {
      id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      target,
      durationSec: Math.max(1, Math.min(15, newDuration)),
    };
    onChangeShots([...shots, nextShot]);
  };

  const handleAddSelectedActor = () => {
    if (!selectedActor) return;
    let target: DirectorShotTarget;
    let label: string;
    if (selectedActor.kind === 'faculty') {
      target = { kind: 'faculty', facultyId: selectedActor.id };
      label = FACULTY[selectedActor.id].name;
    } else {
      const stu = students.find((s) => s.id === selectedActor.id);
      if (!stu) return;
      target = { kind: 'student', studentId: stu.id };
      label = stu.name;
    }
    onChangeShots([
      ...shots,
      {
        id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        target,
        durationSec: Math.max(1, Math.min(15, newDuration)),
      },
    ]);
  };

  const updateShotDuration = (shotId: string, delta: number) => {
    onChangeShots(
      shots.map((s) =>
        s.id === shotId
          ? { ...s, durationSec: Math.max(1, Math.min(15, s.durationSec + delta)) }
          : s,
      ),
    );
  };

  const moveShot = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= shots.length) return;
    const copy = [...shots];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    onChangeShots(copy);
  };

  const removeShot = (shotId: string) => {
    onChangeShots(shots.filter((s) => s.id !== shotId));
  };

  const selectedLabel = selectedActor
    ? selectedActor.kind === 'faculty'
      ? FACULTY[selectedActor.id].name
      : students.find((s) => s.id === selectedActor.id)?.name ?? null
    : null;

  return (
    <div className="space-y-2 border-t border-white/10 bg-black/25 px-3 py-2">
      {/* Queued Shots Strip */}
      {shots.length === 0 ? (
        <p className="py-1 text-xs text-[#A5B7AD]">
          No shots queued yet. Add a camera preset or character focus below to build a sequence.
        </p>
      ) : (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {shots.map((shot, idx) => {
            const isActive = isSequencePlaying && activeShotIndex === idx;
            return (
              <div
                key={shot.id}
                className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  isActive
                    ? 'border-[#D89B3C] bg-[#D89B3C]/22 text-white'
                    : 'border-white/12 bg-white/6 text-[#E2E6DF]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPreviewShot(shot)}
                  className="cursor-pointer whitespace-nowrap font-medium hover:text-[#F0C97A]"
                  title={`Jump camera to ${shot.label}`}
                >
                  {idx + 1}. {shot.label}
                </button>
                <span className="text-[#8FA398]" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-center gap-0.5 tabular-nums">
                  <button
                    type="button"
                    disabled={isSequencePlaying || shot.durationSec <= 1}
                    onClick={() => updateShotDuration(shot.id, -1)}
                    className="cursor-pointer rounded px-1 text-[#B7C7BE] hover:bg-white/12 hover:text-white disabled:opacity-35"
                    aria-label={`Decrease duration of shot ${idx + 1} (${shot.label})`}
                  >
                    −
                  </button>
                  <span className="min-w-[20px] text-center font-mono text-[10px] text-[#E6C07B]">
                    {shot.durationSec}s
                  </span>
                  <button
                    type="button"
                    disabled={isSequencePlaying || shot.durationSec >= 15}
                    onClick={() => updateShotDuration(shot.id, 1)}
                    className="cursor-pointer rounded px-1 text-[#B7C7BE] hover:bg-white/12 hover:text-white disabled:opacity-35"
                    aria-label={`Increase duration of shot ${idx + 1} (${shot.label})`}
                  >
                    +
                  </button>
                </div>
                <div className="ml-0.5 flex items-center border-l border-white/12 pl-1">
                  <button
                    type="button"
                    disabled={isSequencePlaying || idx === 0}
                    onClick={() => moveShot(idx, -1)}
                    className="cursor-pointer rounded p-0.5 text-[#9FB0A6] hover:bg-white/12 hover:text-white disabled:opacity-30"
                    aria-label={`Move shot ${idx + 1} (${shot.label}) earlier`}
                  >
                    <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isSequencePlaying || idx === shots.length - 1}
                    onClick={() => moveShot(idx, 1)}
                    className="cursor-pointer rounded p-0.5 text-[#9FB0A6] hover:bg-white/12 hover:text-white disabled:opacity-30"
                    aria-label={`Move shot ${idx + 1} (${shot.label}) later`}
                  >
                    <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isSequencePlaying}
                    onClick={() => removeShot(shot.id)}
                    className="cursor-pointer rounded p-0.5 text-[#9FB0A6] hover:bg-[#A1322E]/35 hover:text-[#F8C8C6] disabled:opacity-30"
                    aria-label={`Remove shot ${idx + 1} (${shot.label})`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Shot Controls + Play / Export Sequence */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor="shot-target-select" className="sr-only">
            Shot target
          </label>
          <select
            id="shot-target-select"
            value={newTargetKey}
            disabled={isSequencePlaying}
            onChange={(e) => setNewTargetKey(e.target.value)}
            className="h-7 cursor-pointer rounded border border-white/15 bg-[#192923] px-2 text-[11px] text-[#F3EFE6] outline-none focus:border-[#D89B3C] disabled:opacity-50"
          >
            <optgroup label="Camera Presets">
              {CAMERA_PRESETS.map((p) => (
                <option key={p.id} value={`preset:${p.id}`}>
                  Preset: {p.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Faculty">
              <option value="faculty:thiory">Focus: Mr. Thiory</option>
              <option value="faculty:joj">Focus: Mr. Joj Sir</option>
            </optgroup>
            <optgroup label="Students">
              {students.map((s) => (
                <option key={s.id} value={`student:${s.id}`}>
                  Focus: {s.name} (Bench {s.benchNumber}
                  {s.seat})
                </option>
              ))}
            </optgroup>
          </select>

          <label htmlFor="shot-duration-select" className="sr-only">
            Shot duration
          </label>
          <select
            id="shot-duration-select"
            value={newDuration}
            disabled={isSequencePlaying}
            onChange={(e) => setNewDuration(Number(e.target.value))}
            className="h-7 cursor-pointer rounded border border-white/15 bg-[#192923] px-2 text-[11px] text-[#F3EFE6] tabular-nums outline-none focus:border-[#D89B3C] disabled:opacity-50"
          >
            {[2, 3, 4, 5, 6, 8, 10].map((d) => (
              <option key={d} value={d}>
                {d}s
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isSequencePlaying}
            onClick={handleAddShot}
            className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded bg-white/12 px-2.5 text-[11px] font-medium text-[#F3EFE6] hover:bg-white/20 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>Add Shot</span>
          </button>

          {selectedLabel && (
            <button
              type="button"
              disabled={isSequencePlaying}
              onClick={handleAddSelectedActor}
              className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded bg-[#2C6B52]/75 px-2.5 text-[11px] font-medium text-white hover:bg-[#2C6B52] disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Add {selectedLabel}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[#9FB0A6] tabular-nums">
            Total {totalDuration}s
          </span>
          <button
            type="button"
            disabled={shots.length === 0}
            onClick={onTogglePlaySequence}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
              isSequencePlaying
                ? 'bg-[#A1322E] text-white hover:bg-[#B83B36]'
                : 'bg-[#2C6B52] text-white hover:bg-[#357D60]'
            }`}
          >
            {isSequencePlaying ? (
              <>
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>Stop Sequence</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Play Sequence</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={shots.length === 0 || isSequencePlaying}
            onClick={onExportSequence}
            className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded bg-[#D89B3C] px-2.5 text-[11px] font-semibold text-[#141A17] hover:bg-[#E3AA52] disabled:opacity-40"
          >
            <Film className="h-3 w-3" aria-hidden="true" />
            <span>Export Sequence as Video</span>
          </button>
        </div>
      </div>
    </div>
  );
}
