import { Play } from 'lucide-react';
import { AppView } from '../types/classroom';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onNextMoment: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'room3d', label: '3D Room' },
  { id: 'classroom', label: 'Classroom' },
  { id: 'students', label: 'Students' },
  { id: 'story', label: 'Story' },
  { id: 'chat', label: 'Chat' },
];

function isNavItemActive(itemId: AppView, activeView: AppView): boolean {
  if (itemId === 'classroom') {
    return activeView === 'classroom' || activeView === 'faculty' || activeView === 'dynamics';
  }
  return itemId === activeView;
}

export function TopBar({ activeView, onSelectView, onNextMoment }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#DDD7CB] bg-[#F6F4EE]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-4 py-3 sm:gap-8 sm:px-6">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('room3d')}
          className="font-display shrink-0 cursor-pointer whitespace-nowrap text-lg font-semibold tracking-tight text-[#1C2320] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E352D] sm:text-xl"
        >
          Oakridge Hall
        </button>

        {/* Zone 2: Clean single-line text nav links (desktop) */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
          {NAV_ITEMS.map((item) => {
            const isActive = isNavItemActive(item.id, activeView);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative shrink-0 cursor-pointer whitespace-nowrap py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E352D] ${
                  isActive
                    ? 'text-[#1C2320]'
                    : 'text-[#525B56] hover:text-[#1C2320]'
                }`}
              >
                {item.label}
                <span
                  className={`absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full transition-opacity ${
                    isActive ? 'bg-[#1E352D] opacity-100' : 'bg-[#1E352D] opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onNextMoment}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-[#1E352D] px-3.5 py-2 text-xs font-medium text-[#F7F5F0] transition-colors hover:bg-[#27463B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E352D] focus-visible:ring-offset-2 sm:px-4 sm:text-sm"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Next Moment</span>
          </button>
        </div>
      </div>

      {/* Mobile compact single-row nav */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center justify-around border-t border-[#E6E1D6] px-1 md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = isNavItemActive(item.id, activeView);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[40px] flex-1 cursor-pointer whitespace-nowrap px-1.5 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-b-2 border-[#1E352D] text-[#1C2320]'
                  : 'text-[#525B56]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
