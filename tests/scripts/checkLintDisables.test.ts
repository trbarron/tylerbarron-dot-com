import { describe, expect, it } from 'vitest';
import { findLockedDisables } from '../../scripts/check-lint-disables.mjs';

const rulesIn = (text: string) =>
  (findLockedDisables(text) as { line: number; message: string }[]).map((p) => p.message.split(' ')[0]);

describe('check-lint-disables', () => {
  it('reports a locked rule disabled on the next line, the same line, or for a block', () => {
    expect(rulesIn('// eslint-disable-next-line local/effects-in-hooks\nuseEffect();')).toEqual([
      'local/effects-in-hooks',
    ]);
    expect(rulesIn('useEffect(); // eslint-disable-line local/effects-in-hooks')).toEqual(['local/effects-in-hooks']);
    expect(rulesIn('/* eslint-disable react-hooks/refs */')).toEqual(['react-hooks/refs']);
    expect(rulesIn('{/* eslint-disable-next-line react-hooks/purity -- because */}')).toEqual(['react-hooks/purity']);
  });

  it('reports each locked rule in a list, and the restricted-imports and -syntax bans', () => {
    expect(
      rulesIn(
        '// eslint-disable-next-line react/forbid-dom-props, @typescript-eslint/no-restricted-imports, no-restricted-syntax',
      ),
    ).toEqual(['@typescript-eslint/no-restricted-imports', 'no-restricted-syntax']);
  });

  it('reports a blanket disable, which would switch off the locked rules too', () => {
    expect(rulesIn('/* eslint-disable */')).toEqual(['a']);
    expect(rulesIn('// eslint-disable-next-line\nfoo();')).toEqual(['a']);
    expect(rulesIn('// eslint-disable-next-line -- no rule named')).toEqual(['a']);
  });

  it('allows rules that may be disabled with a reason', () => {
    expect(rulesIn('// eslint-disable-next-line react-hooks/exhaustive-deps')).toEqual([]);
    expect(rulesIn('// eslint-disable-next-line react/forbid-dom-props -- the width is data')).toEqual([]);
    expect(rulesIn('/* eslint-enable react-hooks/refs */')).toEqual([]);
  });

  it('gives the line of the comment', () => {
    expect(findLockedDisables('a\nb\n// eslint-disable-next-line local/x\n')[0].line).toBe(3);
  });
});
