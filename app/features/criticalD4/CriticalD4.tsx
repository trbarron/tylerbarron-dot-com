import { useEffect, useRef, useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { useWindowEvent } from '~/hooks/useWindowEvent';
import Die from './Die';
import { replay, type View } from './replay';
import { critRate, frameMs, isCrit, rollDie, valueOfFace } from './model';

const label = 'text-xs font-bold tracking-wider uppercase';
const initial = { rolls: 0, crits: 0, face: 3, view: null as View | null };

function useDie() {
  const [result, setResult] = useState(initial);
  const [motion, setMotion] = useState<View | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function roll() {
    const { face, poses } = rollDie();
    const viewAt = replay(face, poses);
    const finish = () => {
      setMotion(null);
      setResult({
        rolls: result.rolls + 1,
        crits: result.crits + Number(isCrit(face)),
        face,
        view: viewAt(poses.length - 1),
      });
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    const start = performance.now();
    function animate() {
      const step = Math.floor((performance.now() - start) / frameMs);
      if (step >= poses.length - 1) {
        finish();
        return;
      }
      setMotion(viewAt(step));
      frame.current = requestAnimationFrame(animate);
    }
    animate();
  }

  return { ...result, motion, roll };
}

export default function CriticalD4() {
  const { rolls, crits, face, view, motion, roll } = useDie();
  const rolling = motion !== null;
  const rate = critRate(crits, rolls);
  const percent = rate === null ? '—' : (rate * 100).toFixed(2) + '%';

  useWindowEvent('keydown', (event) => {
    if (event.code !== 'Space' && event.key !== ' ') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Focused controls handle Space themselves, including the Roll button.
    if (event.target !== document.body && event.target !== document.documentElement) return;
    event.preventDefault();
    if (!event.repeat && !rolling) roll();
  });

  return (
    <div className="not-prose">
      <Panel className="grid sm:grid-cols-[2fr_3fr]">
        <div className="flex flex-col items-center justify-center border-b-2 border-black bg-neutral-100 p-4 sm:border-r-2 sm:border-b-0">
          <div className="size-40 sm:size-52">
            <Die view={motion ?? view} />
          </div>
          <div className="h-6 text-base font-extrabold tracking-wider uppercase" role="status">
            {rolling ? 'Rolling…' : rolls > 0 && `${valueOfFace(face)}${isCrit(face) ? ' · Crit' : ''}`}
          </div>
        </div>
        <div className="flex flex-col justify-center gap-5 p-4 sm:p-6">
          <dl className="grid grid-cols-2 gap-4 tabular-nums">
            <div className="col-span-2">
              <dt className={label}>Crit rate</dt>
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
          <Button variant="primary" aria-keyshortcuts="Space" disabled={rolling} onClick={roll}>
            Roll
          </Button>
        </div>
      </Panel>
    </div>
  );
}
