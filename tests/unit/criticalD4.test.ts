import { describe, expect, it } from 'vitest';
import { axes, replay } from '~/features/criticalD4/replay';
import {
  vertices,
  normals,
  dot,
  topFace,
  critChance,
  estimatedRate,
  isCrit,
  valueOfFace,
  rollDie,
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
  it('replays each throw through contact and stops on its scored face', () => {
    let seed = 20261218;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
    const seen = new Set<number>();
    for (let i = 0; i < 2000 && seen.size < 8; i++) {
      const before = seed;
      const { face, poses } = rollDie(random);
      if (seen.has(face)) continue;
      seen.add(face);
      seed = before;
      expect(toss(random)).toBe(face); // Recording must not change the physics.
      const viewAt = replay(face, poses);
      const landing = poses.length - 1;
      const clearance = poses.map((pose) => {
        const vertical = axes(pose.rotation)[2];
        return pose.position[2] + Math.min(...vertices.map((v) => dot(v, vertical)));
      });
      expect(clearance[0]).toBeGreaterThan(3);
      expect(Math.min(...clearance)).toBeGreaterThanOrEqual(-1e-9);
      const firstContact = clearance.findIndex((height) => height < 1e-9);
      expect(firstContact).toBeGreaterThan(0);
      expect(Math.max(...clearance.slice(firstContact))).toBeGreaterThan(0.001);
      expect(clearance[landing]).toBeCloseTo(0, 9);
      expect(viewAt(landing).top).toBe(face);
      expect(viewAt(landing).floorOpacity).toBe(0);
      // All projected vertices stay in the SVG, even at the start of a high toss.
      let extent = 0;
      for (let step = 0; step <= landing; step++) {
        const { x, y, scale, right, up } = viewAt(step);
        for (const vertex of vertices) {
          extent = Math.max(extent, Math.abs(x + scale * dot(vertex, right)), Math.abs(y - scale * dot(vertex, up)));
        }
      }
      expect(extent).toBeLessThan(98.5);
    }
    expect(seen.size).toBe(8);
  });
  it('uses the complement of zero crits in independent rolls', () => {
    expect(critChance(0)).toBe(0);
    expect(critChance(1)).toBeCloseTo(estimatedRate, 12);
    expect(critChance(2)).toBeCloseTo(2 * estimatedRate - estimatedRate ** 2, 12);
    expect(critChance(36)).toBeLessThan(0.5);
    expect(critChance(37)).toBeGreaterThan(0.5);
  });
});
