// The puzzle service: one random position per call, read against its contract.

import { PUZZLE_SOURCE_URL, UpstreamPosition, UpstreamResponse, type Puzzle } from '~/contracts/chesserGuesser';

/** A random position and its eval. Throws if the service fails or answers outside its contract. */
export async function fetchPosition(signal?: AbortSignal): Promise<Puzzle> {
  const response = await fetch(PUZZLE_SOURCE_URL, { signal });
  if (!response.ok) throw new Error(`Puzzle service answered ${response.status}`);
  const { body } = UpstreamResponse.parse(await response.json());
  const position = UpstreamPosition.parse(JSON.parse(body));
  return { fen: position.fen, eval: parseInt(String(position.eval), 10) };
}
