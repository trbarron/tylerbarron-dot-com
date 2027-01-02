import fs from 'node:fs';

const read = (name) => JSON.parse(fs.readFileSync(`public/images/pizza-rating/${name}.json`, 'utf8'));

export default {
  route: '/pizza-rating',
  upstreams: [{ label: 'US state outlines', url: 'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json' }],
  journeys: {
    /** Look towns up by name, ZIP and shared link. */
    'check-your-town': async ({ page, step, open, expect }) => {
      const search = page.getByRole('combobox', { name: 'Check your town' });
      const options = page.getByRole('option');
      const map = page.getByRole('img', { name: /^Map of/ });
      const [, , , , score, stores] = read('pizza-places').find(
        ([name, state]) => name === 'New Haven' && state === 'CT',
      );

      await step('Type “new haven”: Connecticut’s first, with its score', async () => {
        await open();
        await search.fill('new haven');
        await expect(options.first()).toContainText('New Haven, CT');
        await expect(options.first()).toContainText(score.toFixed(2));
        await expect(options.nth(1)).toContainText('New Haven, IN');
      });

      const showsNewHaven = async () => {
        await expect(page.getByText(score.toFixed(2), { exact: true })).toBeVisible();
        await expect(page.getByText(`From ${stores} Domino’s within`)).toBeVisible();
        await expect(map.getByText('New Haven, CT')).toBeVisible();
      };

      await step('Choose it with the keyboard: its score, a pin on the map and a link', async () => {
        await search.press('ArrowDown');
        await search.press('ArrowUp');
        await search.press('Enter');
        await expect(options).toHaveCount(0);
        await expect(search).toHaveValue('New Haven, CT');
        await showsNewHaven();
        await expect(page).toHaveURL(/\?town=new-haven-ct$/);
      });

      await step('Open that link: the same town', async () => {
        await open('/pizza-rating?town=new-haven-ct');
        await expect(search).toHaveValue('New Haven, CT');
        await showsNewHaven();
      });

      await step('A ZIP code finds its town', async () => {
        await search.fill('06511');
        await options.first().click();
        await expect(search).toHaveValue('06511 · New Haven, CT');
        await expect(page).toHaveURL(/\?town=06511$/);
        await expect(map.getByText('New Haven, CT')).toBeVisible();
      });

      await step('A town too far from any Domino’s has no score', async () => {
        await search.fill('sitka');
        await expect(options.first()).toContainText('not enough data');
        await options.first().click();
        await expect(page.getByText(/^Not enough Domino’s near Sitka, AK to score it/)).toBeVisible();
      });

      await step('Unknown places say so', async () => {
        await search.fill('0651');
        await expect(page.getByText('A ZIP code has five digits.')).toBeVisible();
        await search.fill('00000');
        await expect(page.getByText('No ZIP code 00000 in the 50 states.')).toBeVisible();
        await search.fill('zzzzz');
        await expect(page.getByText('No town matching “zzzzz”.')).toBeVisible();
        await expect(options).toHaveCount(0);
      });
    },

    /** The map: filter by score, switch to the raw ratings, read one point. */
    'map-layers': async ({ page, step, open, expect }) => {
      const scores = read('pizza-network').map((cell) => cell.pizza_score);
      const locations = read('dominos-locations');
      const map = page.getByRole('img', { name: /^Map of/ });
      const filter = page.getByRole('slider');
      // Marks have no accessible names (thousands of them), so count the circles.
      const marks = map.locator('circle');
      // The projection leaves out points off its map, so compare counts rather than expect every cell.
      const drawn = () => marks.count();
      let all;

      await step('Open: every scored area is on the map', async () => {
        await open();
        await expect(map).toHaveAccessibleName(new RegExp(`${scores.length.toLocaleString('en-US')} grid cells`));
        await expect.poll(drawn).toBeGreaterThan(scores.length * 0.9);
        all = await drawn();
      });

      await step('Raise the minimum score to 4: only the strongest areas stay', async () => {
        await filter.fill('4');
        await expect(page.getByText('4.0', { exact: true })).toBeVisible();
        const strong = scores.filter((s) => s >= 4).length;
        await expect.poll(drawn).toBeLessThanOrEqual(strong);
        expect(await drawn()).toBeGreaterThan(strong * 0.9);
        expect(await drawn()).toBeLessThan(all);
      });

      await step('Point at an area: its score and what it rests on', async () => {
        await marks.first().dispatchEvent('mouseover');
        await expect(map.getByText(/^Pizza Score [45]\.\d\d$/)).toBeVisible();
        await expect(map.getByText(/shops · .* reviews$/)).toBeVisible();
      });

      await step('Raw Reviews: Domino’s locations, their rating scale, no score filter', async () => {
        await page.getByRole('radio', { name: 'Raw Reviews' }).check();
        await expect(map).toHaveAccessibleName(new RegExp(`${locations.length.toLocaleString('en-US')} US Domino's`));
        await expect(filter).toBeHidden();
        await expect(page.getByText('4.5★ or above')).toBeVisible();
        await marks.first().dispatchEvent('mouseover');
        await expect(map.getByText(/^Rating: \d\.\d ★$/)).toBeVisible();
      });

      await step('Back to Pizza Scores: the filter is where it was', async () => {
        await page.getByRole('radio', { name: 'Pizza Scores' }).check();
        await expect(filter).toHaveValue('4');
        await expect(page.getByText('Stronger local pizza')).toBeVisible();
      });
    },
  },
};
