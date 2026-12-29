/** What makes two positions the same for a repetition: everything in the FEN but its move clocks. */
const positionOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/**
 * The positions since the last capture or pawn move, which no earlier position
 * can repeat, after a move from `from` to `to`. `seen` is the list before it:
 * empty at the start of a game.
 */
export function positionsAfter(seen: string[], from: string, to: string): string[] {
  const halfMoveClock = to.split(' ')[4];
  if (halfMoveClock === '0') return [positionOf(to)];
  return [...(seen.length ? seen : [positionOf(from)]), positionOf(to)];
}

/** Whether the latest position has come up three times. */
export function isThreefold(positions: string[]): boolean {
  const latest = positions.at(-1);
  return positions.filter((p) => p === latest).length >= 3;
}
