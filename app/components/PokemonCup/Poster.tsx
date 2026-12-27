import { getImageUrl } from '~/utils/cdn';
import { POOL } from '~/utils/pokemonCup/pool';

const SAMPLE_SQUAD = ['Arcanine', 'Pidgeot', 'Blastoise', 'Raichu', 'Pinsir', 'Nidoqueen'] as const;
const BENCHED = new Set<string>(['Pidgeot', 'Nidoqueen']);

interface PosterProps {
  repo: string;
}

function spriteUrl(species: string) {
  const file = species.toLowerCase().replace(/[^a-z0-9]/g, '');
  return getImageUrl(`PokemonFight/${file}.png`);
}

function StepHeading({ num, children }: { num: number; children: string }) {
  return (
    <h2 className="m-0 mb-2 flex items-center gap-2 text-lg leading-tight font-extrabold tracking-tight uppercase">
      <span className="grid size-7 shrink-0 place-items-center bg-black text-base font-extrabold text-white">
        {num}
      </span>
      {children}
    </h2>
  );
}

function SquadStrip({ dimBenched = false }: { dimBenched?: boolean }) {
  return (
    <div className="mt-3 grid grid-cols-6 divide-x-2 divide-black border-2 border-black bg-white">
      {SAMPLE_SQUAD.map((species) => {
        const out = dimBenched && BENCHED.has(species);
        return (
          <div
            key={species}
            className={`flex aspect-square items-center justify-center p-0.5 ${out ? 'bg-neutral-200 opacity-45' : ''}`}
          >
            <img
              src={spriteUrl(species)}
              alt={species}
              width={56}
              height={56}
              className="m-0 size-full object-contain [image-rendering:pixelated]"
            />
          </div>
        );
      })}
    </div>
  );
}

/** Interactive HTML poster for /pokemon-cup with clickable links to the pool and full rules. */
export default function Poster({ repo }: PosterProps) {
  return (
    <article className="border-4 border-black bg-white text-black">
      <header className="bg-black px-4 py-4 text-white sm:px-5 sm:py-5">
        <h1 className="m-0 text-3xl leading-[0.95] font-extrabold tracking-tighter uppercase sm:text-[3.35rem]">
          Pokémon Cup 2k27
        </h1>
      </header>

      <div className="grid grid-cols-2 border-t-4 border-black sm:grid-cols-[1.25fr_1fr_1fr_1.15fr]">
        <div className="border-r-2 border-b-2 border-black px-3 py-2.5 text-xs leading-tight font-semibold sm:border-b-0">
          <span className="block text-2xl leading-none font-extrabold tracking-tighter sm:text-[1.75rem]">64</span>
          <span className="mt-1 block">Pokémon in the pool</span>
        </div>
        <div className="border-b-2 border-black px-3 py-2.5 text-xs leading-tight font-semibold sm:border-r-2 sm:border-b-0">
          <span className="block text-2xl leading-none font-extrabold tracking-tighter sm:text-[1.75rem]">6</span>
          <span className="mt-1 block">in your squad</span>
        </div>
        <div className="border-r-2 border-black px-3 py-2.5 text-xs leading-tight font-semibold">
          <span className="block text-2xl leading-none font-extrabold tracking-tighter sm:text-[1.75rem]">4</span>
          <span className="mt-1 block">picked per battle</span>
        </div>
        <div className="bg-black px-3 py-2.5 text-xs leading-tight font-semibold text-white">
          <span className="block text-2xl leading-none font-extrabold tracking-tighter sm:text-[1.75rem]">Feb 14</span>
          <span className="mt-1 block">last day to enter</span>
        </div>
      </div>

      <div className="grid border-t-4 border-black sm:grid-cols-2">
        <section className="flex flex-col justify-between p-4 sm:p-5">
          <div>
            <StepHeading num={1}>Build a squad</StepHeading>
            <p className="m-0 text-sm leading-snug">
              Choose six different Pokémon. You set every move, item, ability and stat spread.
            </p>
            <div className="mt-3 grid grid-cols-[68px_1fr] items-center border-2 border-black">
              <div className="flex h-full min-h-[68px] items-center justify-center border-r-2 border-black p-1">
                <img
                  src={spriteUrl('Raichu')}
                  alt="Raichu"
                  width={56}
                  height={56}
                  className="m-0 size-14 object-contain [image-rendering:pixelated]"
                />
              </div>
              <div className="px-2.5 py-2 text-xs leading-snug">
                <div className="font-extrabold uppercase">Raichu @ Magnet</div>
                <div>Static · Timid</div>
                <div>Thunderbolt, Thunder Wave, Toxic, Brick Break</div>
              </div>
            </div>
          </div>
          <SquadStrip />
        </section>

        <section className="flex flex-col justify-between border-t-4 border-black p-4 sm:border-t-0 sm:border-l-4 sm:p-5">
          <div>
            <StepHeading num={2}>Write a bot</StepHeading>
            <p className="m-0 text-sm leading-snug">
              Your bot sees all six opponents, secretly picks four and a lead, then chooses a move or switch each turn.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs font-bold">
              <span className="border-2 border-black bg-black px-2 py-1 text-white">Thunderbolt</span>
              <span className="border-2 border-black px-2 py-1">Thunder Wave</span>
              <span className="border-2 border-black px-2 py-1">Toxic</span>
              <span className="border-2 border-black px-2 py-1">Brick Break</span>
              <span className="col-span-2 border-2 border-black px-2 py-1">
                Switch to Arcanine, Blastoise or Pinsir
              </span>
            </div>
          </div>
          <SquadStrip dimBenched />
        </section>
      </div>

      <section className="border-t-4 border-black p-4 sm:p-5">
        <StepHeading num={3}>Win the battle</StepHeading>
        <p className="m-0 text-sm leading-snug">
          Gen 3 singles at level 100. Knock out all four opponents. Picks, moves and items stay hidden until shown.
        </p>
      </section>

      <a
        href={`${repo}/blob/main/docs/species-pool.md`}
        className="group block border-t-4 border-black bg-white p-4 text-black no-underline hover:bg-neutral-100 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-lg leading-tight font-extrabold tracking-tight uppercase">The pool</h2>
          <span className="border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-black uppercase group-hover:bg-black group-hover:text-white">
            Species pool →
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-8 border-2 border-black bg-white sm:grid-cols-16">
          {POOL.map((species) => (
            <img
              key={species}
              src={spriteUrl(species)}
              alt={species}
              width={40}
              height={40}
              loading="lazy"
              className="m-0 aspect-square w-full object-contain [image-rendering:pixelated]"
            />
          ))}
        </div>
      </a>

      <section className="border-t-4 border-black p-4 sm:p-5">
        <h2 className="m-0 mb-1.5 text-lg leading-tight font-extrabold tracking-tight uppercase">
          AI model calls per game
        </h2>
        <p className="m-0 text-sm leading-snug">Pick Anthropic, OpenAI or Google for each large or small call.</p>
        <div className="mt-2.5 grid grid-cols-3 divide-x-2 divide-black border-2 border-black text-xs leading-snug">
          <div className="p-2.5">
            <span className="block text-2xl leading-none font-extrabold tracking-tighter">1</span>
            <h3 className="m-0 mt-1 text-xs font-extrabold uppercase">Large</h3>
            <p className="m-0 mt-0.5">Claude Sonnet, GPT Sol or Gemini Helium</p>
          </div>
          <div className="p-2.5">
            <span className="block text-2xl leading-none font-extrabold tracking-tighter">3</span>
            <h3 className="m-0 mt-1 text-xs font-extrabold uppercase">Small</h3>
            <p className="m-0 mt-0.5">Claude Haiku, GPT Luna or Gemini Flash-Lite</p>
          </div>
          <div className="p-2.5">
            <span className="block text-2xl leading-none font-extrabold tracking-tighter">5</span>
            <h3 className="m-0 mt-1 text-xs font-extrabold uppercase">Jev</h3>
          </div>
        </div>
      </section>

      <a
        href={`${repo}/blob/main/RULES.md`}
        className="group block border-t-4 border-black bg-white p-4 text-black no-underline hover:bg-neutral-100 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-lg leading-tight font-extrabold tracking-tight uppercase">Good to know</h2>
          <span className="border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-black uppercase group-hover:bg-black group-hover:text-white">
            Full rules →
          </span>
        </div>
        <ul className="m-0 mt-2 list-none space-y-1 p-0 text-sm leading-snug">
          <li>
            <strong className="font-extrabold">Gen 3 rules:</strong> no Fairy type; physical or special by type.
          </li>
          <li>
            <strong className="font-extrabold">Item clause:</strong> no duplicate items in a squad.
          </li>
        </ul>
      </a>
    </article>
  );
}
