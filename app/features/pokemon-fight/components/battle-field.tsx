import { useTyped } from '../hooks/use-typed';
import type { Act, Field, Fighter } from '../lib/field';
import { boostLabel } from '../lib/labels';
import { PICKS } from '../lib/setup';
import type { OwnMon } from '../lib/types';
import Sprite from './sprite';
import Tag from './tag';

type Who = 'you' | 'foe';

function NameBox({ who, fighter, fainted, hp }: { who: Who; fighter: Fighter; fainted: number; hp: string }) {
  const left = PICKS - fainted;
  const boosts = Object.entries(fighter.boosts).filter(([, n]) => n);
  return (
    <div className={`pf-box pf-box-${who}`}>
      <div className="pf-frame">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span>{fighter.species}</span>
            <span className="flex gap-[3px]" role="img" aria-label={`${left} left`}>
              {Array.from({ length: PICKS }, (_, i) => (
                <span key={i} className={`pf-ball ${i < left ? '' : 'pf-ball-out'}`} />
              ))}
            </span>
          </div>
          <div className="pf-hp">
            <span aria-hidden>HP</span>
            <svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden>
              {/* A new key for a new Pokémon: its bar starts at its HP, and does not slide there from the last one's. */}
              <rect key={fighter.species} width={fighter.hp} height={1} />
            </svg>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="flex flex-wrap gap-1">
              {fighter.status && <Tag tone={fighter.status} />}
              {fighter.substitute && <Tag>Sub</Tag>}
              {boosts.map(([stat, n]) => (
                <Tag key={stat}>{boostLabel(stat, n)}</Tag>
              ))}
            </span>
            <span className="shrink-0">{hp}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function OnField({ who, fighter, act }: { who: Who; fighter: Fighter; act: Act | null }) {
  // A new key restarts the animation, so two hits in a row both show.
  const move = act && (act.kind === 'hit' || act.kind === 'faint' ? `pf-${act.kind}` : `pf-${act.kind}-${who}`);
  return (
    <div className={`pf-fighter pf-fighter-${who} ${fighter.substitute ? 'pf-substitute' : ''}`}>
      <div key={act?.id ?? 'still'} className={`h-full w-full ${move ?? ''}`}>
        <Sprite species={fighter.species} flip={who === 'you'} className="h-full w-full" />
      </div>
    </div>
  );
}

function Message({ text, instant }: { text: string; instant: boolean }) {
  const typed = useTyped(text);
  return (
    <p>
      <span className="sr-only">{text}</span>
      <span aria-hidden>{instant ? text : typed}</span>
    </p>
  );
}

interface BattleFieldProps {
  field: Field;
  mine: OwnMon[];
  /** What the message box says in place of the last thing that happened. */
  prompt: string | null;
  /** Skip typewriter animation when the battle has already ended. */
  instant?: boolean;
  /** When set (during turn playback), tapping the field advances the turn immediately. */
  onAdvance?: () => void;
}

export default function BattleField({ field, mine, prompt, instant = false, onAdvance }: BattleFieldProps) {
  const [you, foe] = field.active;
  const actOn = (side: 0 | 1) => (field.act?.side === side ? field.act : null);
  const stays = (side: 0 | 1) => {
    const fighter = field.active[side];
    return fighter && (!fighter.gone || actOn(side)?.kind === 'faint') ? fighter : null;
  };
  // The log only has percentages, so the exact HP shows once a turn has played out.
  const mon = mine.find((own) => own.species === you?.species);
  const hp = mon && you && (mon.hpPct === you.hp ? mon.hp : Math.round((you.hp * mon.maxhp) / 100));
  const message = prompt ?? field.message;
  return (
    <>
      <div className="pf-field">
        <div className="pf-ground pf-ground-foe" />
        <div className="pf-ground pf-ground-you" />
        {stays(1) && <OnField who="foe" fighter={stays(1)!} act={actOn(1)} />}
        {stays(0) && <OnField who="you" fighter={stays(0)!} act={actOn(0)} />}
        {field.callouts.length > 0 && (
          <div className={`pf-callouts pf-callouts-${field.callouts[0].side ? 'foe' : 'you'}`}>
            {field.callouts.map(({ text }) => (
              <Tag key={text}>{text}</Tag>
            ))}
          </div>
        )}
        {foe && <NameBox who="foe" fighter={foe} fainted={field.fainted[1].length} hp={`${foe.hp}%`} />}
        {you && (
          <NameBox
            who="you"
            fighter={you}
            fainted={field.fainted[0].length}
            hp={mon ? `${hp}/${mon.maxhp}` : `${you.hp}%`}
          />
        )}
        {onAdvance && <button type="button" aria-label="Advance turn" onClick={onAdvance} className="pf-skip-hit" />}
      </div>
      <div className="pf-message" aria-live="polite">
        <Message key={prompt ?? field.messageId} text={message} instant={instant} />
      </div>
    </>
  );
}
