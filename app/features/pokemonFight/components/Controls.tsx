import type { MoveChoice, Question, SwitchChoice } from '../lib/types';
import Sprite from './Sprite';

const TILE =
  'font-neo min-h-14 w-full border-2 border-black bg-white p-2 text-left tracking-normal text-black normal-case ' +
  'not-disabled:hover:bg-black not-disabled:hover:text-white disabled:opacity-50';

function MoveTile({ move, disabled, onClick }: { move: MoveChoice; disabled: boolean; onClick: () => void }) {
  const facts = [
    move.element,
    ...(move.power ? [`${move.power} power`] : []),
    ...(move.accuracy ? [`${move.accuracy}%`] : []),
    ...(move.pp === null ? [] : [`${move.pp} PP`]),
  ];
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={TILE}>
      <span className="flex items-baseline justify-between gap-2 text-sm font-bold">
        {move.name}
        {move.effect !== null && move.effect !== 1 && <span className="text-xs">×{move.effect}</span>}
      </span>
      <span className="mt-0.5 block text-xs font-medium">{facts.join(' · ')}</span>
      {!move.power && <span className="mt-0.5 block text-xs font-medium">{move.about}</span>}
    </button>
  );
}

interface ControlsProps {
  question: Question;
  disabled: boolean;
  onChoose: (index: number) => void;
}

export default function Controls({ question, disabled, onChoose }: ControlsProps) {
  const moves = question.choices.filter((c): c is MoveChoice => c.type === 'move');
  const switches = question.choices.filter((c): c is SwitchChoice => c.type === 'switch');
  return (
    <div className="space-y-3">
      {moves.length > 0 && (
        <div role="group" aria-label="Moves" className="grid grid-cols-2 gap-2">
          {moves.map((move) => (
            <MoveTile key={move.index} move={move} disabled={disabled} onClick={() => onChoose(move.index)} />
          ))}
        </div>
      )}
      {switches.length > 0 && (
        <div role="group" aria-label="Switch">
          <h2 className="font-neo m-0 mb-1 p-0 text-xs font-extrabold tracking-wider uppercase">
            {question.phase === 'switch' ? 'Choose the next Pokémon' : 'Switch'}
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {switches.map((choice) => {
              const mon = question.mine.find((m) => m.species === choice.species)!;
              return (
                <button
                  key={choice.index}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChoose(choice.index)}
                  className="font-neo flex min-w-0 flex-col items-center border-2 border-black bg-white p-1 text-xs font-bold tracking-normal text-black normal-case not-disabled:hover:bg-neutral-200 disabled:opacity-50"
                >
                  <Sprite species={mon.species} className="w-12" />
                  <span className="w-full truncate text-center">{mon.species}</span>
                  <span className="font-medium">
                    {mon.hpPct}%{mon.status && ` · ${mon.status.toUpperCase()}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
