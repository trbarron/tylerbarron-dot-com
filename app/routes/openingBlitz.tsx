import type { ClientLoaderFunctionArgs, LinksFunction, ShouldRevalidateFunctionArgs } from 'react-router';
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';
import OpeningBlitzApp from '~/features/openingBlitz/components/OpeningBlitzApp';
import { buildMeta } from '~/utils/seo';

import chessgroundBase from '../styles/chessground.base.css?url';
import chessgroundBrown from '../styles/chessground.brown.css?url';
import chessgroundCburnett from '../styles/chessground.cburnett.css?url';

// Like Marginal Maia Mentor, this page's document is allowed eval so Maia's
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
    title: 'Opening Blitz',
    description:
      'Drill your opening repertoire against a five-second clock. Practice replies as often as players at your rating play them in Lichess blitz.',
    path: '/opening-blitz',
  });
}

export default function OpeningBlitz() {
  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto flex w-full max-w-5xl flex-grow flex-col gap-4 p-4">
        <OpeningBlitzApp />
      </main>
      <Footer />
    </div>
  );
}
