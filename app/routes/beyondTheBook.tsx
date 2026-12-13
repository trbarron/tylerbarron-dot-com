import type { ClientLoaderFunctionArgs, LinksFunction, ShouldRevalidateFunctionArgs } from 'react-router';
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';
import BeyondTheBookApp from '~/components/BeyondTheBook/BeyondTheBookApp';
import { buildMeta } from '~/utils/seo';

import chessgroundBase from '../styles/chessground.base.css?url';
import chessgroundBrown from '../styles/chessground.brown.css?url';
import chessgroundCburnett from '../styles/chessground.cburnett.css?url';

// Like Opening Blitz, this page's document is allowed eval so Maia's
// WebGPU build can run (~/utils/csp.server). A policy is fixed when a document
// loads, so client-side navigation here would keep the previous page's
// stricter one: the clientLoader turns every such navigation into a real page
// load. The empty server loader keeps it from running while hydrating, which
// would reload forever. See app/routes/maiaDrills.tsx.
export function loader() {
  return null;
}

export function clientLoader({ request }: ClientLoaderFunctionArgs) {
  window.location.assign(request.url);
  return new Promise<never>(() => {});
}

export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: chessgroundBase },
  { rel: 'stylesheet', href: chessgroundBrown },
  { rel: 'stylesheet', href: chessgroundCburnett },
];

export function meta() {
  return buildMeta({
    title: 'Beyond the Book',
    description:
      'Play five moves against Maia from where your opening preparation ends, then see which moves held up under Stockfish.',
    path: '/beyond-the-book',
  });
}

export default function BeyondTheBook() {
  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto flex w-full max-w-5xl flex-grow flex-col gap-4 p-4">
        <header className="border-4 border-black bg-black px-6 py-5 text-white">
          <h1 className="font-neo text-3xl leading-none font-extrabold tracking-tight uppercase md:text-4xl">
            Beyond the Book
          </h1>
          <p className="font-neo mt-2 text-sm text-white/80">
            Play five moves against Maia where your preparation ends.
          </p>
        </header>
        <BeyondTheBookApp />
      </main>
      <Footer />
    </div>
  );
}
