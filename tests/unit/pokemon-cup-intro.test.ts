import { describe, expect, it } from 'vitest';
import { ENCOUNTERS, INTRO_SEEN_KEY, pickEncounter, type EncounterStore } from '~/features/pokemon-cup/lib/intro';

function memoryStore(initial: Record<string, string> = {}): EncounterStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('pickEncounter', () => {
  it('picks each of the 3 encounters on a first visit and records it', () => {
    const picked = [0, 0.4, 0.9].map((r) => {
      const storage = memoryStore();
      const encounter = pickEncounter({ search: '', reducedMotion: false, storage, random: () => r });
      expect(storage.data[INTRO_SEEN_KEY]).toBe(encounter);
      return encounter;
    });
    expect(picked).toEqual([...ENCOUNTERS]);
  });

  it('skips on subsequent visits once seen', () => {
    const storage = memoryStore();
    const first = pickEncounter({ search: '', reducedMotion: false, storage, random: () => 0 });
    const second = pickEncounter({ search: '', reducedMotion: false, storage, random: () => 0.5 });
    expect(first).toBe('spiral');
    expect(second).toBeNull();
  });

  it('always skips when prefers-reduced-motion is set', () => {
    const storage = memoryStore();
    expect(pickEncounter({ search: '', reducedMotion: true, storage, random: () => 0 })).toBeNull();
    expect(pickEncounter({ search: '?intro=stripes', reducedMotion: true, storage, random: () => 0 })).toBeNull();
    expect(storage.data[INTRO_SEEN_KEY]).toBeUndefined();
  });

  it('allows previewing any encounter via ?intro without overwriting seen state', () => {
    const storage = memoryStore({ [INTRO_SEEN_KEY]: 'spiral' });
    expect(pickEncounter({ search: '?intro=stripes', reducedMotion: false, storage })).toBe('stripes');
    expect(pickEncounter({ search: '?intro=shrink', reducedMotion: false, storage })).toBe('shrink');
    expect(pickEncounter({ search: '?intro=1', reducedMotion: false, storage, random: () => 0.9 })).toBe('shrink');
    expect(storage.data[INTRO_SEEN_KEY]).toBe('spiral');
  });

  it('handles storage errors without throwing', () => {
    const broken: EncounterStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(pickEncounter({ search: '', reducedMotion: false, storage: broken })).toBeNull();
  });
});
