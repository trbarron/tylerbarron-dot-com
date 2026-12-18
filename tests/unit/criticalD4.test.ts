import { describe, expect, it } from 'vitest';
import {
  vertices,
  normals,
  dot,
  topFace,
  critChance,
  estimatedRate,
  isCrit,
  valueOfFace,
  rollPool,
  toss,
} from '~/features/criticalD4/model';

describe('regular truncated tetrahedron', () => {
  it('has 12 vertices and four regular faces of each kind with a common edge length', () => {
    expect(vertices).toHaveLength(12);
    expect(normals).toHaveLength(8);
    for (const [id, normal] of normals.entries()) {
      const offset = Math.max(...vertices.map((v) => dot(v, normal)));
      const face = vertices.filter((v) => Math.abs(dot(v, normal) - offset) < 1e-9);
      expect(face).toHaveLength(id < 4 ? 3 : 6);
      for (const v of face) {
        const adjacent = face.filter(
          (w) => Math.abs(Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]) - Math.sqrt(8) / 3) < 1e-9,
        );
        expect(adjacent).toHaveLength(2);
      }
    }
  });
  it('crits only when a hexagon is up, opposite a triangle on the table', () => {
    for (const [i, [x, y, z]] of normals.entries()) {
      const top = topFace([-x, -y, -z]);
      expect(isCrit(top)).toBe(i < 4);
      expect(valueOfFace(top)).toBe((i % 4) + 1);
    }
  });
  it('settles on both face types in a repeatable set of tosses', () => {
    let seed = 20261218;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
    const faces = new Set(Array.from({ length: 2000 }, () => toss(random)));
    expect(faces).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  });
  it('retries unsettled throws and counts crits separately from the total', () => {
    const throws = [null, 3, 4, 0, 7];
    expect(rollPool(4, () => throws.shift()!)).toEqual({ sum: 10, crits: 2, faces: [3, 4, 0, 7] });
  });
  it('uses the complement of zero crits in independent rolls', () => {
    expect(critChance(1)).toBeCloseTo(estimatedRate, 12);
    expect(critChance(2)).toBeCloseTo(2 * estimatedRate - estimatedRate ** 2, 12);
    expect(critChance(36)).toBeLessThan(0.5);
    expect(critChance(37)).toBeGreaterThan(0.5);
  });
});
