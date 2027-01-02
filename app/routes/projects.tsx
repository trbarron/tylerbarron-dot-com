import { Link } from 'react-router';
import ProjectDirectory from '~/components/project-directory';
import { PROJECT_CATEGORIES } from '~/utils/projects';
import { buildMeta } from '~/utils/seo';

export function meta() {
  return buildMeta({
    title: 'Projects',
    description: 'Tools, games, experiments and earlier projects by Tyler Barron.',
    path: '/projects',
  });
}

export default function Projects() {
  return (
    <ProjectDirectory title="Projects" categories={PROJECT_CATEGORIES}>
      <Link to="/writing">All writing →</Link>
    </ProjectDirectory>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
