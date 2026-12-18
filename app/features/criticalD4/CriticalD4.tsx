import { useEffect, useRef, useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import Die from './Die';
import { critChance, isCrit, rollDie, valueOfFace } from './model';

const label = 'text-xs font-bold tracking-wider uppercase';
const initial = { rolls: 0, crits: 0, face: 3 };

function useDie() {
  const [result, setResult] = useState(initial);
  const [spin, setSpin] = useState(0);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function roll() {
    const face = rollDie();
    const finish = () => {
      setSpin(0);
      setResult({ rolls: result.rolls + 1, crits: result.crits + Number(isCrit(face)), face });
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    setResult({ ...result, face });
    const start = performance.now();
    function animate() {
      const remaining = 1 - (performance.now() - start) / 540;
      if (remaining <= 0) {
        finish();
        return;
      }
      setSpin(2 * Math.PI * remaining ** 2);
      frame.current = requestAnimationFrame(animate);
    }
    animate();
  }

  return { ...result, spin, roll, reset: () => setResult(initial) };
}

export default function CriticalD4() {
  const { rolls, crits, face, spin, roll, reset } = useDie();
  const rolling = spin > 0;
  const chance = critChance(rolls);
  const percent = chance >= 0.99995 ? '>99.99%' : (chance * 100).toFixed(2) + '%';

  return (
    <div className="not-prose">
      <Panel className="grid sm:grid-cols-[2fr_3fr]">
        <div className="flex flex-col items-center justify-center border-b-2 border-black bg-neutral-100 p-4 sm:border-r-2 sm:border-b-0">
          <div className="size-40 sm:size-52">
            <Die face={face} spin={spin} />
          </div>
          <div className="h-6 text-base font-extrabold tracking-wider uppercase" role="status">
            {rolling ? 'Rolling…' : rolls > 0 && `${valueOfFace(face)} · ${isCrit(face) ? 'Crit' : 'Normal'}`}
          </div>
        </div>
        <div className="flex flex-col justify-center gap-5 p-4 sm:p-6">
          <dl className="grid grid-cols-2 gap-4 tabular-nums">
            <div className="col-span-2">
              <dt className={label}>Chance of at least one crit</dt>
              <dd className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">{percent}</dd>
            </div>
            <div>
              <dt className={label}>Rolls</dt>
              <dd className="text-2xl font-bold">{rolls}</dd>
            </div>
            <div>
              <dt className={label}>Crits</dt>
              <dd className="text-2xl font-bold">{crits}</dd>
            </div>
          </dl>
          <div className="flex gap-2">
            <Button variant="primary" className="grow" disabled={rolling} onClick={roll}>
              Roll
            </Button>
            <Button disabled={rolling || !rolls} onClick={reset}>
              Reset
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
