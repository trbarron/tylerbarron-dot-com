import type { Side } from './types';

export interface Starter {
  /** A new edition needs a new ID. Older saved copies can include user edits and progress. */
  id: string;
  name: string;
  side: Side;
  /** Its line count, for the list (a test keeps it in step with the PGN). */
  lines: number;
  loadPgn: () => Promise<string>;
}

// Offer the short drills first. Load only the chosen 2027 PGN on first use.
export const STARTERS: Starter[] = [
  {
    id: 'starter-2027-black',
    name: 'Black · Two Knights & Budapest',
    side: 'black',
    lines: 21,
    loadPgn: async () => (await import('./repertoires/Black-Starter.pgn?raw')).default,
  },
  {
    id: 'starter-2027-white',
    name: 'White · Scotch & Smith-Morra',
    side: 'white',
    lines: 15,
    loadPgn: async () => (await import('./repertoires/White-Starter.pgn?raw')).default,
  },
  {
    id: 'starter-2027-black-full',
    name: 'Black · Two Knights & Budapest (full)',
    side: 'black',
    lines: 582,
    loadPgn: async () => (await import('./repertoires/Black-Full.pgn?raw')).default,
  },
  {
    id: 'starter-2027-white-full',
    name: 'White · Scotch & Smith-Morra (full)',
    side: 'white',
    lines: 275,
    loadPgn: async () => (await import('./repertoires/White-Full.pgn?raw')).default,
  },
];
