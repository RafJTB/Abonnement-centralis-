import { expect, test, type Page } from '@playwright/test';
import { clean, loadSamples } from './helpers';

/** Ouvre l'assistant (tiroir sur mobile / ordinateur moyen) et renvoie son panneau. */
async function openAssistant(page: Page) {
  await page.getByRole('button', { name: 'Ouvrir l’assistant' }).click();
  const panel = page.getByRole('region', { name: 'Assistant' });
  await expect(panel).toBeVisible();
  return panel;
}

test('répond aux questions sur les dépenses, sans IA externe', async ({ page }) => {
  await loadSamples(page);
  const panel = await openAssistant(page);
  await panel.getByRole('button', { name: 'Combien je paie par mois ?' }).click();
  await expect.poll(async () => clean(await panel.textContent())).toContain('158,23 € par mois');
  await expect(panel.getByText('Local', { exact: true })).toBeVisible();

  await panel.getByLabel('Question pour l’assistant').fill('Mes essais gratuits');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: /Disney\+/ }).last()).toBeVisible();
});

test('@ propose les abonnements et ouvre la fiche', async ({ page }) => {
  await loadSamples(page);
  const panel = await openAssistant(page);
  const input = panel.getByLabel('Question pour l’assistant');
  await input.fill('Combien coûte @netf');
  const list = panel.getByRole('listbox', { name: 'Choisir un abonnement' });
  await expect(list.getByRole('option', { name: /Netflix/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue(/Netflix/);
  await page.keyboard.press('Enter');
  await expect.poll(async () => clean(await panel.textContent())).toContain('13,49 €');
  await panel.getByRole('button', { name: /^Netflix/ }).last().click();
  await expect(page.getByRole('dialog', { name: 'Netflix' })).toBeVisible();
});

test('grand écran : panneau de droite toujours visible', async ({ page, isMobile }) => {
  test.skip(isMobile, 'grand écran uniquement');
  await page.setViewportSize({ width: 1600, height: 900 });
  await loadSamples(page);
  const side = page.getByRole('complementary', { name: 'Analyse et assistant' });
  await expect(side.getByRole('region', { name: 'Analyse rapide' })).toBeVisible();
  await expect(side.getByRole('region', { name: 'Assistant' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ouvrir l’assistant' })).toHaveCount(0);
  // Seul le contenu central défile : le panneau reste en place
  const before = await side.boundingBox();
  await page.getByRole('main').evaluate((m) => m.scrollTo(0, 400));
  expect((await side.boundingBox())?.y).toBe(before?.y);
});
