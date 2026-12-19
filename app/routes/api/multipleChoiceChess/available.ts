import { available } from '~/contracts/multipleChoiceChess';
import { reply } from '~/utils/contract.server';
import { getAvailableGames } from '~/utils/multipleChoiceChess/gameState.server';

export async function loader() {
  try {
    return reply(available, 200, { games: await getAvailableGames() });
  } catch (err) {
    console.error('Available games error:', err);
    return reply(available, 500, { error: 'Failed to fetch available games' });
  }
}
