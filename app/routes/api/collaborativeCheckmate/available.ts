import { available } from '~/contracts/collaborativeCheckmate';
import { reply } from '~/utils/contract.server';
import { listOpenGames } from '~/utils/collaborativeCheckmate/game.server';

export async function loader() {
  try {
    return reply(available, 200, { games: await listOpenGames() }, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Collaborative Checkmate lobby error:', err);
    return reply(available, 500, { error: 'Could not load games.' });
  }
}
