import { RotateCcw, X } from "lucide-react";
import {
  DEFAULT_HUMAN_RIG,
  POSTURE_LIST,
  isDefaultHumanRig,
  type HumanPostureId,
  type HumanRigControl,
} from "../kit/humanPoser";
import type { LightingPresetId } from "../scene/lightingPresets";

export interface PosePopoverProps {
  open: boolean;
  onClose: () => void;
  rig: HumanRigControl;
  onChange: (next: HumanRigControl) => void;
  lighting: LightingPresetId;
}

type SliderKey = "headTurnDeg" | "headNodDeg" | "headTiltDeg" | "leanFwdDeg" | "peekSideDeg";

interface SliderSpec {
  key: SliderKey;
  label: string;
  min: number;
  max: number;
}

const SLIDERS: SliderSpec[] = [
  { key: "headTurnDeg", label: "Head Turn", min: -55, max: 55 },
  { key: "headNodDeg", label: "Head Nod", min: -40, max: 40 },
  { key: "headTiltDeg", label: "Head Tilt", min: -30, max: 30 },
  { key: "leanFwdDeg", label: "Lean Fwd", min: -25, max: 45 },
  { key: "peekSideDeg", label: "Peek Side", min: -35, max: 35 },
];

export function PosePopover({ open, onClose, rig, onChange, lighting }: PosePopoverProps) {
  if (!open) return null;

  const isNight = lighting === "night";
  const isDefault = isDefaultHumanRig(rig);

  const shellCls = isNight
    ? "border-[#3A4868] bg-[#1F273B] text-[#F4F1EA] shadow-[0_14px_34px_rgba(6,10,22,0.52)]"
    : "border-[#DDD4C5] bg-[#FAF8F4] text-[#321D26] shadow-[0_12px_28px_rgba(50,29,38,0.14)]";

  const dividerCls = isNight ? "border-[#323F5C]" : "border-[#E6DFD2]";
  const labelCls = isNight ? "text-[#B5C4E2]" : "text-[#6D5A62]";
  const focusRing = isNight
    ? "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5EFE6]"
    : "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#321D26]";

  const btnIdle = isNight
    ? `border-[#354362] bg-[#263047] text-[#E6EBF5] hover:bg-[#313E5C] ${focusRing}`
    : `border-[#DDD4C5] bg-[#F3EFE6] text-[#321D26] hover:bg-[#E9E2D4] ${focusRing}`;

  const btnActive = isNight
    ? `border-[#F5EFE6] bg-[#F5EFE6] text-[#221922] ${focusRing}`
    : `border-[#321D26] bg-[#321D26] text-[#FAF8F4] ${focusRing}`;

  const setPosture = (posture: HumanPostureId) => {
    onChange({ ...rig, posture });
  };

  return (
    <aside
      data-testid="pose-popover"
      aria-label="Pose and head articulation controls"
      className={`fixed right-5 top-14 z-20 max-h-[calc(100vh-12rem)] w-[292px] overflow-y-auto rounded-xl border p-3.5 transition-colors ${shellCls}`}
    >
      {/* Header */}
      <div className={`flex items-center justify-between border-b pb-2.5 ${dividerCls}`}>
        <span className="text-xs font-bold tracking-tight">Pose & Head</span>
        <div className="flex items-center gap-1.5">
          {!isDefault && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_HUMAN_RIG)}
              data-testid="reset-pose"
              title="Reset posture and head angles"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${btnIdle}`}
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            data-testid="close-pose-popover"
            aria-label="Close Pose and Head panel"
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${btnIdle}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Section 1: Full-Body Human Postures */}
      <div className="mt-3">
        <div className={`mb-1.5 text-[11px] font-semibold ${labelCls}`}>Posture</div>
        <div className="grid grid-cols-4 gap-1.5">
          {POSTURE_LIST.map((p) => {
            const active = rig.posture === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPosture(p.id)}
                data-testid={`posture-${p.id}`}
                aria-pressed={active}
                className={`whitespace-nowrap rounded-md border px-1 py-1.5 text-[10.5px] font-semibold transition-colors ${
                  active ? btnActive : btnIdle
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: Composable 3-Axis Head & Body Sliders */}
      <div className={`mt-3 border-t pt-2.5 ${dividerCls}`}>
        <div className={`mb-2 text-[11px] font-semibold ${labelCls}`}>Head & Body</div>
        <div className="space-y-2">
          {SLIDERS.map((s) => {
            const val = rig[s.key];
            const sign = val > 0 ? "+" : "";
            return (
              <label key={s.key} className="block">
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-medium">{s.label}</span>
                  <span className={`font-semibold tabular-nums ${labelCls}`}>
                    {sign}
                    {val}°
                  </span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={1}
                  value={val}
                  data-testid={`slider-${s.key}`}
                  onChange={(e) => onChange({ ...rig, [s.key]: Number(e.target.value) })}
                  className={`cast-slider w-full ${isNight ? "cast-slider-night" : ""}`}
                />
              </label>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

