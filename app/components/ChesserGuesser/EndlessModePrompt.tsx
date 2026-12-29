import Button from '~/components/Button';

interface EndlessModePromptProps {
  onTryRanked: () => void;
  onDismiss: () => void;
}

export function EndlessModePrompt({ onTryRanked, onDismiss }: EndlessModePromptProps) {
  return (
    <div className="bg-accent mb-4 border-4 border-black p-4 text-white">
      <div className="flex flex-col items-center justify-between gap-4 md:flex-row">
        <div className="flex-1">
          <h3 className="font-neo text-md mb-2 font-bold uppercase">Ranked mode</h3>
          <p className="font-neo text-sm">The same 4 puzzles for everyone each day, with a leaderboard.</p>
        </div>
        <div className="flex flex-shrink-0 gap-2">
          <Button size="sm" onClick={onDismiss}>
            Dismiss
          </Button>
          <Button variant="primary" size="sm" onClick={onTryRanked}>
            Play Ranked
          </Button>
        </div>
      </div>
    </div>
  );
}
