import { useMemo } from 'react';
import { Chess } from 'chess.js';
import Button from '~/components/Button';

// The shared board auto-queens. Offer every legal promotion separately,
// without revealing which piece the book expects.
export default function Promotions({ fen, play }: { fen: string; play: (uci: string, san: string) => void }) {
  const moves = useMemo(() => {
    const [board, turn] = fen.split(' ');
    const ranks = board.split('/');
    if (!(turn === 'w' ? ranks[1].includes('P') : ranks[6].includes('p'))) return [];
    return new Chess(fen).moves({ verbose: true }).filter((m) => m.promotion);
  }, [fen]);
  if (!moves.length) return null;
  return (
    <div role="group" aria-label="Promotion" className="flex flex-wrap gap-2">
      {moves.map((m) => (
        <Button key={m.san} size="sm" onClick={() => play(m.from + m.to + m.promotion, m.san)}>
          {m.san}
        </Button>
      ))}
    </div>
  );
}
