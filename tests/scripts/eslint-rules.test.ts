import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const eslint = new ESLint({ cwd: root });

async function ruleIds(code: string, relPath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, relPath) });
  return result.messages.map((m) => m.ruleId ?? '');
}

describe('project ESLint rules', () => {
  it('blocks direct chessboard.tsx imports outside board.tsx', async () => {
    const bad = await ruleIds(
      "import Chessboard from '~/components/chessboard';\nexport default function Demo() { return <Chessboard />; }\n",
      'app/components/stat.tsx',
    );
    expect(bad).toContain('@typescript-eslint/no-restricted-imports');

    const okInBoard = await ruleIds(
      "import { lazy } from 'react';\nconst Chessboard = lazy(() => import('./chessboard'));\nexport default Chessboard;\n",
      'app/components/board.tsx',
    );
    expect(okInBoard).not.toContain('@typescript-eslint/no-restricted-imports');
  });

  it('blocks value imports from ~/contracts in browser modules but allows import type and server modules', async () => {
    const bad = await ruleIds(
      "import { StoredGame } from '~/contracts/blunder-watch';\nexport const x = StoredGame;\n",
      'app/components/stat.tsx',
    );
    expect(bad).toContain('@typescript-eslint/no-restricted-imports');

    const okType = await ruleIds(
      "import type { Flag } from '~/contracts/blunder-watch';\nexport type F = Flag;\n",
      'app/components/stat.tsx',
    );
    expect(okType).not.toContain('@typescript-eslint/no-restricted-imports');

    const okServer = await ruleIds(
      "import { StoredGame } from '~/contracts/blunder-watch';\nexport const x = StoredGame;\n",
      'app/utils/secret.server.ts',
    );
    expect(okServer).not.toContain('@typescript-eslint/no-restricted-imports');
  });

  it('blocks raw <dialog> outside modal.tsx while preserving other syntax rules', async () => {
    const badDialog = await ruleIds(
      'export default function Demo() { return <dialog open>Hi</dialog>; }\n',
      'app/components/stat.tsx',
    );
    expect(badDialog).toContain('no-restricted-syntax');

    const badLink = await ruleIds(
      'export default function Demo() { return <a href="/projects">Projects</a>; }\n',
      'app/components/stat.tsx',
    );
    expect(badLink).toContain('no-restricted-syntax');

    const okInModal = await ruleIds(
      'export default function Modal() { return <dialog>Hi</dialog>; }\n',
      'app/components/modal.tsx',
    );
    expect(okInModal).not.toContain('no-restricted-syntax');
  });

  it('blocks useEffect directly inside a component', async () => {
    const bad = await ruleIds(
      "import { useEffect } from 'react';\nexport default function Demo() { useEffect(() => {}, []); return null; }\n",
      'app/components/stat.tsx',
    );
    expect(bad).toContain('local/effects-in-hooks');
  });
});
