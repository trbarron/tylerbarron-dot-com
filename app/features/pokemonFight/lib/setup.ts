import type { BotId } from './types';

export const PICKS = 4;
export const SQUAD_SIZE = 6;

export const BOTS: { value: BotId; label: string; name: string }[] = [
  { value: 'maxdamage', label: 'Easy', name: 'Max Damage Max' },
  { value: 'heuristic', label: 'Medium', name: 'Heuristic Hank' },
  { value: 'search', label: 'Hard', name: 'Search Sage' },
];

/** The cup's starter squads. A test checks them against the engine's. */
export const SQUADS: Record<string, string[]> = {
  Kanto: ['Arcanine', 'Pidgeot', 'Blastoise', 'Raichu', 'Pinsir', 'Nidoqueen'],
  Johto: ['Politoed', 'Stantler', 'Misdreavus', 'Gligar', 'Elekid', 'Lanturn'],
  Power: ['Arcanine', 'Lapras', 'Electabuzz', 'Scyther', 'Nidoking', 'Hypno'],
  Control: ['Clefable', 'Blastoise', 'Venomoth', 'Quagsire', 'Arcanine', 'Hypno'],
};

export const CUSTOM_SQUAD = 'Custom';

export interface SetupDraft {
  bot: BotId;
  squadName: string;
  custom: string[];
}

export const INITIAL_DRAFT: SetupDraft = {
  bot: 'heuristic',
  squadName: 'Kanto',
  custom: [],
};

/** Adds a species to a list, or takes it out. A full list stays as it is. */
export function toggle(list: string[], species: string, max: number): string[] {
  if (list.includes(species)) return list.filter((s) => s !== species);
  return list.length < max ? [...list, species] : list;
}

/** Case-insensitive substring filter over the species pool. */
export function filterSpecies(pool: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...pool];
  return pool.filter((species) => species.toLowerCase().includes(needle));
}

/** Samples `count` unique species from `pool`. */
export function sampleSpecies(pool: readonly string[], count = SQUAD_SIZE, random = Math.random): string[] {
  const copy = [...pool];
  const limit = Math.min(count, copy.length);
  for (let i = 0; i < limit; i++) {
    const j = i + Math.floor(random() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, limit);
}

export const randomSeed = () => [...crypto.getRandomValues(new Uint16Array(4))].join(',');
export const randomSquad = () => {
  const all = Object.values(SQUADS);
  return all[Math.floor(Math.random() * all.length)];
};
