import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as engine from '~/features/pokemon-fight/lib/cup-engine.client.js';
import { applyStep, calloutOf, EMPTY_FIELD, stepMs } from '~/features/pokemon-fight/lib/field';
import { BOTS, filterSpecies, PICKS, sampleSpecies, SQUADS, toggle } from '~/features/pokemon-fight/lib/setup';
import type { BotId, Question, Step } from '~/features/pokemon-fight/lib/types';
import { POOL } from '~/features/pokemon-cup/lib/pool';
import { RULES } from '~/features/pokemon-cup/lib/rules';

/** Plays a battle by counting through the choices, and checks the screen against the engine after each turn. */
async function playOut(bot: BotId, game: number, check: (q: Question, field: typeof EMPTY_FIELD) => void) {
  let field = EMPTY_FIELD;
  let n = game;
  const squad = Object.values(SQUADS)[game % 4];
  const result = await engine.fight({
    bot,
    squad,
    botSquad: Object.values(SQUADS)[(game + 1) % 4],
    seed: `9,8,7,${game}`,
    ask: async (q) => {
      field = q.steps.reduce(applyStep, field);
      if (q.phase === 'teampreview') return squad.slice(0, PICKS);
      check(q, field);
      n += 5;
      return q.choices[n % q.choices.length].index;
    },
  });
  return { result, field: result.steps.reduce(applyStep, field) };
}

describe('the vendored engine', () => {
  it('has the rules version, squads, species and bots that the pages show', () => {
    expect(engine.RULES).toEqual(RULES);
    expect(engine.TEAMS).toEqual(SQUADS);
    expect(engine.SPECIES).toEqual(POOL);
    expect(Object.keys(engine.BOTS).sort()).toEqual(BOTS.map((b) => b.value).sort());
  });

  it('has a picture for every species', () => {
    for (const species of engine.SPECIES)
      expect(
        existsSync(`public/images/pokemon-fight/${species.toLowerCase().replace(/[^a-z0-9]/g, '')}.png`),
        species,
      ).toBe(true);
  });

  it.each(BOTS.map((b) => b.value))('plays whole battles against %s, and the screen always agrees', async (bot) => {
    for (let game = 0; game < 8; game++) {
      const { result, field } = await playOut(bot, game, (q, shown) => {
        for (const [side, squad] of [q.mine, q.foe].entries()) {
          const active = squad.find((mon) => mon.active);
          expect([...shown.fainted[side]].sort()).toEqual(
            squad
              .filter((mon) => mon.fainted)
              .map((mon) => mon.species)
              .sort(),
          );
          if (!active) continue;
          expect(shown.active[side]!.species).toBe(active.species);
          // The log never rounds a hurt Pokémon up to 100%, but the bots' view does.
          expect([active.hpPct, Math.min(active.hpPct, 99)]).toContain(shown.active[side]!.hp);
          expect(shown.active[side]!.status).toBe(active.status ?? '');
        }
        expect(shown.turn).toBe(q.turn);
      });
      expect(field.fainted.map((list) => PICKS - list.length)).toEqual(result.left);
      expect(field.log.length).toBeGreaterThan(10);
      for (const { text } of field.log)
        if (/effective|critical/i.test(text)) expect(calloutOf({ k: 'say', x: text })).toBeTruthy();
      for (const { text } of field.log) expect(text).not.toMatch(/undefined|null|NaN/);
    }
  });
});

it('says what happened to a hit over the target, without taking time or the message', () => {
  const steps: Step[] = [
    { k: 'in', s: 1, p: 'Arcanine', hp: 100, st: '', x: 'Arcanine, go!' },
    { k: 'move', s: 0, x: 'Lapras used Surf!' },
    { k: 'say', s: 1, x: "It's super effective!" },
    { k: 'say', s: 1, x: 'A critical hit!' },
    { k: 'hp', s: 1, hp: 20, st: '' },
  ];
  const hit = steps.reduce(applyStep, EMPTY_FIELD);
  expect(hit.callouts).toEqual([
    { side: 1, text: 'Super effective!' },
    { side: 1, text: 'Critical hit!' },
  ]);
  expect(hit.message).toBe('Lapras used Surf!');
  expect(hit.messageId).toBe(2); // so the hit does not type the message again
  expect(hit.log.map((line) => line.text)).toContain("It's super effective!");
  expect(steps.map(stepMs).map((ms) => ms > 0)).toEqual([true, true, false, false, true]);
  expect(applyStep(hit, { k: 'move', s: 1, x: 'Arcanine used Crunch!' }).callouts).toEqual([]);
  const fainted = applyStep(hit, { k: 'faint', s: 1, x: 'Arcanine fainted!' });
  expect(fainted.active[1]?.hp).toBe(0);
  expect(fainted.active[1]?.gone).toBe(true);
  expect(fainted.callouts).toEqual([]);
});

it('a full list takes no more, but gives one back', () => {
  expect(toggle(['a', 'b'], 'c', 2)).toEqual(['a', 'b']);
  expect(toggle(['a', 'b'], 'a', 2)).toEqual(['b']);
  expect(toggle(['a'], 'c', 2)).toEqual(['a', 'c']);
});

it('filters species case-insensitively and samples unique species', () => {
  expect(filterSpecies(['Mr. Mime', 'Raichu', 'Lapras'], '  mime ')).toEqual(['Mr. Mime']);
  expect(filterSpecies(['Mr. Mime', 'Raichu'], '')).toEqual(['Mr. Mime', 'Raichu']);
  const sampled = sampleSpecies(POOL, 6, () => 0.25);
  expect(sampled).toHaveLength(6);
  expect(new Set(sampled).size).toBe(6);
});
