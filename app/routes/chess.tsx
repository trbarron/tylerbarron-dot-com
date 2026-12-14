import { Link } from 'react-router';
import ProjectDirectory from '~/components/ProjectDirectory';
import { CHESS_CATEGORIES } from '~/utils/projects';
import { buildMeta } from '~/utils/seo';

export function meta() {
  return buildMeta({
    title: 'Chess Tools',
    description: 'Play chess with friends, practice openings and evaluate positions.',
    path: '/chess',
  });
}

export default function ChessTools() {
  return (
    <ProjectDirectory title="Chess Tools" categories={CHESS_CATEGORIES}>
      <Link to="/projects">All projects →</Link>
    </ProjectDirectory>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
