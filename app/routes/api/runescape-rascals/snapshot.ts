import { getSnapshot } from '~/contracts/runescape-rascals';
import { reply } from '~/utils/contract.server';
import { readSnapshot } from '~/features/runescape-rascals/server/snapshot.server';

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
