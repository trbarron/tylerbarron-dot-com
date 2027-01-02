import { Chess } from 'chess.js';
import { parseUci } from '~/utils/chess/moves';

export interface CandidateMove {
  uci: string;
  san: string;
  rank: 0 | 1 | 2 | 4 | 6; // 0 = fallback/unranked (engine unavailable)
}

// Keeps the latest depth line seen for each multipv rank.
export function parseMultiPV(lines: string[], fen: string): CandidateMove[] {
  const best: Map<number, string> = new Map();

  for (const line of lines) {
    // info depth N multipv M score cp V pv MOVE ...
    const match = line.match(/multipv\s+(\d+).*?\bpv\s+(\S+)/);
    if (!match) continue;
    const rank = Number(match[1]);
    const uci = match[2];
    best.set(rank, uci);
  }

  const targets = [1, 2, 4, 6] as const;
  const result: CandidateMove[] = [];

  for (const rank of targets) {
    const uci = best.get(rank);
    if (!uci) continue;

    try {
      const tempChess = new Chess(fen);
      const moveResult = tempChess.move(parseUci(uci));
      if (!moveResult) continue;

      result.push({ uci, san: moveResult.san, rank });
    } catch {
      // ignore
    }
  }

  return result;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
