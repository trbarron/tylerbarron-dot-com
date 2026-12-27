// Pokémon fight journeys. Feature notes: .claude/skills/verify-page/features/pokemon-fight.md
//
//   npm run verify -- --journey pokemon-fight
//
// The battles are real and random, so the steps check what is true of every battle.

/** Plays the first available choice each time until the battle ends. */
async function playOut(page, expect) {
  const over = page.getByRole('button', { name: 'Rematch' });
  const skip = page.getByRole('button', { name: 'Skip' });
  const choices = page.getByRole('tabpanel').getByRole('button');
  let turns = 0;
  while (!(await over.isVisible())) {
    expect(turns++).toBeLessThan(250);
    // Either the battle waits for a choice, or it shows a turn that can be skipped.
    await expect(
      over
        .or(skip.and(page.locator(':enabled')))
        .or(choices.and(page.locator(':enabled')))
        .first(),
    ).toBeVisible();
    const button = (await choices
      .first()
      .isEnabled({ timeout: 100 })
      .catch(() => false))
      ? choices.first()
      : skip;
    await button.click({ timeout: 500 }).catch(() => {}); // the turn can end between the check and the click
  }
}

export default {
  route: '/pokemon-cup/fight',
  journeys: {
    battle: async ({ page, step, open, expect }) => {
      const pick = (name) => page.getByRole('button', { name: new RegExp(`^(Lead|\\d)?\\s*${name}`) });

      await step('Choose the easy bot and the Power squad', async () => {
        await open();
        await page.getByRole('radio', { name: 'Easy' }).click();
        await page.getByRole('radio', { name: 'Power' }).click();
        await expect(page.getByText('Max Damage Max')).toBeVisible();
        await page.getByRole('button', { name: 'Start' }).click();
        await expect(page.getByRole('heading', { name: 'Pick four' })).toBeVisible();
      });

      await step('Pick four: the first leads, and a fifth cannot be added', async () => {
        await expect(page.getByRole('button', { name: 'Battle' })).toBeDisabled();
        for (const name of ['Lapras', 'Arcanine', 'Scyther', 'Hypno']) await pick(name).click();
        await expect(pick('Lapras')).toContainText('Lead');
        await expect(pick('Nidoking')).toBeDisabled();
        await page.getByRole('button', { name: 'Battle' }).click();
      });

      await step('Turn 1: Lapras is out, with its four moves', async () => {
        await expect(page.getByText('Lapras, go!').first()).toBeVisible();
        const moves = page.getByRole('tabpanel', { name: 'Moves' }).getByRole('button');
        await expect(moves).toHaveCount(4, { timeout: 15_000 });
        await expect(moves.first()).toBeEnabled({ timeout: 15_000 });
        await expect(page.getByText('What will Lapras do?').first()).toBeVisible();
      });

      await step('Info: what the battle has shown of the other side', async () => {
        await page.getByRole('tab', { name: 'Info' }).click();
        const info = page.getByRole('tabpanel', { name: 'Info' });
        await expect(info.getByText('4 unknown', { exact: true })).toBeVisible();
        await expect(info.getByText('Not seen')).toHaveCount(5);
        await expect(info.getByText('Moves first')).toBeVisible();
      });

      await step('Switch: the three other picks, then Scyther comes in', async () => {
        await page.getByRole('tab', { name: 'Switch' }).click();
        const others = page.getByRole('tabpanel', { name: 'Switch' }).getByRole('button');
        await expect(others).toHaveCount(3);
        await others.filter({ hasText: 'Scyther' }).click();
        await expect(page.getByText('Scyther, go!').first()).toBeVisible();
      });

      await step('Play to the end: a result and a rematch', async () => {
        await playOut(page, expect);
        await expect(page.getByRole('heading', { name: /^(You win|Max Damage Max wins|Tie)/i })).toBeVisible();
      });

      await step('Rematch: back to picking with the same squad', async () => {
        await page.getByRole('button', { name: 'Rematch' }).click();
        await expect(pick('Lapras')).toBeVisible();
      });
    },

    'custom-squad': async ({ page, step, open, expect }) => {
      await step('Choose six species', async () => {
        await open();
        await page.getByRole('radio', { name: 'Custom' }).click();
        await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
        for (const name of ['Venusaur', 'Raichu', 'Haunter', 'Mr. Mime', 'Quagsire', 'Metang'])
          await page.getByRole('button', { name, exact: true }).click();
        await expect(page.getByRole('button', { name: 'Absol', exact: true })).toBeDisabled();
        await page.getByRole('button', { name: 'Start' }).click();
        await expect(page.getByRole('button', { name: /^Mr\. Mime/ })).toBeVisible();
      });

      await step('Leave during the battle: setup is back with the custom squad kept', async () => {
        for (const name of ['Haunter', 'Quagsire', 'Metang', 'Raichu'])
          await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
        await page.getByRole('button', { name: 'Battle' }).click();
        await expect(page.getByText('Haunter, go!').first()).toBeVisible();
        await page.getByRole('button', { name: 'Leave' }).click();
        await page.getByRole('dialog', { name: 'Leave this battle?' }).getByRole('button', { name: 'Leave' }).click();
        await expect(page.getByRole('radio', { name: 'Custom' })).toBeChecked();
        await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
      });
    },
  },
};
