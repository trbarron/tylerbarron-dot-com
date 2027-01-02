// Normal-speed display duration (ms) per move; the client fast-forwards after the last blunder.

const OPENING_MS = 1000;
const MIDGAME_MS = 2000;

export function computePacing(moveCount: number): number[] {
  const pacing: number[] = [];

  for (let i = 0; i < moveCount; i++) {
    const isOpening = i < 18;
    const isWhiteMove = i % 2 === 0;
    let ms = isOpening ? OPENING_MS : MIDGAME_MS;

    // White moves display longer so players have more time to react.
    if (isWhiteMove) {
      ms = Math.round(ms * 1.5) + 500;
    } else {
      ms = ms - 250;
    }

    pacing.push(ms);
  }

  return pacing;
}
