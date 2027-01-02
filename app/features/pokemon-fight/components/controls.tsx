import { useState } from 'react';
import type { FoeMon, MoveChoice, Question, SwitchChoice } from '../lib/types';
import Sprite from './sprite';
import Tag from './tag';

const TABS = ['Moves', 'Switch', 'Info'] as const;
const KNOWN_MOVES = 4;

function MoveTile({ move, disabled, onClick }: { move: MoveChoice; disabled: boolean; onClick: () => void }) {
  const misses = move.accuracy !== null && move.accuracy < 100;
  // Pure ASCII separator: the subset Emerald pixel font lacks a middle dot glyph.
  const facts = [
    move.damage !== null ? `About ${move.damage}%` : move.effect === 0 ? 'No effect' : move.about.replace(/\.$/, ''),
    ...(misses ? [`hits ${move.accuracy}%`] : []),
  ];
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="pf-choice pf-move">
      <span className="flex w-full items-center justify-between gap-1">
        <span>{move.name}</span>
        {move.effect !== null && move.effect !== 1 && (
          <span className={move.effect >= 2 ? 'pf-tag' : 'pf-note'}>x{move.effect}</span>
        )}
      </span>
      <span className="flex w-full items-center justify-between gap-1">
        <Tag tone={move.element}>{move.element}</Tag>
        {move.pp !== null && <span className="pf-note">{move.pp} PP</span>}
      </span>
      <span className="pf-note">{facts.join(', ')}</span>
    </button>
  );
}

const threatText = ({ threat }: SwitchChoice) => {
  if (!threat) return 'No attacks seen';
  return threat.damage ? `${threat.move} does about ${threat.damage}%` : `Unhurt by ${threat.move}`;
};

const movesText = ({ moves }: FoeMon) => {
  const hidden = KNOWN_MOVES - moves.length;
  return [...moves, ...(hidden > 0 ? [`${hidden} unknown`] : [])].join(', ');
};

function foeText(mon: FoeMon, fainted: boolean) {
  if (mon.brought === false) return 'Not picked';
  if (fainted) return 'Fainted';
  return mon.brought ? `${mon.hpPct}% (${movesText(mon)})` : 'Not seen';
}

function Info({ question, weather, fainted }: { question: Question; weather: string; fainted: string[] }) {
  const active = question.foe.find((mon) => mon.active);
  const own = question.mine.find((mon) => mon.active);
  const known = (value: string | null) => (value === null ? 'Unknown' : value || 'None');
  const first = { you: 'You', foe: active?.species ?? '' };
  type InfoRow = readonly [string, string, string];
  const activeRows: InfoRow[] = active
    ? [
        ['foe-moves', active.species, movesText(active)],
        ['foe-ability', 'Ability', known(active.ability)],
        ['foe-item', 'Item', known(active.item)],
        ['faster', 'Moves first', question.faster ? first[question.faster] : 'Unknown'],
      ]
    : [];
  const foeRows: InfoRow[] = [
    ...activeRows,
    ['weather', 'Weather', weather || 'None'],
    ...question.foe
      .filter((mon) => mon !== active)
      .map((mon): InfoRow => [`foe-${mon.species}`, mon.species, foeText(mon, fainted.includes(mon.species))]),
  ];
  const ownRows: InfoRow[] = own
    ? [
        ['own-species', 'Your active', `${own.species} (${own.types.join(' / ')})`],
        ['own-ability', 'Your ability', own.ability],
        ['own-item', 'Your item', own.item || 'None'],
      ]
    : [];
  return (
    <dl className="m-0 space-y-2">
      {foeRows.map(([id, term, value]) => (
        <div key={id} className="flex justify-between gap-4 border-b-2 border-dotted border-neutral-400 pb-1.5">
          <dt className="pf-note shrink-0">{term}</dt>
          <dd className="m-0 text-right">{value}</dd>
        </div>
      ))}
      {ownRows.length > 0 && (
        <div className="space-y-2 border-t-2 border-black pt-2">
          {ownRows.map(([id, term, value]) => (
            <div key={id} className="flex justify-between gap-4 border-b-2 border-dotted border-neutral-400 pb-1.5">
              <dt className="pf-note shrink-0">{term}</dt>
              <dd className="m-0 text-right">{value}</dd>
            </div>
          ))}
        </div>
      )}
    </dl>
  );
}

interface ControlsProps {
  question: Question;
  weather: string;
  /** The opponent's fainted Pokémon. */
  fainted: string[];
  /** Currently displayed friendly species on the field, to avoid showing stale moves mid-switch. */
  activeSpecies: string | null;
  disabled: boolean;
  onChoose: (index: number) => void;
}

export default function Controls({ question, weather, fainted, activeSpecies, disabled, onChoose }: ControlsProps) {
  const [picked, setTab] = useState<(typeof TABS)[number]>('Moves');
  const moves = question.choices.filter((c): c is MoveChoice => c.type === 'move');
  const switches = question.choices.filter((c): c is SwitchChoice => c.type === 'switch');
  const ownActive = question.mine.find((mon) => mon.active)?.species ?? null;
  const switchingIn = disabled && activeSpecies !== null && activeSpecies !== ownActive;
  // After a faint there is only a switch to choose.
  const tab = picked === 'Moves' && question.phase === 'switch' ? 'Switch' : picked;
  const choose = (index: number) => {
    setTab('Moves');
    onChoose(index);
  };
  return (
    <>
      <div className="pf-tabs" role="tablist" aria-label="Battle">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={name === tab} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="pf-panel" role="tabpanel" aria-label={tab}>
        {tab === 'Moves' &&
          (switchingIn ? (
            <p className="pf-note m-0 py-6 text-center">Switching to {activeSpecies}...</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {moves.map((move) => (
                <MoveTile key={move.index} move={move} disabled={disabled} onClick={() => choose(move.index)} />
              ))}
            </div>
          ))}
        {tab === 'Switch' && (
          <div className="grid gap-2">
            {switches.length === 0 && <p className="m-0 text-base leading-4">No Pokémon can switch in.</p>}
            {switches.map((choice) => {
              const mon = question.mine.find((own) => own.species === choice.species)!;
              return (
                <button
                  key={choice.index}
                  type="button"
                  disabled={disabled}
                  onClick={() => choose(choice.index)}
                  className="pf-choice pf-switch"
                >
                  <Sprite species={mon.species} className="w-10 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1">
                      {mon.species}
                      {mon.types.map((type) => (
                        <Tag key={type} tone={type}>
                          {type}
                        </Tag>
                      ))}
                    </span>
                    <span className="pf-note mt-1 block">{threatText(choice)}</span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    {mon.hpPct}%{mon.status && <Tag tone={mon.status} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {tab === 'Info' && <Info question={question} weather={weather} fainted={fainted} />}
      </div>
    </>
  );
}
