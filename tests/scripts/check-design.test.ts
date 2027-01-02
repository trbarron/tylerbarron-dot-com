import { describe, expect, it } from 'vitest';
import { checkSource } from '../../scripts/check-design.mjs';

const rulesIn = (source: string) => checkSource(source, 'app/test.tsx').map((f) => `${f.rule}:${f.token}`);

describe('check-design', () => {
  it('flags every disallowed utility and variant', () => {
    expect(
      rulesIn('<div className="rounded-lg md:hover:shadow-md italic text-red-500 font-sans animate-spin" />'),
    ).toEqual([
      'radius:rounded-lg',
      'shadow:md:hover:shadow-md',
      'italic:italic',
      'color:text-red-500',
      'font:font-sans',
      'loading:animate-spin',
    ]);
  });

  it('flags dark: variants even when the utility itself is monochrome', () => {
    expect(rulesIn('<div className="dark:bg-black md:dark:text-white" />')).toEqual([
      'dark:dark:bg-black',
      'dark:md:dark:text-white',
    ]);
  });

  it('allows rounded-full, monochrome neutrals, and comments', () => {
    expect(
      rulesIn(`
        // rounded-lg shadow-md dark:bg-black
        /* text-blue-500 animate-pulse */
        const ok = <div className="rounded-full bg-white text-black border-neutral-400 font-neo" />;
      `),
    ).toEqual([]);
  });

  it('checks strings inside template literal expressions', () => {
    expect(rulesIn('const c = `bg-white ${err ? "text-red-600" : "text-black"}`;')).toEqual(['color:text-red-600']);
  });

  it('respects line and file design-allow exemptions for the named rule only', () => {
    expect(
      rulesIn(`
        // design-allow: color — board arrow tint
        <div className="text-green-600 rounded-md" />
      `),
    ).toEqual(['radius:rounded-md']);

    expect(
      rulesIn(`
        // design-allow-file: color — game display
        <div className="bg-amber-500 dark:bg-black" />
      `),
    ).toEqual(['dark:dark:bg-black']);
  });
});
