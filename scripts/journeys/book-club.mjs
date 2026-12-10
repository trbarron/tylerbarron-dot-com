// Book Club journeys. Feature notes: .claude/skills/verify-page/features/book-club.md
//
//   npm run verify -- --journey book-club

const TITLE = 'Verify book club';
const BOOKS = ['Go Dog Go', 'Fox in Socks', 'A Gentleman in Moscow'];
const VOTER = 'Ann';
// The page polls every 5 seconds; a change made elsewhere shows up within two polls.
const NEXT_POLL = { timeout: 12_000 };

export default {
  route: '/book-club',
  redis: true,
  journeys: {
    /** Host creates a vote; a voter in another browser joins and locks in; the host closes it and both see results. */
    vote: async ({ page, newPage, step, open, expect, origin }) => {
      let id;
      // The voter has their own browser and storage, as on their own device.
      const voter = await newPage('voter');
      await step('Create a vote: the host page opens and keeps the host link', async () => {
        await open();
        await page.getByLabel('Vote name').fill(TITLE);
        await page.getByLabel('Books').fill(BOOKS.join('\n'));
        await page.getByRole('button', { name: 'Create vote' }).click();
        await expect(page).toHaveURL(/\/book-club\/[^/]+\/host$/);
        id = new URL(page.url()).pathname.split('/')[2];
        await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
        await expect(page.getByText('No voters yet.')).toBeVisible();
        // The link in the address bar is gone; the token now lives in this browser.
        expect(new URL(page.url()).hash).toBe('');
        expect(await page.evaluate((key) => localStorage.getItem(key), `bookClub:host:${id}`)).toMatch(/\w{16,}/);
      });

      await step('Reload the host page: still the host', async () => {
        await open(`/book-club/${id}/host`);
        await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
        await expect(page.getByText('Voter invite link')).toBeVisible();
        await expect(page.getByLabel('Voter invite link')).toHaveValue(`${origin}/book-club/${id}`);
      });

      await step(
        'Voter opens the invite link and joins',
        async () => {
          await voter.goto(`${origin}/book-club/${id}`);
          await voter.getByLabel('Your name').fill(VOTER);
          await voter.getByRole('button', { name: 'Join the vote' }).click();
          await expect(voter.getByText(`${VOTER}’s ballot`)).toBeVisible();
          await expect(voter.getByText('2 upvotes left · 1 downvote left')).toBeVisible();
        },
        { on: voter },
      );

      await step(
        'Voter upvotes two books, downvotes one and locks in',
        async () => {
          await voter.getByRole('button', { name: `Upvote ${BOOKS[0]}` }).click();
          await voter.getByRole('button', { name: `Upvote ${BOOKS[1]}` }).click();
          await voter.getByRole('button', { name: `Downvote ${BOOKS[2]}` }).click();
          await expect(voter.getByText('0 upvotes left · 0 downvotes left')).toBeVisible();
          await voter.getByRole('button', { name: 'Lock in my votes' }).click();
          await voter
            .getByRole('dialog', { name: 'Lock in your votes?' })
            .getByRole('button', { name: 'Lock in votes' })
            .click();
          await expect(voter.getByText('Locked in', { exact: true })).toBeVisible();
        },
        { on: voter },
      );

      await step(
        'Voter reloads: still locked in (same voter)',
        async () => {
          await voter.reload();
          await expect(voter.getByText('Locked in', { exact: true })).toBeVisible();
          await expect(voter.getByText('Results available when voting closes.')).toBeVisible();
        },
        { on: voter },
      );

      await step('Host sees the voter locked in', async () => {
        await expect(page.getByText('1/1 locked in')).toBeVisible(NEXT_POLL);
        await expect(page.getByText(VOTER, { exact: true })).toBeVisible();
      });

      await step('Host closes voting: results', async () => {
        await page.getByRole('button', { name: 'Close voting & reveal results' }).click();
        await page.getByRole('dialog', { name: 'Close voting?' }).getByRole('button', { name: 'Close voting' }).click();
        await expect(page.getByText('Voting closed', { exact: true })).toBeVisible();
        const results = page.getByRole('list').filter({ hasText: BOOKS[2] }).last();
        await expect(results.getByRole('listitem')).toHaveText([
          new RegExp(`${BOOKS[0]}.*1 up · 0 down.*\\+1`),
          new RegExp(`${BOOKS[1]}.*1 up · 0 down.*\\+1`),
          new RegExp(`${BOOKS[2]}.*0 up · 1 down.*-1`),
        ]);
      });

      await step(
        'Voter sees the results',
        async () => {
          await expect(voter.getByText('Results', { exact: true })).toBeVisible(NEXT_POLL);
          await expect(voter.getByText(BOOKS[2]).last()).toBeVisible();
        },
        { on: voter },
      );

      const stranger = await newPage('host without the link');
      await step(
        'The host page in a browser without the host link: asks for it',
        async () => {
          await stranger.goto(`${origin}/book-club/${id}/host`);
          await expect(stranger.getByText('Open the private host link you saved when creating this vote.')).toBeVisible(
            NEXT_POLL,
          );
        },
        { on: stranger },
      );
    },
  },
};
