import fs from 'node:fs';

const { versions, evaluations } = JSON.parse(
  fs.readFileSync('app/features/vampire-survivors/lib/training.json', 'utf8'),
);

// Longer than any curated run, so it leads the table.
const RUN = { name: 'Verify Bot', seed: 7, time: 1799, level: 60, kills: 9001 };

export default {
  route: '/vampire-survivors',
  redis: true,
  journeys: {
    /** A recorded run joins the table and the chart. */
    'high-scores': async ({ page, step, open, expect, origin }) => {
      const table = page.getByRole('region', { name: 'High score table' });
      const rows = table.locator('tbody tr');
      const reading = page.locator('[aria-live=polite]');
      let curated;

      await step('Open: the table lists the curated runs, best first', async () => {
        await open();
        await page.getByText('Runs', { exact: true }).click();
        await expect(rows.first()).toBeVisible();
        curated = await rows.count();
        const times = await rows.locator('td:nth-child(3)').allTextContents();
        const seconds = times.map((time) => time.split(':').reduce((total, part) => total * 60 + Number(part), 0));
        expect(seconds).toEqual([...seconds].sort((a, b) => b - a));
      });

      await step('The recorder sends a run of 29:59: it leads after a reload', async () => {
        const response = await page.request.post(`${origin}/api/vampire-survivors/scores`, { data: RUN });
        expect(await response.json()).toEqual({ improved: true });
        await open();
        await page.getByText('Runs', { exact: true }).click();
        await expect(rows).toHaveCount(curated + 1);
        await expect(rows.first()).toContainText('Verify Bot');
        await expect(rows.first()).toContainText('29:59');
        await expect(rows.first()).toContainText('9,001');
        await expect(rows.first()).toContainText('Self-reported');
        await expect(reading).toHaveText('Verify Bot · 29:59 · 9,001 kills · level 60 · self-reported · seed 7');
      });

      await step('A worse run by the same player changes nothing', async () => {
        const response = await page.request.post(`${origin}/api/vampire-survivors/scores`, {
          data: { ...RUN, name: 'verify bot', time: 60 },
        });
        expect(await response.json()).toEqual({ improved: false });
        await open();
        await expect(reading).toContainText('Verify Bot · 29:59');
      });

      await step('Tap another point on the chart: its run is read out', async () => {
        const chart = page.getByRole('group', { name: 'Survival time and enemies defeated by player' });
        const point = chart.getByRole('button', { name: /^planner-route,/ });
        const box = await point.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(point).toHaveAttribute('aria-pressed', 'true');
        await expect(reading).toHaveText(/^planner-route · 5:26 · 484 kills/);
      });
    },

    /** The finished training run: read the chart with the slider. */
    training: async ({ page, step, open, expect }) => {
      const slider = page.getByRole('slider', { name: 'Checkpoint' });
      const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
      const best = versions.reduce((top, v) => (v.best.mean > top.best.mean ? v : top));
      const label = `${best.label} u${best.best.update - best.start}`;

      await step('RL training opens from the lab, on the best checkpoint', async () => {
        await open();
        await page.getByRole('link', { name: 'RL training' }).click();
        await expect(page).toHaveURL(/\/vampire-survivors\/rl$/);
        await expect(slider).toHaveAttribute('aria-valuetext', `${label} · mean ${clock(best.best.mean)}`);
      });

      await step('Slide to the first and last checkpoints', async () => {
        await slider.press('Home');
        await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(` · mean ${clock(evaluations[0][1])}$`));
        await slider.press('End');
        await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(` · mean ${clock(evaluations.at(-1)[1])}$`));
      });

      await step('Every version is in the table', async () => {
        await expect(page.getByRole('region', { name: 'Versions table' }).locator('tbody tr')).toHaveCount(
          versions.length,
        );
      });
    },
  },
};
