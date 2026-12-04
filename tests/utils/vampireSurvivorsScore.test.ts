import { describe, expect, it } from 'vitest';
import { parseRecorderScore, parseRlEntry } from '~/utils/vampireSurvivors/leaderboard.server';

describe('parseRecorderScore', () => {
  const score = { name: 'Josh', time: 900, level: 23, kills: 3656 };

  it('accepts a score without a seed and stores the seed as null', () => {
    expect(parseRecorderScore(score)).toEqual({ ...score, seed: null });
    expect(parseRecorderScore({ ...score, seed: null })).toEqual({ ...score, seed: null });
  });

  it('keeps a valid seed', () => {
    expect(parseRecorderScore({ ...score, seed: 81101 })).toEqual({ ...score, seed: 81101 });
  });

  it('rejects an invalid seed', () => {
    for (const seed of [0, -1, 1.5, '81101', 2147483647]) {
      expect(parseRecorderScore({ ...score, seed })).toBeNull();
    }
  });
});

describe('parseRlEntry', () => {
  const entry = {
    name: 'rl-ppo-direct-v2-u400',
    seed: 411016,
    time: 812,
    level: 14,
    kills: 2210,
    run: 'ppo-direct:v2',
  };

  it('reads an RL run entry as an RL score with its mode', () => {
    expect(parseRlEntry(JSON.stringify({ ...entry, mode: 'RL · Rust simulator' }))).toEqual({
      name: 'rl-ppo-direct-v2-u400',
      seed: 411016,
      time: 812,
      level: 14,
      kills: 2210,
      kind: 'rl',
      mode: 'RL · Rust simulator',
    });
    expect(parseRlEntry(JSON.stringify(entry))?.mode).toBe('RL');
  });

  it('rejects entries without a seed and malformed values', () => {
    expect(parseRlEntry(JSON.stringify({ ...entry, seed: null }))).toBeNull();
    expect(parseRlEntry(JSON.stringify({ ...entry, time: 0 }))).toBeNull();
    expect(parseRlEntry('not json')).toBeNull();
  });
});
