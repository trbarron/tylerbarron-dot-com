const setSetup = getImageUrl('set/set-setup.jpg');
const setAnswers = getImageUrl('set/set-answers.jpg');
const setBoard = getImageUrl('set/set-board.jpg');
import { buildMeta } from '~/utils/seo';

export function meta() {
  return buildMeta({
    title: 'Set',
    description: 'An exploration of the card game Set.',
    path: '/set',
  });
}

import { getImageUrl } from '~/utils/cdn';
import ArticlePhoto from '~/components/article-photo';
import Page from '~/components/page';

const Set = () => {
  const photos = [
    { src: setBoard, alt: 'Set Board', caption: 'An example Set Board' },
    {
      src: setAnswers,
      alt: 'Set Answers',
      caption: 'Examples of sets using the above board',
    },
    { src: setSetup, alt: 'Set Setup', caption: 'Hardware setup' },
  ];

  return (
    <Page background="black">
      <section className="article">
        <article className="article-card">
          <header className="article-header">
            <h1 className="article-title">Set</h1>
          </header>
          <div className="prose">
            <section className="subarticle prose">
              <div className="overflow-hidden bg-white break-words">
                <p>
                  During quarantine, I found myself playing a lot of Set — a card game where you try to find sets of
                  three cards that fit certain constraints.
                </p>

                <ArticlePhoto photos={photos} index={0} layout="narrow" />

                <p>
                  A set is three cards where each individual feature (color, shape, number, and shading) is either all
                  the same or all different. Here are some examples:
                </p>

                <ArticlePhoto photos={photos} index={1} layout="narrow" />

                <p>
                  Naturally, this had to be automated. My friends were running a "casual distanced hackathon," and I
                  chose this as my project. Here's the hardware setup I used:
                </p>

                <ArticlePhoto photos={photos} index={2} layout="narrow" />

                <p>
                  Using the Kinect as an RGB camera, I was able to capture images and process them in OpenCV and Python.
                  The program looks at an image of the board, labels the cards, finds sets, and reports them with a
                  refresh rate of 0.25s on low powered laptop.
                </p>

                <p>Here's a demo:</p>

                <div className="relative mx-auto my-5 h-0 max-w-[80%] overflow-hidden pb-[56.25%]">
                  <iframe
                    src="https://www.youtube.com/embed/U1rkMZI7B4M"
                    className="absolute top-0 left-0 h-full w-full"
                    allow="autoplay; encrypted-media"
                    allowFullScreen
                    title="Demoing the product"
                  ></iframe>
                </div>
                <p className="mt-2.5 text-center text-sm text-gray-600">Demoing the product</p>

                <p>
                  I was very happy with what I was able to create in one weekend and ended up taking first in the
                  hackathon.
                </p>
              </div>
            </section>
          </div>
        </article>
      </section>
    </Page>
  );
};

export default Set;

export { cachedPageHeaders as headers } from '~/utils/cache';
