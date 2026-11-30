import { expect, test, type Page } from '@playwright/test';
import { clean, loadSamples } from './helpers';

/** Ouvre l'assistant (tiroir sur mobile / ordinateur moyen) et renvoie son panneau. */
async function openAssistant(page: Page) {
  // Sur téléphone, un bouton l'ouvre ; dès 761 px, il est toujours affiché
  const btn = page.getByRole('button', { name: 'Ouvrir l’assistant' });
  if (await btn.isVisible()) await btn.click();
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

// Mesures relevées sur le Transcripteur IA (mêmes blocs, mêmes écrans)
for (const [w, h, tileW, tileH, listH, assistantH] of [
  [1920, 1080, 295, 85, 463, 752],
  [1440, 900, 175, 105, 263, 572],
] as const) {
  test(`accueil ${w}×${h} : dimensions du Transcripteur, page à hauteur d'écran`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'grand écran uniquement');
    await page.setViewportSize({ width: w, height: h });
    await loadSamples(page);
    // Laisse finir l'animation d'entrée de la page
    await expect.poll(async () => Math.round((await page.locator('.hero-card').boundingBox())!.y)).toBe(78);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const near = (a: number, b: number, tol = 3) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThanOrEqual(tol);
    const top = await box('.topbar');
    near(top.height, 78);
    const search = await box('.topsearch');
    near(search.width, 560);
    near(search.height, 46);
    const hero = await box('.hero-card');
    near(hero.height, 190);
    near(hero.y, 78);
    near(hero.x, 296);
    const kpi = await box('.kpi');
    near(kpi.width, tileW);
    near(kpi.height, tileH, 8); // dépend de la longueur des textes
    near((await box('.panel-up')).height, listH, 8);
    const insights = await box('.panel-insights');
    near(insights.height, 204);
    const quick = await box('.side .quick');
    near(quick.width, 360);
    near(quick.height, 216);
    const assistant = await box('.side .assistant');
    near(assistant.height, assistantH);
    // Bas d'Insights et d'Assistant alignés à 18 px du bas ; la page ne défile pas
    near(insights.y + insights.height, h - 18);
    near(assistant.y + assistant.height, h - 18);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(h);
    expect(await page.locator('.main').evaluate((m) => m.scrollHeight - m.clientHeight)).toBeLessThanOrEqual(1);
  });
}

test('en-tête : déplier le menu ne relance pas la lumière et ne la perd pas', async ({ page, isMobile }) => {
  test.skip(isMobile, 'menu latéral sur ordinateur');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loadSamples(page);
  const progress = () =>
    page.evaluate(() => Number(document.querySelector('.hero-trail path')?.getAnimations()[0]?.currentTime ?? -1));
  await expect.poll(progress).toBeGreaterThan(1500);
  // Heure d'apparition de chaque « +montant »
  await page.evaluate(() => {
    (window as unknown as { pops: number[] }).pops = [];
    new MutationObserver((m) =>
      m.forEach((r) =>
        r.addedNodes.forEach((n) => {
          if ((n as Element).classList?.contains('hero-pop')) (window as unknown as { pops: number[] }).pops.push(performance.now());
        }),
      ),
    ).observe(document.querySelector('.hero-art')!, { childList: true });
  });
  for (const gap of [230, 80, 400]) {
    await page.getByRole('button', { name: /Réduire le menu|Ouvrir le menu/ }).click();
    await page.waitForTimeout(gap);
    await page.getByRole('button', { name: /Réduire le menu|Ouvrir le menu/ }).click();
    await page.waitForTimeout(700);
    // Calque sous la tuile + calque devant : toujours là
    await expect(page.locator('.hero-trail')).toHaveCount(2);
    // La lumière reprend où elle était : elle ne retombe pas dans la pause de départ (1,2 s)
    expect(await progress()).toBeGreaterThan(1200);
  }
  // Pas de rafale : les prix déjà dépassés ne réapparaissent pas tous d'un coup à la reprise
  const pops = await page.evaluate(() => (window as unknown as { pops: number[] }).pops);
  const burst = Math.max(0, ...pops.map((t) => pops.filter((x) => x >= t && x < t + 120).length));
  expect(burst).toBeLessThanOrEqual(2);
});
