import type { LinksFunction } from 'react-router';
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';
import FightApp from '~/features/pokemonFight/components/FightApp';
import { buildMeta } from '~/utils/seo';

import fightStyles from '../styles/pokemon-fight.css?url';

export const links: LinksFunction = () => [{ rel: 'stylesheet', href: fightStyles }];

export function meta() {
  return buildMeta({
    title: 'Pokémon Cup: Fight a Bot',
    description: 'Play a Gen 3 Pokémon battle against one of the cup’s bots. Bring six, pick four.',
    path: '/pokemon-cup/fight',
    noIndex: true, // unlisted, like /pokemon-cup
  });
}

export default function PokemonFight() {
  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="font-neo mx-auto flex w-full max-w-4xl flex-grow flex-col gap-4 p-4 text-black">
        <h1 className="m-0 border-4 border-black bg-white p-4 text-2xl font-extrabold tracking-tight uppercase sm:text-3xl">
          Fight a bot
        </h1>
        <FightApp />
      </main>
      <Footer />
    </div>
  );
}
