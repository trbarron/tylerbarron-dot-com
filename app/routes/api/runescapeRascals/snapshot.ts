// API Route: the party's latest snapshot
// GET /api/runescapeRascals/snapshot
// Contract: app/contracts/runescapeRascals.ts.

import { getSnapshot } from '~/contracts/runescapeRascals';
import { reply } from '~/utils/contract.server';
import { readSnapshot } from '~/utils/runescapeRascals/snapshot.server';

// The fast lane is published every 15 seconds, so a short shared cache loses nothing.
const CACHE = 'public, max-age=10, s-maxage=10';

export async function loader() {
  try {
    const snapshot = await readSnapshot();
    return reply(getSnapshot, 200, { snapshot }, { 'Cache-Control': CACHE });
  } catch (error) {
    console.error('Error reading Runescape Rascals snapshot:', error);
    return reply(getSnapshot, 500, { error: 'Could not load the party.' });
  }
}
