import { useEffect, useRef, useState } from 'react';
import { applyStep, EMPTY_FIELD, STEP_MS, type Field } from '../lib/field';
import { randomSeed, randomSquad } from '../lib/setup';
import type { Answer, BotId, CupEngine, FightResult, Question, Step } from '../lib/types';

export interface FightSettings {
  bot: BotId;
  squad: string[];
}
export interface FightState {
  /** `choose` waits for the person; `playing` shows what happened. */
  stage: 'setup' | 'loading' | 'pick' | 'choose' | 'playing' | 'over' | 'failed';
  question: Question | null;
  field: Field;
  result: FightResult | null;
}
const IDLE: FightState = { stage: 'setup', question: null, field: EMPTY_FIELD, result: null };

const loadEngine = (): Promise<CupEngine> => import('../lib/cupEngine.client.js');

/** One battle: the engine waits on it for answers, and it can be stopped at any time. */
class Run {
  stopped = false;
  private skipping = false;
  private wake: (() => void) | null = null;
  private reply: { resolve: (answer: Answer) => void; reject: (reason: Error) => void } | null = null;

  /** Resolves with the person's next answer. */
  answer() {
    return new Promise<Answer>((resolve, reject) => {
      if (this.stopped) reject(new Error('stopped'));
      else this.reply = { resolve, reject };
    });
  }
  choose(answer: Answer) {
    this.reply?.resolve(answer);
    this.reply = null;
  }
  async pause(ms: number) {
    if (!this.skipping && ms) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.wake = null;
    }
    if (this.stopped) throw new Error('stopped');
  }
  skip() {
    this.skipping = true;
    this.wake?.();
  }
  played() {
    this.skipping = false;
  }
  stop() {
    this.stopped = true;
    this.reply?.reject(new Error('stopped'));
    this.wake?.();
  }
}

/** A battle against a house bot. The whole battle runs in the browser. */
export function useFight() {
  const [state, setState] = useState(IDLE);
  const current = useRef<Run | null>(null);

  // Fetch the engine while the person chooses a squad, and stop the battle on the way out.
  useEffect(() => {
    loadEngine().catch(() => {}); // start() reports a failure
    return () => current.current?.stop();
  }, []);

  const play = async ({ bot, squad }: FightSettings, run: Run) => {
    const update = (change: Partial<FightState>) => {
      if (!run.stopped) setState((old) => ({ ...old, ...change }));
    };
    let field = EMPTY_FIELD;
    const show = async (steps: Step[]) => {
      for (const step of steps) {
        field = applyStep(field, step);
        update({ field });
        await run.pause(STEP_MS[step.k]);
      }
      run.played();
    };
    try {
      const engine = await loadEngine();
      const result = await engine.fight({
        bot,
        squad,
        botSquad: randomSquad(),
        seed: randomSeed(),
        ask: async (question) => {
          await show(question.steps);
          update({ stage: question.phase === 'teampreview' ? 'pick' : 'choose', question });
          const answer = await run.answer();
          update({ stage: 'playing' });
          return answer;
        },
      });
      await show(result.steps);
      update({ stage: 'over', result });
    } catch (error) {
      if (run.stopped) return;
      console.error('The battle stopped:', error);
      update({ stage: 'failed' });
    }
  };

  const begin = (settings: FightSettings) => {
    current.current?.stop();
    const run = new Run();
    current.current = run;
    setState({ ...IDLE, stage: 'loading' });
    void play(settings, run);
  };

  return {
    ...state,
    start: begin,
    choose: (answer: Answer) => current.current?.choose(answer),
    skip: () => current.current?.skip(),
    leave: () => {
      current.current?.stop();
      setState(IDLE);
    },
  };
}
