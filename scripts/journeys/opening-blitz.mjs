// Opening Blitz journeys. Feature notes: .claude/skills/verify-page/features/opening-blitz.md
//
//   npm run verify -- --journey opening-blitz
//   npm run verify -- --journey opening-blitz/paste-and-drill

import { readFile } from 'node:fs/promises';
import { movePiece } from '../lib/chessboard.mjs';

// One line, so every move the drill asks for is known: White plays e4, Nf3, Bb5.
const PGN = '[Event "Journey"]\n\n1. e4 e5 2. Nf3 {Develop} Nc6 3. Bb5 *';

/** Exercise adaptive practice without downloading the Maia model. */
async function maiaOff(page) {
  await page.getByText('Opponent · Lichess blitz', { exact: true }).click();
  await page.getByRole('radio', { name: 'Adaptive' }).click();
  await page.getByLabel('Weight replies by Elo').uncheck();
}

/** A username no earlier journey in this scratch Redis has taken. */
const newUsername = () => `j_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

export async function startPromotion(page) {
  await page.getByRole('tab', { name: 'Import PGN' }).click();
  await page.getByLabel('Or paste PGN').fill('[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n1. a8=N *');
  await page.getByRole('button', { name: 'Import PGN' }).click();
  await maiaOff(page);
  await page.getByRole('button', { name: 'Start drill' }).click();
  await page.locator('cg-board').waitFor();
}

export default {
  route: '/opening-blitz',
  redis: true,
  journeys: {
    'leaderboard-refresh': async ({ page, open, step, expect }) => {
      await step('Save a username before the anonymous leaderboard finishes loading', async () => {
        await page.addInitScript(() => {
          const original = window.fetch;
          // Deliver the old result even if cancellation races with response parsing.
          window.fetch = async (url, options) => {
            if (url !== '/api/openingBlitz/leaderboard') return original(url, options);
            const old = Promise.withResolvers();
            window.finishAnonymousPoll = () => old.resolve(Response.json({ total: 987654, top: [] }));
            return old.promise;
          };
        });
        await open();
        await page.waitForFunction(() => !!window.finishAnonymousPoll);
        await page.getByLabel('Username', { exact: true }).fill(newUsername());
        await page.getByRole('button', { name: 'Save username' }).click();
        await expect(page.getByText(/^All players:/)).toBeVisible();
      });
      await step('Keep the new standings when the old response arrives last', async () => {
        const total = page.getByText(/^All players:/);
        const expected = await total.innerText();
        await page.evaluate(async () => {
          window.finishAnonymousPoll();
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        expect(await total.innerText()).toBe(expected);
      });
    },
    'practice-backfill': async ({ page, open, expect, step }) => {
      await step('Upgrade a pre-sync browser with an unfinished drill and a saved game', async () => {
        await page.addInitScript(() => {
          if (window !== top || location.pathname !== '/opening-blitz') return;
          const db = indexedDB.open('opening-blitz-db', 4);
          db.onupgradeneeded = () => {
            const runs = db.result.createObjectStore('runs', { keyPath: 'id' });
            const answers = db.result.createObjectStore('answers', { autoIncrement: true });
            for (const store of [runs, answers]) store.createIndex('repertoireId', 'repertoireId');
            const repertoireId = 'starter-2027-white';
            const runId = 'legacy-run';
            runs.add({
              id: runId,
              repertoireId,
              startedAt: 10,
              endedAt: null,
              timed: true,
              review: null,
              engines: 'off',
              config: { inputMode: 'board' },
              result: null,
            });
            for (let i = 0; i < 52; i++)
              answers.add({
                runId,
                repertoireId,
                at: 100 + i,
                key: 'start',
                kind: 'book',
                outcome: 'right',
                played: 'e4',
                book: ['e4'],
                moves: [],
                ms: 500,
                points: 1,
                streak: i,
              });
            localStorage.setItem(
              'beyondTheBook:games',
              JSON.stringify([
                {
                  game: {
                    id: 'saved-game',
                    scenario: { side: 'white' },
                    moves: [],
                    startedAt: 12,
                    endedAt: 15,
                    result: { kind: 'resigned' },
                  },
                  grades: null,
                },
              ]),
            );
          };
          db.onsuccess = () => db.result.close();
        });
        await open();
        await page.getByLabel('Username', { exact: true }).fill(newUsername());
        await page.getByRole('button', { name: 'Save username' }).click();
        await page.getByRole('button', { name: 'Sync practice' }).click();
        await expect(page.getByText('Practice synced', { exact: true })).toBeVisible({ timeout: 30000 });
      });
      await step('Export every page of the backfill', async () => {
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download combined log' }).click(),
        ]);
        const log = JSON.parse(await readFile(await file.path(), 'utf8'));
        expect(log.runs).toHaveLength(1);
        expect(log.runs[0].endedAt).toBeNull();
        expect(log.answers.map((a) => a.streak)).toEqual(Array.from({ length: 52 }, (_, i) => i));
        expect(log.games.map((g) => g.game.id)).toEqual(['saved-game']);
      });
    },

    'practice-sync': async ({ page, newPage, step, open, expect, origin, redis }) => {
      const name = newUsername();
      const old = newUsername();
      const other = await newPage('phone');
      const button = (p, label) => p.getByRole('button', { name: label, exact: true });
      const login = async (p, value) => {
        await p.getByLabel('Username', { exact: true }).fill(value);
        await button(p, 'Save username').click();
        await expect(p.getByText('Playing as ' + value, { exact: false })).toBeVisible();
      };
      const drill = async (p) => {
        await startPromotion(p);
        await button(p, 'a8=N').click();
        await expect(p.getByText('Score 1', { exact: true })).toBeVisible();
        await button(p, 'End run').click();
        await expect(button(p, 'Change username')).toBeVisible();
      };
      await step('Save a phone run before switching names', async () => {
        await other.goto(origin + '/opening-blitz');
        await login(other, old);
        await drill(other);
        await button(other, 'Change username').click();
        await login(other, name);
        expect(await redis.zscore('openingBlitz:totals', old)).toBe('1');
        expect(await redis.zscore('openingBlitz:totals', name)).toBeNull();
      });
      await step('Retry a lost upload receipt without duplicating history', async () => {
        await other.route(
          '**/api/openingBlitz/practice',
          async (route) => {
            await route.fetch();
            await route.fulfill({ json: {} });
          },
          { times: 1 },
        );
        await button(other, 'Sync practice').click();
        await expect(button(other, 'Retry sync')).toBeVisible();
        await button(other, 'Retry sync').click();
        await expect(other.getByText('Practice synced', { exact: true })).toBeVisible();
      });
      await step('Log a second run on the laptop and export both devices', async () => {
        await open();
        await login(page, name);
        await button(page, 'Sync practice').click();
        await expect(page.getByText('Practice synced', { exact: true })).toBeVisible();
        await drill(page);
        await expect(page.getByText('Practice synced', { exact: true })).toBeVisible();
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          button(page, 'Download combined log').click(),
        ]);
        const data = JSON.parse(await readFile(await file.path(), 'utf8'));
        expect(data.runs).toHaveLength(2);
        expect(data.runs.every((r) => r.endedAt && r.result.correct === 1)).toBe(true);
        expect(data.runs[0].bookSnapshot.revision).toHaveLength(64);
        expect(data.runs[0].bookSnapshot.revision).toBe(data.runs[1].bookSnapshot.revision);
        expect(data.answers.map((a) => a.played)).toEqual(['a8=N', 'a8=N']);
        expect(new Set(data.answers.map((a) => a.device)).size).toBe(2);
        expect(new Set(data.answers.map((a) => a.eventId)).size).toBe(2);
      });
    },

    promotion: async ({ page, step, open, expect }) => {
      await step('Start a board drill with an underpromotion', async () => {
        await open();
        await startPromotion(page);
        await expect(page.getByRole('group', { name: 'Promotion' }).getByRole('button')).toHaveCount(4);
      });

      await step('Promote to a knight and hold the score response', async () => {
        let release;
        const wait = new Promise((resolve) => {
          release = resolve;
        });
        await page.route('**/api/openingBlitz/run', async (route) => {
          const response = await route.fetch();
          await wait;
          await route.fulfill({ response });
        });
        try {
          await page.getByRole('button', { name: 'a8=N' }).click();
          await expect(page.getByText('Score 1', { exact: true })).toBeVisible();
          await page.getByRole('button', { name: 'End run' }).click();
          await expect(page.getByText('Posting score…')).toBeVisible();
          await expect(page.getByRole('button', { name: 'Save username' })).toHaveCount(0);
        } finally {
          release();
        }
        await expect(page.getByText('Adds this run to your total. Use the same name on other devices.')).toBeVisible();
      });
    },

    'upgrade-progress': async ({ page, open, step, expect }) => {
      const load = async () => {
        await page.getByRole('tab', { name: 'Starters' }).click();
        await page
          .getByRole('listitem')
          .filter({ has: page.getByText('White · Scotch & Smith-Morra', { exact: true }) })
          .getByRole('button', { name: 'Load' })
          .click();
        await page.getByRole('button', { name: 'Progress' }).click();
      };
      await step('Keep progress from the previous database version', async () => {
        await page.addInitScript(() => {
          if (window !== top || location.pathname !== '/opening-blitz') return;
          const req = indexedDB.open('opening-blitz-db', 2);
          req.onupgradeneeded = () => {
            const stats = req.result.createObjectStore('stats', { keyPath: 'repertoireId' });
            // After 1.e4 e5: the forced 1.e4 itself isn't counted in Progress.
            const key = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
            stats.put({
              repertoireId: 'starter-2027-white',
              stats: { [key]: { seen: 4, missed: 1, avgMs: 1500, recent: [null, 1000, 1500, 2000] } },
            });
          };
          req.onsuccess = () => req.result.close();
        });
        await open();
        await load();
        await expect(page.getByText('75%', { exact: true }).first()).toBeVisible();
        await expect(page.getByText('1.5s', { exact: true }).first()).toBeVisible();
      });
      await step('Delete and reload the starter with no remaining history', async () => {
        await page.getByRole('button', { name: 'Back' }).click();
        await page.getByRole('button', { name: 'Delete' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
        await expect(page.getByRole('button', { name: 'Start drill' })).toHaveCount(0);
        await load();
        await expect(page.getByText(/No practice yet/)).toBeVisible();
      });
    },

    /** A first visit loads a starter, which the list and the opening filter then show. */
    'starter-load': async ({ page, step, open, expect }) => {
      const rowFor = (name) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
      const black = rowFor('Black · Two Knights & Budapest');
      const full = rowFor('Black · Two Knights & Budapest (full)');
      await step('First visit: the starters are offered', async () => {
        await open();
        await expect(page.getByRole('tab', { name: 'Starters' })).toHaveAttribute('aria-selected', 'true');
        await expect(black).toContainText('21 lines');
        await expect(rowFor('White · Scotch & Smith-Morra')).toContainText('15 lines');
        await expect(full).toContainText('582 lines');
        await expect(rowFor('White · Scotch & Smith-Morra (full)')).toContainText('275 lines');
      });

      await step('Load the Black starter: it is saved and selected', async () => {
        await black.getByRole('button', { name: 'Load' }).click();
        await expect(black.getByText('Selected')).toBeVisible();
        await expect(black.getByText('21 lines · 96 positions')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Start drill' })).toBeEnabled();
      });

      await step('The opening filter lists White’s first moves', async () => {
        await page.getByText(/^Openings · all$/).click();
        await expect(page.getByLabel(/1\. e4 e5/)).toBeChecked();
        await expect(page.getByLabel(/1\. d4 Nf6/)).toBeChecked();
      });

      await step('A reload keeps the saved repertoire', async () => {
        await open();
        await expect(black.getByText('Selected')).toBeVisible();
        await expect(page.getByText('Drill', { exact: true })).toBeVisible();
      });

      await step('Load the full book alongside the starter', async () => {
        await page.getByRole('tab', { name: 'Starters' }).click();
        await full.getByRole('button', { name: 'Load' }).click();
        await expect(full.getByText('Selected')).toBeVisible();
        await expect(full.getByText('582 lines · 922 positions')).toBeVisible();
        await expect(black.getByRole('button', { name: 'Select' })).toBeVisible();
      });
    },

    'lichess-replies': async ({ page, step, open, expect }) => {
      await step('Import a two-move Black book and check the default rating band', async () => {
        await open();
        await page.getByRole('tab', { name: 'Import PGN' }).click();
        await page.getByLabel('Or paste PGN').fill('1. e4 (1. d4 d5) e5 *');
        await page.getByRole('radio', { name: 'Black' }).click();
        await page.getByRole('button', { name: 'Import PGN' }).click();
        await page.getByText('Opponent · Lichess blitz', { exact: true }).click();
        await expect(page.getByRole('radio', { name: 'Lichess blitz' })).toBeChecked();
        await expect(page.getByText(/1400–1599 · Blitz counts/)).toBeVisible();
        await page.getByRole('radio', { name: 'Adaptive' }).click();
        await expect(page.getByLabel('Weight replies by Elo')).toBeChecked();
        await page.getByRole('radio', { name: 'Lichess blitz' }).click();
      });

      await step('A 65th-percentile draw gives e4 even after answering it correctly', async () => {
        // The observed share of e4 among e4 and d4 is ~72%. Uniform and
        // freshness-weighted scheduling would both pick d4 on the second line.
        await page.evaluate(() => {
          Math.random = () => 0.65;
        });
        await page.getByRole('button', { name: 'Start drill' }).click();
        const moves = page.locator('[aria-label="Moves"]:visible');
        await expect(page.getByText('Your move')).toBeVisible();
        await expect(moves).toHaveText(/e4/);
        await movePiece(page, 'e7', 'e5', 'black');
        await expect(page.getByText('Score 1', { exact: true })).toBeVisible();
        await expect(page.getByText('Your move')).toBeVisible();
        await expect(moves).toHaveText(/e4/);
        await expect(page.getByText(/didn’t load/)).toHaveCount(0);
        await page.evaluate(() => {
          Math.random = () => 0.75;
        });
        await movePiece(page, 'e7', 'e5', 'black');
        await expect(page.getByText('Score 2', { exact: true })).toBeVisible();
        await expect(moves).toHaveText(/d4/);
      });
    },

    /** Paste a PGN, drill it: right moves score and name the opening, a wrong one costs a strike, then the summary, practice and progress. */
    'paste-and-drill': async ({ page, step, open, expect, redis }) => {
      // The moves: a list in the side panel on desktop, a strip under the board on a phone.
      const strip = page.locator('[aria-label="Moves"]:visible');
      const name = newUsername();

      await step('Paste a PGN and import it as White', async () => {
        await open();
        await page.getByRole('tab', { name: 'Import PGN' }).click();
        await page.getByLabel('Or paste PGN').fill(PGN);
        await page.getByLabel('Name', { exact: true }).fill('Journey line');
        await page.getByRole('radio', { name: 'White' }).click();
        await page.getByRole('button', { name: 'Import PGN' }).click();
        await expect(page.getByText(/1 lines · 3 positions/)).toBeVisible();
      });

      await step('Settings: a 5 s clock and the leaderboard; Maia off, then start', async () => {
        await expect(page.getByText(/5 s per move · 3 strikes/)).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
        await expect(page.getByText('Opponent · Lichess blitz', { exact: true })).toBeVisible();
        await maiaOff(page);
        await page.getByRole('button', { name: 'Start drill' }).click();
        await expect(page.getByLabel('Shot clock')).toBeVisible();
        await expect(page.getByText('Your move')).toBeVisible();
      });

      await step('Play the line: each book move scores and the opponent replies', async () => {
        await movePiece(page, 'e2', 'e4');
        await expect(strip).toHaveText(/1\.?\s*e4\s*e5/);
        await expect(page.getByText('Score 1', { exact: true })).toBeVisible();
        await expect(page.getByText("King's Pawn Game", { exact: true })).toBeVisible();
        await movePiece(page, 'g1', 'f3');
        await expect(page.getByText('Develop')).toBeVisible();
        await expect(strip).toHaveText(/2\.?\s*Nf3\s*Nc6/);
        await expect(page.getByText("King's Knight Opening: Normal Variation")).toBeVisible();
        await movePiece(page, 'f1', 'b5');
        await expect(page.getByText('Score 3', { exact: true })).toBeVisible();
        await expect(page.getByText('Ruy Lopez', { exact: true })).toBeVisible();
        await expect(page.getByText('Streak 3')).toBeVisible();
      });

      await step('A wrong move costs a strike and shows the book move', async () => {
        // The next line starts from move 1 again. The miss is at move 2: a one-move
        // book's 1.e4 is left out of progress.
        await expect(strip).toHaveText('');
        await movePiece(page, 'e2', 'e4');
        await expect(page.getByText('Score 4', { exact: true })).toBeVisible();
        // Wait for the reply: a click while it lands becomes a premove.
        await expect(strip).toHaveText(/1\.?\s*e4\s*e5/);
        await movePiece(page, 'd2', 'd4');
        await expect(page.getByText('Missed — try Nf3')).toBeVisible();
        await expect(page.getByLabel('2 of 3 strikes left')).toBeVisible();
        await expect(page.getByText('Play the green move to go on.')).toBeVisible();
      });

      await step('Playing the shown move goes on without a point', async () => {
        await movePiece(page, 'g1', 'f3');
        await expect(strip).toHaveText(/2\.?\s*Nf3\s*Nc6/);
        await expect(page.getByText('Score 4', { exact: true })).toBeVisible();
      });

      await step('End run: the summary lists the miss', async () => {
        await page.getByRole('button', { name: 'End run' }).click();
        await expect(page.getByRole('heading', { name: 'Run over' })).toBeVisible();
        await expect(page.getByText('Personal best')).toBeVisible();
        await expect(page.getByText('Missed positions')).toBeVisible();
        await expect(page.getByText('You: d4')).toBeVisible();
      });

      await step('The run counts for all players; a username claims it', async () => {
        await expect(page.getByText(/^All players: \d/)).toBeVisible();
        // The run has posted once the form offers to add it.
        await expect(page.getByText('Adds this run to your total. Use the same name on other devices.')).toBeVisible();
        await page.getByLabel('Username', { exact: true }).fill(name);
        await page.getByRole('button', { name: 'Save username' }).click();
        await expect(page.getByText(`Playing as ${name}`)).toBeVisible();
        await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('4');
        await expect(page.getByLabel('Username', { exact: true })).toHaveCount(0);
        expect(await redis.zscore('openingBlitz:totals', name)).toBe('4');
      });

      await step('Practice misses: the missed position again, untimed', async () => {
        await page.getByRole('button', { name: 'Practice misses' }).click();
        await expect(page.getByText('Untimed')).toBeVisible();
        await movePiece(page, 'g1', 'f3');
        await expect(page.getByRole('heading', { name: 'Practice done' })).toBeVisible();
        await expect(page.getByText('1 / 1')).toBeVisible();
      });

      await step('Progress: positions practised and the weakest one', async () => {
        await page.getByRole('button', { name: 'Progress' }).click();
        await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
        // Two positions to find after the forced 1.e4, both practised in the timed run.
        await expect(page.getByText('2/2', { exact: true })).toBeVisible();
        const weakest = page
          .locator('section')
          .filter({ has: page.getByRole('heading', { name: 'Weakest positions' }) });
        await expect(weakest).toContainText('Book: Nf3 · 1 of last 2 right');
      });

      await step('Download data: every run and answer', async () => {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download data' }).click(),
        ]);
        const data = JSON.parse(await readFile(await download.path(), 'utf8'));
        // The timed run (e4, Nf3, Bb5, then e4 and d4 for Nf3) and Practice misses (Nf3, untimed).
        // The log keeps every answer, the forced 1.e4 included.
        expect(data.runs.map((r) => [r.timed, r.result?.correct, r.result?.attempts])).toEqual([
          [true, 4, 5],
          [false, 1, 1],
        ]);
        expect(data.answers.map((a) => `${a.played}:${a.outcome}`)).toEqual([
          'e4:right',
          'Nf3:right',
          'Bb5:right',
          'e4:right',
          'd4:wrong',
          'Nf3:right',
        ]);
        expect(data.answers[4]).toMatchObject({ moves: ['e4', 'e5'], book: ['Nf3'], points: 0 });
        expect(data.answers[5].ms).toBeNull();
      });

      await step('Practice these: the weakest positions, untimed', async () => {
        await page.getByRole('button', { name: 'Practice these' }).click();
        await expect(page.getByText('Untimed')).toBeVisible();
      });

      await step('Another device can use the same username', async () => {
        // A browser with no saved player, as on a second device.
        await page.evaluate(() => localStorage.removeItem('openingBlitz:player'));
        await page.reload();
        await page.getByLabel('Username', { exact: true }).fill(name.toUpperCase());
        await page.getByRole('button', { name: 'Save username' }).click();
        await expect(page.getByText(`Playing as ${name}`)).toBeVisible();
        await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('4');
      });
    },

    /** Type Notation: moves typed in SAN, a typo costs nothing, a wrong move costs a strike, three end the run. */
    'type-notation': async ({ page, step, open, expect }) => {
      // The moves: a list in the side panel on desktop, a strip under the board on a phone.
      const strip = page.locator('[aria-label="Moves"]:visible');
      const box = page.getByLabel('Move', { exact: true });
      const type = async (san) => {
        await box.fill(san);
        await box.press('Enter');
      };

      await step('Import the PGN, then pick Type notation', async () => {
        await open();
        await page.getByRole('tab', { name: 'Import PGN' }).click();
        await page.getByLabel('Or paste PGN').fill(PGN);
        await page.getByRole('radio', { name: 'White' }).click();
        await page.getByRole('button', { name: 'Import PGN' }).click();
        await page.getByRole('radio', { name: 'Type notation' }).click();
        await maiaOff(page);
      });

      await step('Start: the move box has the focus', async () => {
        await page.getByRole('button', { name: 'Start drill' }).click();
        await expect(box).toBeFocused();
        await expect(page.locator('cg-board')).toBeVisible();
      });

      await step('Type e4: it scores and the opponent replies', async () => {
        await type('e4');
        await expect(strip).toHaveText(/1\.?\s*e4\s*e5/);
        await expect(page.getByText('Score 1', { exact: true })).toBeVisible();
        await expect(box).toHaveValue('');
        await expect(box).toBeFocused();
      });

      await step('A typo is not a move: no strike', async () => {
        await type('Nff3');
        await expect(page.getByText('Illegal move')).toBeVisible();
        await expect(page.getByLabel('3 of 3 strikes left')).toBeVisible();
      });

      await step('A legal move off the book costs a strike', async () => {
        await type('nc3');
        await expect(page.getByText('Missed — try Nf3')).toBeVisible();
        await expect(page.getByLabel('2 of 3 strikes left')).toBeVisible();
        await expect(page.getByText('Type the book move to go on.')).toBeVisible();
      });

      await step('Type the book move in lowercase to go on, then finish the line', async () => {
        await type('nf3');
        await expect(strip).toHaveText(/2\.?\s*Nf3\s*Nc6/);
        await type('Bb5');
        await expect(page.getByText('Score 2', { exact: true })).toBeVisible();
      });

      await step('Two more misses: the third still shows the book move', async () => {
        // The next line starts from move 1 again.
        await expect(strip).toHaveText('');
        await type('d4');
        await expect(page.getByLabel('1 of 3 strikes left')).toBeVisible();
        await type('e4');
        await expect(strip).toHaveText(/1\.?\s*e4\s*e5/);
        await type('Nc3');
        await expect(page.getByText('Missed — try Nf3')).toBeVisible();
        await expect(page.getByLabel('0 of 3 strikes left')).toBeVisible();
        await expect(page.getByText('Type the book move to see your results.')).toBeVisible();
      });

      await step('Type the book move: the summary', async () => {
        await type('Nf3');
        await expect(page.getByRole('heading', { name: 'Three strikes' })).toBeVisible();
        await expect(page.getByText('You: d4')).toBeVisible();
      });
    },

    recognition: async ({ page, step, open, expect }) => {
      const panel = page
        .locator('[aria-live="polite"]')
        .filter({ hasText: /Your move|What changed|Your next move|Move:/ });

      await step('Recognition on the White starter: three positions, one more outside it', async () => {
        await open();
        const white = page
          .getByRole('listitem')
          .filter({ has: page.getByText('White · Scotch & Smith-Morra', { exact: true }) });
        await white.getByRole('button', { name: 'Load' }).click();
        await expect(white.getByText('Selected')).toBeVisible();
        await page.getByRole('radio', { name: 'Recognition' }).click();
        await expect(page.getByText('Find the move, then say what decides it')).toBeVisible();
        // The opening filter doesn't apply to curated positions.
        await expect(page.getByText(/^Openings ·/)).toHaveCount(0);
        await expect(page.getByText('3 positions · Untimed')).toBeVisible();
        await page.getByLabel('Include positions outside this repertoire (1)').check();
        await expect(page.getByText('4 positions · Untimed')).toBeVisible();
        await page.getByLabel('Theme').selectOption({ label: 'Queen check on d5' });
        await expect(page.getByText('2 positions · Untimed')).toBeVisible();
        await page.getByRole('button', { name: 'Start recognition' }).click();
        await expect(page.getByText('Position 1 of 2')).toBeVisible();
        // No opening name, comments or move list before the move.
        await expect(page.getByText('White to play')).toBeVisible();
        await expect(page.locator('[aria-label="Moves"]')).toHaveCount(0);
      });

      // The order is random: sacrifice on f7 both times, and read which board it was.
      const round = async (n) => {
        await expect(page.getByText(`Position ${n} of 2`)).toBeVisible();
        await movePiece(page, 'c4', 'f7');
        await expect(page.getByRole('group', { name: 'What changed?' })).toBeVisible();
        const open = /dxc3/.test(await page.locator('[aria-label="Moves"]').innerText());
        if (open) {
          await page.getByRole('button', { name: 'The d4 pawn has gone, so the queen can reach d5' }).click();
          await expect(panel.getByText('Your next move')).toBeVisible();
          await movePiece(page, 'd1', 'd5');
          await expect(page.getByText('Move: Bxf7+ · Right')).toBeVisible();
          await expect(page.getByText('Reason: Right ·')).toBeVisible();
          await expect(page.getByText('Next move: Qd5+ · Right')).toBeVisible();
        } else {
          await page.getByRole('button', { name: 'Unsure' }).click();
          await expect(page.getByText('Book move: e5')).toBeVisible();
          await movePiece(page, 'c4', 'b5');
          await expect(page.getByText('Move: Bxf7+ · Book: e5')).toBeVisible();
          await expect(page.getByText('White has given a bishop for a pawn')).toBeVisible();
          await expect(page.getByText('Next move: Bb5 · Right · Practice only')).toBeVisible();
          await page.getByRole('radio', { name: 'The mistake' }).click();
          await expect(page.getByText(/Bxf7\+\s*Kxf7/)).toBeVisible();
        }
        return open;
      };

      await step('First position: move, reason, next move', async () => {
        await round(1);
      });

      await step('Second position: the other board of the pair', async () => {
        await page.getByRole('button', { name: 'Next position' }).click();
        await round(2);
      });

      await step('Results: the tactic found once and one false sacrifice', async () => {
        await page.getByRole('button', { name: 'See results' }).click();
        await expect(page.getByRole('heading', { name: 'Recognition done' })).toBeVisible();
        const row = (label) => page.getByRole('listitem').filter({ hasText: new RegExp(`^${label}`) });
        await expect(row('Moves')).toContainText('1 / 2');
        await expect(row('Reasons')).toContainText('1 / 2');
        await expect(row('Next moves')).toContainText('1 / 1');
        await expect(row('Tactic found')).toContainText('1 / 1');
        await expect(row('False sacrifices')).toContainText('1 / 1');
        await expect(row('Pairs solved')).toContainText('0 / 1');
        await page.getByRole('button', { name: 'Back' }).click();
        await expect(page.getByRole('button', { name: 'Start recognition' })).toBeVisible();
      });
    },

    study: async ({ page, step, open, expect }) => {
      const strip = page.locator('[aria-label="Moves"]:visible');
      // Time runs from here; a jump to the next day makes the answers due.
      const today = new Date();
      today.setHours(12, 0, 0, 0);
      await page.clock.install({ time: today });

      await step('Pick Study and start at move 2', async () => {
        await open();
        await page.getByRole('tab', { name: 'Import PGN' }).click();
        await page.getByLabel('Or paste PGN').fill(PGN);
        await page.getByRole('radio', { name: 'White' }).click();
        await page.getByRole('button', { name: 'Import PGN' }).click();
        await page.getByRole('radio', { name: 'Study' }).click();
        await expect(page.getByText('Untimed · Book moves only')).toBeVisible();
        await expect(page.getByText('1 starting position')).toBeVisible();
        await page.getByLabel('Start at move').fill('9');
        await expect(page.getByText('Last available move: 3')).toBeVisible();
        await page.getByLabel('Start at move').fill('2');
        await expect(page.getByText('1 starting position')).toBeVisible();
        await expect(page.getByText('Due today · 0')).toBeVisible();
        await page.getByRole('button', { name: 'Start study' }).click();
        await expect(strip).toHaveText(/1\.?\s*e4\s*e5/);
        await expect(page.getByText('Your move · 2')).toBeVisible();
      });

      await step('A move outside the book: try again, then show the move', async () => {
        await movePiece(page, 'd2', 'd4');
        await expect(page.getByText('d4 is outside this repertoire. Try again.')).toBeVisible();
        await page.getByRole('button', { name: 'Show move' }).click();
        await expect(page.getByText('Play Nf3')).toBeVisible();
        await expect(page.getByText('Nf3 · Develop')).toBeVisible();
      });

      await step('Finish the line with no clock', async () => {
        await movePiece(page, 'g1', 'f3');
        await expect(strip).toHaveText(/2\.?\s*Nf3\s*Nc6/);
        await movePiece(page, 'f1', 'b5');
        await expect(page.getByText('Line complete')).toBeVisible();
        // The miss, then Bb5; the reveal and the corrected Nf3 don't count.
        await expect(page.getByText('Right first time · 1 / 2')).toBeVisible();
      });

      await step('Review line: the first miss beside the book move', async () => {
        await page.getByRole('button', { name: 'Review line' }).click();
        await expect(page.getByText('Ply 2 of 5')).toBeVisible();
        await expect(page.getByText('You: d4 · Book: Nf3')).toBeVisible();
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await expect(page.getByText('Ply 3 of 5')).toBeVisible();
      });

      await step('Retry position: the same board again', async () => {
        await page.getByRole('button', { name: 'Previous', exact: true }).click();
        await page.getByRole('button', { name: 'Retry position' }).click();
        await expect(page.getByText('Your move · 2')).toBeVisible();
        await movePiece(page, 'g1', 'f3');
        await expect(page.getByText('Your move · 3')).toBeVisible();
        await movePiece(page, 'f1', 'b5');
        await expect(page.getByText('Line complete')).toBeVisible();
        await expect(page.getByText('Right first time · 1 / 2')).toBeVisible();
      });

      await step('The next day both answered positions are due', async () => {
        await page.getByRole('button', { name: 'End study' }).click();
        await expect(page.getByText('Due today · 0')).toBeVisible();
        await page.clock.setSystemTime(new Date(today.getTime() + 24 * 60 * 60 * 1000));
        await page.reload();
        // Study stays picked.
        await expect(page.getByText('Due today · 2')).toBeVisible();
        await expect(page.getByText('All openings · 2 positions this session')).toBeVisible();
      });

      await step('Review due: one move per position, the miss first', async () => {
        await page.getByRole('button', { name: 'Review due' }).click();
        await expect(page.getByText(/Position 1 of 2/)).toBeVisible();
        await expect(page.getByText('Your move · 2')).toBeVisible();
        await movePiece(page, 'g1', 'f3');
        await expect(page.getByText('Position complete')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Continue line' })).toBeVisible();
        await page.getByRole('button', { name: 'Next position' }).click();
        await expect(page.getByText(/Position 2 of 2/)).toBeVisible();
        await movePiece(page, 'f1', 'b5');
        await page.getByRole('button', { name: 'Finish review' }).click();
        await expect(page.getByText('Due today · 0')).toBeVisible();
      });
    },
  },
};
