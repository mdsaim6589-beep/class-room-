import { ChevronDown, ChevronUp, Grid3X3, RotateCcw, ScanLine } from "lucide-react";
import {
  CAST_BY_ID,
  CAST_GROUPS,
  EMOTION_LIST,
  GESTURE_LIST,
  getLineupLayout,
  type CastGroupId,
  type EmotionMode,
  type GestureMode,
} from "../cast/steinsGateCast";
import { LIGHTING_LIST, type LightingPresetId } from "../scene/lightingPresets";
import type { ViewFocus } from "./CastViewport";

export interface ControlDockProps {
  castGroup: CastGroupId;
  onCastGroupChange: (next: CastGroupId) => void;
  focus: ViewFocus;
  onFocusChange: (next: ViewFocus) => void;
  gesture: GestureMode;
  onGestureChange: (next: GestureMode) => void;
  emotion: EmotionMode;
  onEmotionChange: (next: EmotionMode) => void;
  lighting: LightingPresetId;
  onLightingChange: (next: LightingPresetId) => void;
  turnDeg: number;
  onTurnDegChange: (deg: number) => void;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  showHeightGrid: boolean;
  onToggleHeightGrid: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

const ANGLE_PRESETS: { label: string; deg: number }[] = [
  { label: "Front", deg: 0 },
  { label: "3/4", deg: 35 },
  { label: "Side", deg: 90 },
  { label: "Back", deg: 180 },
];

export function ControlDock({
  castGroup,
  onCastGroupChange,
  focus,
  onFocusChange,
  gesture,
  onGestureChange,
  emotion,
  onEmotionChange,
  lighting,
  onLightingChange,
  turnDeg,
  onTurnDegChange,
  showSkeleton,
  onToggleSkeleton,
  showHeightGrid,
  onToggleHeightGrid,
  collapsed,
  onToggleCollapsed,
}: ControlDockProps) {
  const isNight = lighting === "night";

  const surfaceCls = isNight
    ? "bg-[#1F273B] text-[#F2EFEA] border-[#3A4868] shadow-[0_14px_36px_rgba(8,12,24,0.52)]"
    : "bg-[#FAF8F4] text-[#321D26] border-[#DDD4C5] shadow-[0_14px_34px_rgba(50,29,38,0.14)]";

  const focusRing = isNight
    ? "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F5EFE6]"
    : "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#321D26]";

  const mutedTextCls = isNight ? "text-[#B1BFDC]" : "text-[#6D5A62]";
  const groupBgCls = isNight ? "bg-[#171E2E] border-[#313E5A]" : "bg-[#EFEAE0] border-[#DFD7C8]";
  const activeBtnCls = isNight
    ? `bg-[#F5EFE6] text-[#221922] shadow-xs ${focusRing}`
    : `bg-[#321D26] text-[#FAF8F4] shadow-xs ${focusRing}`;
  const idleBtnCls = isNight
    ? `text-[#C7D3EB] hover:text-white hover:bg-[#28334C] ${focusRing}`
    : `text-[#544049] hover:text-[#321D26] hover:bg-[#E4DDD0] ${focusRing}`;
  const dividerCls = isNight ? "border-[#313E5A]" : "border-[#E6DFD3]";

  if (collapsed) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
        <button
          type="button"
          onClick={onToggleCollapsed}
          data-testid="dock-toggle"
          className={`pointer-events-auto inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${surfaceCls} ${focusRing}`}
        >
          <ChevronUp className="h-3.5 w-3.5" />
          <span>Show Studio Dock</span>
          <span className={`font-mono-tabular text-[11px] ${mutedTextCls}`}>H</span>
        </button>
      </div>
    );
  }

  const activeSlots = getLineupLayout(castGroup);
  const focusedMember = focus === "lineup" ? null : CAST_BY_ID[focus];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <section
        aria-label="Cast inspection controls"
        className={`pointer-events-auto w-full max-w-[1280px] rounded-xl border px-3.5 py-2 transition-colors ${surfaceCls}`}
      >
        {focusedMember && (
          <div
            data-testid="focused-nameplate"
            className={`mb-1.5 flex flex-wrap items-baseline justify-between gap-2 border-b pb-1.5 text-xs ${dividerCls}`}
          >
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-bold tracking-tight">{focusedMember.name}</span>
              <span className={`font-mono-tabular text-[11px] ${mutedTextCls}`}>
                {focusedMember.labNumber} · {focusedMember.heightCm} cm ({focusedMember.heightImperial}) ·{" "}
                {focusedMember.build}
              </span>
            </div>
            <span className={`text-[11px] ${mutedTextCls}`}>{focusedMember.keyAnchor}</span>
          </div>
        )}

        {/* Row 1: Cast Group Filter + Active Character Focus Buttons + Hide */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Cast Group Switcher (All 9 / Core Lab 4 / New Cast 5) */}
            <div className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
              {CAST_GROUPS.map((cg) => (
                <button
                  key={cg.id}
                  type="button"
                  onClick={() => onCastGroupChange(cg.id)}
                  data-testid={`group-${cg.id}`}
                  className={`inline-flex shrink-0 items-baseline gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    castGroup === cg.id ? activeBtnCls : idleBtnCls
                  }`}
                >
                  <span>{cg.label}</span>
                  <span className="font-mono-tabular text-[10px] opacity-70">{cg.count}</span>
                </button>
              ))}
            </div>

            {/* Active Roster Character Focus Selector */}
            <div className={`inline-flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
              <button
                type="button"
                onClick={() => onFocusChange("lineup")}
                data-testid="focus-lineup"
                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  focus === "lineup" ? activeBtnCls : idleBtnCls
                }`}
              >
                Lineup
              </button>
              {activeSlots.map(({ member: m }) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onFocusChange(m.id)}
                  data-testid={`focus-${m.id}`}
                  className={`inline-flex shrink-0 items-baseline gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    focus === m.id ? activeBtnCls : idleBtnCls
                  }`}
                >
                  <span>{m.shortName}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleCollapsed}
            data-testid="dock-toggle"
            aria-label="Hide controls"
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              isNight
                ? `border-[#3A4868] text-[#C5D1EA] hover:bg-[#2A354E] ${focusRing}`
                : `border-[#DDD4C5] text-[#604D55] hover:bg-[#EFE9DD] ${focusRing}`
            }`}
          >
            <ChevronDown className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Hide</span>
          </button>
        </div>

        {/* Row 2: 7 Gestures + Lighting + Angle Presets + Rig/Scale */}
        <div className={`flex flex-wrap items-center justify-between gap-2 border-t py-1.5 ${dividerCls}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[11px] font-semibold ${mutedTextCls}`}>Gesture</span>
            <div className={`inline-flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
              {GESTURE_LIST.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onGestureChange(g.id)}
                  data-testid={`gesture-${g.id}`}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    gesture === g.id ? activeBtnCls : idleBtnCls
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Lighting */}
            <div className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
              {LIGHTING_LIST.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onLightingChange(l.id)}
                  data-testid={`light-${l.id}`}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    lighting === l.id ? activeBtnCls : idleBtnCls
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            {/* Quick Studio Angle Presets + Turn Slider */}
            <div className="flex items-center gap-1.5">
              <div className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
                {ANGLE_PRESETS.map((ap) => (
                  <button
                    key={ap.label}
                    type="button"
                    onClick={() => onTurnDegChange(ap.deg)}
                    data-testid={`angle-${ap.label.toLowerCase().replace("/", "-")}`}
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      turnDeg === ap.deg ? activeBtnCls : idleBtnCls
                    }`}
                  >
                    {ap.label}
                  </button>
                ))}
              </div>
              <input
                id="cast-turn-slider"
                aria-label="Turn angle"
                type="range"
                min={-180}
                max={180}
                step={5}
                value={turnDeg}
                onChange={(e) => onTurnDegChange(Number(e.target.value))}
                className={`cast-slider w-14 ${isNight ? "cast-slider-night" : ""}`}
              />
              <span className={`font-mono-tabular w-9 text-right text-[11px] ${mutedTextCls}`}>
                {turnDeg > 0 ? `+${turnDeg}°` : `${turnDeg}°`}
              </span>
              {turnDeg !== 0 && (
                <button
                  type="button"
                  onClick={() => onTurnDegChange(0)}
                  aria-label="Reset character turn"
                  className={`rounded p-0.5 transition-colors ${idleBtnCls}`}
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleSkeleton}
              data-testid="toggle-skeleton"
              aria-pressed={showSkeleton}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                showSkeleton
                  ? activeBtnCls + " border-transparent"
                  : isNight
                    ? `border-[#3A4868] text-[#CBD5EB] hover:bg-[#2A354E] ${focusRing}`
                    : `border-[#DDD4C5] text-[#544049] hover:bg-[#EFE9DD] ${focusRing}`
              }`}
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span>Rig</span>
            </button>

            <button
              type="button"
              onClick={onToggleHeightGrid}
              data-testid="toggle-grid"
              aria-pressed={showHeightGrid}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                showHeightGrid
                  ? activeBtnCls + " border-transparent"
                  : isNight
                    ? `border-[#3A4868] text-[#CBD5EB] hover:bg-[#2A354E] ${focusRing}`
                    : `border-[#DDD4C5] text-[#544049] hover:bg-[#EFE9DD] ${focusRing}`
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span>Scale</span>
            </button>
          </div>
        </div>

        {/* Row 3: All 12 Steins;Gate Fast-Cut Anime Expressions */}
        <div className={`flex flex-wrap items-center gap-2 border-t pt-1.5 ${dividerCls}`}>
          <span className={`text-[11px] font-semibold ${mutedTextCls}`}>Expression</span>
          <div className={`inline-flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5 ${groupBgCls}`}>
            {EMOTION_LIST.map((e) => (
              <button
                key={e.id}
                type="button"
                title={e.beatHint}
                onClick={() => onEmotionChange(e.id)}
                data-testid={`emotion-${e.id}`}
                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  emotion === e.id ? activeBtnCls : idleBtnCls
                }`}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
