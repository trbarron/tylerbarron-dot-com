import { useEffect, useRef, useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import Die from './Die';
import { critChance, isCrit, rollPool, valueOfFace } from './model';

const percent = (value: number) => (100 * value).toFixed(2) + '%';
const format = (n: number) => n.toLocaleString('en-US');
const label = 'text-xs font-bold tracking-wider uppercase';
const empty = { rolls: 0, hits: 0, last: null as ReturnType<typeof rollPool> | null };

// Slice large batches across frames so even 1,000 rolls of 100 dice can be stopped.
function useRolls(count: number) {
  const [history, setHistory] = useState(empty);
  const [remaining, setRemaining] = useState(0);
  const [spin, setSpin] = useState(0);
  const [landing, setLanding] = useState<number | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function reset() {
    cancelAnimationFrame(frame.current);
    setHistory(empty);
    setRemaining(0);
    setSpin(0);
    setLanding(null);
  }
  function roll(times: number) {
    let { rolls, hits, last } = history;
    let left = times;
    const animate = times === 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    setRemaining(left);
    function next() {
      const now = performance.now();
      const t = animate ? Math.min(1, (now - start) / 540) : 1;
      setSpin(2 * Math.PI * (1 - t) ** 2);
      while (left > 0 && performance.now() - now < 10) {
        last = rollPool(count);
        if (animate) setLanding(last.faces.find(isCrit) ?? last.faces[0]);
        rolls++;
        if (last.crits) hits++;
        left--;
      }

      if (t >= 1) {
        setLanding(null);
        setHistory({ rolls, hits, last });
        setRemaining(left);
      }
      if (left > 0 || t < 1) frame.current = requestAnimationFrame(next);
    }
    frame.current = requestAnimationFrame(next);
  }
  return { history, remaining, spin, landing, reset, roll };
}

export default function CriticalD4() {
  const [size, setSize] = useState('1');
  const count = Number(size);
  const valid = Number.isInteger(count) && count >= 1 && count <= 100;
  const {
    history: { rolls, hits, last },
    remaining,
    spin,
    landing,
    reset,
    roll,
  } = useRolls(count);
  function change(next: string) {
    setSize(next);
    reset();
  }
  const featured = landing ?? last?.faces.find(isCrit) ?? last?.faces[0] ?? 3;
  return (
    <div className="not-prose my-7">
      <Panel title="Truncated tetrahedron" dark>
        <div className="grid sm:grid-cols-[2fr_3fr]">
          <div className="flex min-h-44 flex-col items-center justify-center gap-2 border-b-2 border-black bg-neutral-100 px-3 py-4 sm:min-h-80 sm:border-r-2 sm:border-b-0">
            {last || remaining ? (
              <>
                <div className="size-28 sm:size-48">
                  <Die face={featured} spin={spin} />
                </div>
                <div className={label}>
                  {remaining ? 'Rolling…' : isCrit(featured) ? 'Hexagon up · Crit' : 'Triangle up · Normal'}
                </div>
              </>
            ) : (
              <div className="flex w-full justify-evenly gap-3 sm:flex-col sm:items-center">
                {[3, 7].map((id) => (
                  <div key={id} className="text-center">
                    <div className="mx-auto size-28">
                      <Die face={id} />
                    </div>
                    <span className={label}>{isCrit(id) ? 'Crit' : 'Normal'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-col justify-center gap-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="dice-count" className={label}>
                Dice per roll
              </label>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  aria-label="Remove one die"
                  disabled={!valid || count === 1}
                  onClick={() => change(String(count - 1))}
                >
                  −
                </Button>
                <input
                  type="number"
                  min={1}
                  max={100}
                  id="dice-count"
                  value={size}
                  className="h-11 w-20 text-center"
                  onChange={(event) => change(event.target.value)}
                />
                <Button
                  size="sm"
                  aria-label="Add one die"
                  disabled={!valid || count === 100}
                  onClick={() => change(String(count + 1))}
                >
                  +
                </Button>
              </div>
            </div>
            {valid ? (
              <div>
                <div className={label}>Chance of at least one crit</div>
                <div className="mt-1 text-5xl font-extrabold tracking-tight tabular-nums">
                  {percent(critChance(count))}
                </div>
                <div className="mt-1 text-sm text-neutral-600">Estimate from 1 million simulated tosses</div>
              </div>
            ) : (
              <div role="alert">Enter a whole number from 1 to 100.</div>
            )}
            <div className="grid gap-2">
              <Button variant="primary" disabled={!valid || !!remaining} onClick={() => roll(1)}>
                Roll {valid ? count : ''}d4
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="grow" disabled={!valid || !!remaining} onClick={() => roll(1000)}>
                  Roll 1,000 times
                </Button>
                <Button size="sm" disabled={!remaining && !rolls} onClick={reset}>
                  Reset
                </Button>
              </div>
            </div>
          </div>
        </div>
        <div className="border-t-2 border-black px-4 py-3 text-sm" role="status">
          {remaining > 1 ? (
            <div>{format(remaining)} rolls left</div>
          ) : last ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <strong>
                  Last roll · {last.sum} total · {last.crits} {last.crits === 1 ? 'crit' : 'crits'}
                </strong>
                <span>
                  Rolls with a crit · {format(hits)} / {format(rolls)} ({percent(hits / rolls)})
                </span>
              </div>
              {count > 1 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {last.faces.map((id, i) => (
                    <span
                      key={i}
                      className={`flex size-8 items-center justify-center border-2 border-black font-mono font-bold ${isCrit(id) ? 'bg-black text-white' : ''}`}
                    >
                      {valueOfFace(id)}
                      {isCrit(id) && <span className="sr-only"> crit</span>}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div>A hexagon on top counts as a crit, whatever the number.</div>
          )}
        </div>
      </Panel>
    </div>
  );
}
