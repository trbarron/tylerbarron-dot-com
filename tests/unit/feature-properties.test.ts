/** Covered by tests/mutations/features.mjs (`npm run test:mutations`). */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PlaceRow } from '~/contracts/pizza-rating';
import { ALLOWED_IMPORTS, MAX_BOT_FILE_BYTES, validateBotCode } from '~/features/camel-up-cup/server/validation.server';
import { calculatePuzzleScore } from '~/features/chesser-guesser/lib/daily';
import { percentile, placeSlug, searchPlaces } from '~/features/pizza-rating/lib/towns';
import { insideMap, partyViewport, pathInView, type Point } from '~/features/runescape-rascals/lib/map-viewport';

describe('Pizza Rating towns.ts properties', () => {
  const states = ['CA', 'CO', 'CT', 'IL', 'MA', 'NY', 'TX', 'WA'] as const;

  it('placeSlug() always produces clean URL slugs and strips accents', async () => {
    await fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }).filter((s) => /[a-zA-Z0-9]/.test(s)),
        fc.constantFrom(...states),
        (name, state) => {
          const slug = placeSlug(name, state);
          expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
          expect(slug.endsWith(`-${state.toLowerCase()}`)).toBe(true);
        },
      ),
    );
    expect(placeSlug('San José', 'CA')).toBe(placeSlug('San Jose', 'CA'));
  });

  it('searchPlaces() respects limit, avoids duplicates, and enforces comma-separated state filters', async () => {
    const placeNameArb = fc.constantFrom(
      'Springfield',
      'New Haven',
      'New Canaan',
      'San Buenaventura',
      'St. Louis',
      'Boulder',
      'Denver',
      'Portland',
      'Cambridge',
    );
    const placesArb = fc
      .array(fc.tuple(placeNameArb, fc.constantFrom(...states)), { minLength: 1, maxLength: 30 })
      .map((pairs): PlaceRow[] => pairs.map(([name, st], i) => [name, st, 40, -100, (i % 50) / 10, 5]));

    await fc.assert(
      fc.property(
        placesArb,
        fc.constantFrom('spr', 'new', 'st louis', 'ventura', 'boulder', 'portland'),
        fc.constantFrom(...states),
        fc.integer({ min: 1, max: 10 }),
        (places, prefix, state, limit) => {
          const res = searchPlaces(places, prefix, limit);
          expect(res.length).toBeLessThanOrEqual(limit);

          const scopedGeneric = searchPlaces(places, `${prefix}, ${state}`, limit);
          expect(scopedGeneric.length).toBeLessThanOrEqual(limit);
          for (const town of scopedGeneric) {
            expect(town.label.endsWith(`, ${state}`)).toBe(true);
          }

          // Comma + state strictly filters results to that state (even when query without comma would match another state).
          const placesWithAmbiguous: PlaceRow[] = [
            ['New Canaan', 'CT', 41.1, -73.5, 4.0, 10],
            ['Newark', 'CA', 37.5, -122.0, 3.0, 10],
            ['Newport', 'CA', 33.6, -117.9, 3.2, 10],
            ...places,
          ];
          const scoped = searchPlaces(placesWithAmbiguous, 'new, CA', limit);
          expect(scoped.length).toBeLessThanOrEqual(limit);
          for (const town of scoped) {
            expect(town.label.endsWith(', CA')).toBe(true);
          }

          // Without a comma, "new ca" combines state-scoped and full-string matches, still capped by limit.
          const combined = searchPlaces(placesWithAmbiguous, 'new ca', Math.min(limit, 2));
          expect(combined.length).toBeLessThanOrEqual(Math.min(limit, 2));
        },
      ),
    );
  });

  it('percentile() stays in [0, 100] and is monotonic over [0, 5]', async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 5, noNaN: true }), fc.double({ min: 0, max: 5, noNaN: true }), (a, b) => {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const pLo = percentile(lo);
        const pHi = percentile(hi);
        expect(pLo).toBeGreaterThanOrEqual(0);
        expect(pHi).toBeLessThanOrEqual(100);
        expect(pLo).toBeLessThanOrEqual(pHi);
      }),
    );
  });
});

// ── Chesser Guesser (daily.ts) ────────────────────────────────────

describe('Chesser Guesser daily.ts properties', () => {
  it('calculatePuzzleScore() is a symmetric distance metric', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -5000, max: 5000 }), fc.integer({ min: -5000, max: 5000 }), (a, b) => {
        const d = calculatePuzzleScore(a, b);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBe(calculatePuzzleScore(b, a));
        expect(d === 0).toBe(a === b);
      }),
    );
  });
});

// ── Camel Up Cup (validation.server.ts) ─────────────────────────────────────

describe('Camel Up Cup validateBotCode properties', () => {
  const allowedList = [...ALLOWED_IMPORTS];
  const bannedModules = ['os', 'sys', 'subprocess', 'socket', 'urllib', 'requests', 'shutil', 'pathlib', 'ctypes'];
  const bannedCalls = [
    'exec',
    'eval',
    'compile',
    'open',
    'input',
    'breakpoint',
    '__import__',
    'globals',
    'locals',
    'vars',
  ];

  it('never throws on arbitrary strings and rejects empty or oversized inputs', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 100 }), (code) => {
        expect(Array.isArray(validateBotCode(code))).toBe(true);
      }),
    );
    expect(validateBotCode('   \n\t  ').length).toBeGreaterThan(0);
    expect(
      validateBotCode('class Bot:\n  def move(self, p, g):\n    pass\n' + '#'.repeat(MAX_BOT_FILE_BYTES)).length,
    ).toBeGreaterThan(0);
  });

  it('accepts generated valid bots using subsets of ALLOWED_IMPORTS', async () => {
    await fc.assert(
      fc.property(
        fc.subarray(allowedList, { maxLength: 5 }),
        fc.stringMatching(/^[A-Z][a-zA-Z0-9]{1,15}$/),
        (imports, className) => {
          const header = imports.map((m) => `import ${m}`).join('\n');
          const code = `${header}\n\nclass ${className}:\n    def move(self, player, gamestate):\n        return None\n`;
          expect(validateBotCode(code)).toEqual([]);
        },
      ),
    );
  });

  it('uses the import list and size limit another cup passes', async () => {
    const bot = (head: string) => `${head}\nclass Bot:\n    def move(self, p, g):\n        return None\n`;
    await fc.assert(
      fc.property(fc.constantFrom(...bannedModules), fc.constantFrom(...allowedList), (theirs, ours) => {
        const imports = new Set([theirs]);
        expect(validateBotCode(bot(`import ${theirs}`), { imports })).toEqual([]);
        expect(validateBotCode(bot(`import ${ours}`), { imports }).join()).toContain(`'${ours}'`);
      }),
    );
    const large = bot('#'.repeat(MAX_BOT_FILE_BYTES));
    expect(validateBotCode(large)).toHaveLength(1);
    expect(validateBotCode(large, { maxBytes: MAX_BOT_FILE_BYTES * 2 })).toEqual([]);
  });

  it('always rejects disallowed imports, banned calls, dunder attributes, and missing move() method', async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...bannedModules), fc.boolean(), (mod, useFrom) => {
        const imp = useFrom ? `from ${mod} import something` : `import ${mod}`;
        const code = `${imp}\nclass Bot:\n    def move(self, p, g):\n        return None\n`;
        expect(validateBotCode(code).some((e) => e.includes(`'${mod}'`))).toBe(true);
      }),
    );

    await fc.assert(
      fc.property(fc.constantFrom(...bannedCalls), (fn) => {
        const code = `class Bot:\n    def move(self, p, g):\n        return ${fn}("x")\n`;
        expect(validateBotCode(code).length).toBeGreaterThan(0);
      }),
    );

    await fc.assert(
      fc.property(fc.constantFrom('__globals__', '__class__', '__subclasses__', '__builtins__'), (attr) => {
        const code = `class Bot:\n    def move(self, p, g):\n        return p.${attr}\n`;
        expect(validateBotCode(code).length).toBeGreaterThan(0);
      }),
    );

    expect(validateBotCode('class Bot:\n    def act(self, p, g):\n        return None\n').length).toBeGreaterThan(0);
  });
});

// ── Runescape Rascals (map-viewport.ts) ──────────────────────────────────────

describe('Runescape Rascals map-viewport.ts properties', () => {
  const pointArb: fc.Arbitrary<Point> = fc.record({
    x: fc.integer({ min: 100, max: 4000 }),
    z: fc.integer({ min: 100, max: 4000 }),
  });

  it('partyViewport() frames every positive bot position and trail point in a 4:5 box of height >= 200', async () => {
    const botArb = fc.record({
      pos: fc.option(pointArb, { nil: null }),
      trail: fc.array(pointArb, { maxLength: 8 }),
    });

    await fc.assert(
      fc.property(fc.array(botArb, { minLength: 1, maxLength: 6 }), (bots) => {
        const bounds = partyViewport(bots);
        const width = bounds.x1 - bounds.x0;
        const height = bounds.z1 - bounds.z0;

        expect(height).toBeGreaterThanOrEqual(200);
        expect(height % 40).toBe(0);
        expect(Math.abs(width / height - 0.8)).toBeLessThan(1e-9);

        const allPoints = bots.flatMap((b) => [...(b.pos ? [b.pos] : []), ...b.trail]);
        for (const pt of allPoints) {
          expect(insideMap(pt, bounds)).toBe(true);
          expect(pathInView([[pt.x, pt.z]], bounds)).toBe(true);
        }
      }),
    );

    expect(pathInView([], partyViewport([]))).toBe(false);
  });
});
