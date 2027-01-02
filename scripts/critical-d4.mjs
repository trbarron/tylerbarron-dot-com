// Run with Node 24. Reproduce the experiment for the truncated tetrahedron post.
import { isCrit, toss } from '../app/features/critical-d4/lib/model.ts';
for (const dt of [0.018, 0.009, 0.0045]) {
  let seed = 20261218;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
  let unsettled = 0,
    crits = 0;
  const faces = Array(8).fill(0);
  const rolls = dt === 0.009 ? 1_000_000 : 100_000;
  for (let i = 0; i < rolls; i++) {
    const face = toss(random, dt);
    if (face === null) {
      unsettled++;
      continue;
    }
    faces[face]++;
    if (isCrit(face)) crits++;
  }
  console.log({ dt, rolls, unsettled, faces, crits, rate: crits / (rolls - unsettled) });
}
