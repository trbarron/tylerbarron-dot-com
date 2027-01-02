import { Loading } from '~/components/spinner';
import { lazy, Suspense } from 'react';

const PizzaScoringMap = lazy(() => import('~/features/pizza-rating/components/pizza-scoring-map'));
import { buildMeta } from '~/utils/seo';
import Page from '~/components/page';

export function meta() {
  return buildMeta({
    title: 'Pizza Ratings',
    description:
      'Check your town’s Pizza Score: where Domino’s rates poorly, the local pizza is strong. A map of 5,700 US Domino’s ratings.',
    path: '/pizza-rating',
  });
}

const PizzaRating = () => {
  return (
    <Page>
      <section className="article">
        <article className="article-card">
          <header className="article-header">
            <h1 className="article-title">Pizza Ratings</h1>
          </header>
          <div className="prose">
            <Suspense
              fallback={<Loading className="mt-4 w-full border-4 border-black bg-white p-8">Loading map…</Loading>}
            >
              <PizzaScoringMap />
            </Suspense>
          </div>
        </article>
      </section>
    </Page>
  );
};

export default PizzaRating;
