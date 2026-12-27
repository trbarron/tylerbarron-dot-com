/** Status conditions, as the games abbreviate them. */
export const STATUS: Record<string, string> = {
  slp: 'SLP',
  par: 'PAR',
  brn: 'BRN',
  psn: 'PSN',
  tox: 'PSN',
  frz: 'FRZ',
};

export const STAT: Record<string, string> = {
  atk: 'Atk',
  def: 'Def',
  spa: 'SpA',
  spd: 'SpD',
  spe: 'Spe',
  accuracy: 'Acc',
  evasion: 'Eva',
};

export const boostLabel = (stat: string, n: number) => `${STAT[stat] ?? stat} ${n > 0 ? '+' : '-'}${Math.abs(n)}`;
