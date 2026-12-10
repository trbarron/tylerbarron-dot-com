// Plain-English view module for Cursor's `/statechart` skill on the TLA+
// generated from `tests/specs/collaborative_checkmate.py`.

export const title = 'Collaborative Checkmate: turn loop and Lambda recovery';

export const colors = {
  Setup: 'blue',
  White: 'teal',
  Black: 'tan',
  Retry: 'orange',
  Done: 'purple',
};

export const state = (v) => {
  if (v.phase === 'setup') return 'Setup (4 ready)';
  if (v.phase === 'white_select') return 'White selecting';
  if (v.phase === 'black_select') return 'Black selecting';
  if (v.phase === 'white_compute') return v.stuck ? 'White compute stalled (>20s)' : 'White computing';
  if (v.phase === 'black_compute') return v.stuck ? 'Black compute stalled (>20s)' : 'Black computing';
  return 'Game finished';
};

export const group = (v) => {
  if (v.phase === 'setup') return 'Setup';
  if (v.phase === 'finished') return 'Done';
  if (v.stuck) return 'Retry';
  if (v.phase === 'white_select' || v.phase === 'white_compute') return 'White';
  return 'Black';
};

export const step = (action, from, to) => {
  if (from.phase === 'setup' && to.phase === 'white_select') return 'all 4 ready: start game';
  if (from.phase === 'white_select' && to.phase === 'white_compute') return 'deadline or lock-in';
  if (from.phase === 'black_select' && to.phase === 'black_compute') return 'deadline or lock-in';
  if (!from.stuck && to.stuck) return 'engine stalls >20s (lock expires)';
  if (from.stuck && !to.stuck && from.phase === to.phase) return 'retry poll takes lock';
  if (from.phase === 'white_compute' && to.phase === 'black_select') return "move applied (Black's turn)";
  if (from.phase === 'black_compute' && to.phase === 'white_select') return "move applied (White's turn)";
  if (to.phase === 'finished' && from.phase !== 'finished') return 'checkmate or draw';
  return action;
};
