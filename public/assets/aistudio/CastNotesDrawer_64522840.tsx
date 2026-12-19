import { X } from "lucide-react";
import { CAST_LIST, type CharacterId } from "../cast/steinsGateCast";

export interface CastNotesDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelectCharacter: (id: CharacterId) => void;
}

export function CastNotesDrawer({ open, onClose, onSelectCharacter }: CastNotesDrawerProps) {
  if (!open) return null;

  const coreCast = CAST_LIST.filter((m) => m.group === "core");
  const expandedCast = CAST_LIST.filter((m) => m.group === "expanded").sort(
    (a, b) => b.heightCm - a.heightCm
  );

  const renderCard = (m: (typeof CAST_LIST)[number]) => (
    <div key={m.id} className="rounded-lg border border-[#E6DFD3] bg-[#F4F0E8] p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onSelectCharacter(m.id);
            onClose();
          }}
          className="inline-flex items-center gap-2 text-left text-sm font-bold text-[#321D26] hover:underline"
        >
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.accentHex }} />
          <span>{m.name}</span>
        </button>
        <span className="font-mono-tabular text-[11px] font-semibold text-[#6D5A62]">
          {m.labNumber} · {m.heightCm} cm ({m.heightImperial})
        </span>
      </div>
      <p className="mt-1.5 text-[#4E3B43]">
        <strong>Build &amp; Face:</strong> {m.build} — {m.faceShape}.
      </p>
      <p className="mt-1 text-[#4E3B43]">
        <strong>Hair &amp; Eyes:</strong> {m.hairEyeNotes}
      </p>
      <p className="mt-1 text-[#4E3B43]">
        <strong>Outfit:</strong> {m.outfitNotes}
      </p>
      {m.sceneNotes && (
        <p className="mt-1 text-[#6D5A62]">
          <strong>Script Notes:</strong> {m.sceneNotes}
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-[#1D151B]/35" onClick={onClose}>
      <aside
        aria-label="Character cast reference sheet"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[#DFD7CA] bg-[#FAF8F4] text-[#321D26] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E5DDD0] px-5 py-4">
          <div>
            <h2 className="text-base font-bold tracking-tight">Cast &amp; Expression Reference</h2>
            <p className="text-xs text-[#6D5A62]">
              Steins;Gate 9-Character Guide · Part 1 Cast &amp; Part 2 Facial Beats
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cast notes"
            className="rounded-lg p-1.5 text-[#5D4951] hover:bg-[#EFEAE0] hover:text-[#321D26]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs leading-relaxed">
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#6D5A62]">Expanded Cast (5 New Characters)</h3>
            {expandedCast.map(renderCard)}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#6D5A62]">Core Future Gadget Lab (4)</h3>
            {coreCast.map(renderCard)}
          </div>

          <div className="rounded-lg border border-[#E6DFD3] bg-white p-3.5">
            <h3 className="text-xs font-bold text-[#321D26]">
              Part 2 · Fast-Cut Dramatic Expressions
            </h3>
            <ul className="mt-2 space-y-1.5 text-[#4E3B43]">
              <li>
                <strong>Okabe (6 Beats):</strong> Smug (Deadpan Smirk), Shock (Reading Steiner), Desperate (eye bags &amp; clenched teeth), Defeat (hollow heavy lids), Resolve (narrowed grim glare), Horror (pale raw-terror gasp).
              </li>
              <li>
                <strong>Kurisu (3 Beats):</strong> Focus (Analytical Focus), Desperate/Resolve (Urgent Determination), Stillness (Unconscious Stillness — eyes fully closed &amp; slack).
              </li>
              <li>
                <strong>Mayuri &amp; Daru:</strong> Warm Smile, Shock (Startled Fear), Defeat (Mayuri Quiet Dread tears), Focus/Desperate (Daru Focused Typing).
              </li>
              <li>
                <strong>Shortcuts:</strong> <span className="font-mono-tabular font-semibold">0</span> Lineup,{" "}
                <span className="font-mono-tabular font-semibold">1–9</span> Solo Focus,{" "}
                <span className="font-mono-tabular font-semibold">P</span> Pose &amp; Head,{" "}
                <span className="font-mono-tabular font-semibold">H</span> Hide Dock.
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}
