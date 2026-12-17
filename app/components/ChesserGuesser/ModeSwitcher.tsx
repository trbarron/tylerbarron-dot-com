// Mode Switcher Component
// Allows switching between Endless and Ranked modes

import type { GameMode } from '~/utils/chesserGuesser/types';

interface ModeSwitcherProps {
  currentMode: GameMode;
  onModeChange: (mode: GameMode) => void;
  disabled?: boolean;
}

export function ModeSwitcher({ currentMode, onModeChange, disabled = false }: ModeSwitcherProps) {
  const tabClass = (active: boolean) => {
    if (disabled) {
      return active ? 'bg-gray-700 text-white cursor-not-allowed' : 'bg-gray-200 text-gray-700 cursor-not-allowed';
    }
    return active ? 'bg-black text-white cursor-pointer' : 'bg-white text-black hover:bg-gray-100 cursor-pointer';
  };

  return (
    <div className="mb-4 border-4 border-black bg-white">
      <div className="grid h-12 grid-cols-2">
        <button
          type="button"
          onClick={() => !disabled && onModeChange('endless')}
          disabled={disabled}
          className={`font-neo md:text-md border-r-2 border-black text-xs font-bold tracking-wide uppercase transition-none ${tabClass(currentMode === 'endless')}`}
        >
          Endless
        </button>
        <button
          type="button"
          onClick={() => !disabled && onModeChange('daily')}
          disabled={disabled}
          className={`font-neo md:text-md text-xs font-bold tracking-wide uppercase transition-none ${tabClass(currentMode === 'daily')}`}
        >
          Ranked
        </button>
      </div>
    </div>
  );
}
