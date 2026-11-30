import { expect, test, type Page } from '@playwright/test';
import { loadSamples, nav } from './helpers';

test.describe('barre latérale', () => {
  test.skip(({ isMobile }) => isMobile, 'tailles d’écran fixées dans chaque test');

  const navBox = async (page: Page) => (await page.getByRole('navigation', { name: 'Navigation principale' }).boundingBox())!;

  test('ordinateur : 258 px ouvert, 84 px réduit, choix mémorisé après rechargement', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    let box = await navBox(page);
    expect(Math.round(box.width)).toBe(258);
    expect([Math.round(box.x), Math.round(box.y)]).toEqual([14, 14]);
    expect(Math.round(box.height)).toBe(900 - 28);

    const toggle = page.getByRole('button', { name: 'Réduire le menu' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect.poll(async () => Math.round((await navBox(page)).width)).toBe(84);
    await expect(page.getByRole('button', { name: 'Ouvrir le menu' })).toHaveAttribute('aria-expanded', 'false');

    await page.reload();
    // Appliqué avant l'affichage : pas d'animation de 258 vers 84 au chargement
    expect(await page.evaluate(() => document.documentElement.dataset.nav)).toBe('collapsed');
    box = await navBox(page);
    expect(Math.round(box.width)).toBe(84);

    await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
    await expect.poll(async () => Math.round((await navBox(page)).width)).toBe(258);
    await page.reload();
    expect(Math.round((await navBox(page)).width)).toBe(258);
  });

  test('ordinateur : liens 228 × 44 ouvert, 66 × 56 réduit, rubriques masquées une fois réduit', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const link = page.getByRole('link', { name: 'Abonnements' });
    let b = (await link.boundingBox())!;
    expect([Math.round(b.width), Math.round(b.height)]).toEqual([228, 44]);
    await expect(page.getByText('Gestion', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Réduire le menu' }).click();
    await expect.poll(async () => Math.round((await link.boundingBox())!.width)).toBe(66);
    b = (await link.boundingBox())!;
    expect(Math.round(b.height)).toBe(56);
    await expect(page.getByText('Gestion', { exact: true })).toBeHidden();
    await expect(link).toContainText('Abos'); // libellé court
  });

  test('le compte reste visible en bas du menu (ouvert et réduit)', async ({ page }) => {
    for (const height of [900, 620]) {
      await page.setViewportSize({ width: 1440, height });
      await page.goto('/');
      const account = page.getByRole('link', { name: /Cet appareil/ });
      await expect(account).toBeVisible();
      const a = (await account.boundingBox())!;
      const n = await navBox(page);
      expect(a.y + a.height).toBeLessThanOrEqual(n.y + n.height);
      expect(n.y + n.height - (a.y + a.height)).toBeLessThan(20); // collé en bas
    }
    await page.getByRole('button', { name: 'Réduire le menu' }).click();
    await expect(page.getByRole('link', { name: /Cet appareil/ })).toBeVisible();
  });

  test('tablette : barre d’icônes de 84 px, pas de bouton pour réduire, cibles ≥ 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const box = await navBox(page);
        return [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)];
      })
      .toEqual([0, 0, 84, 820]);
    await expect(page.getByRole('button', { name: /Réduire le menu|Ouvrir le menu/ })).toBeHidden();
    for (const name of ['Accueil', 'Abonnements', 'Agenda', 'Réglages']) {
      const b = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
      expect(Math.round(b.height)).toBe(54);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toHaveAttribute('data-fits', 'true');
  });

  test('téléphone : barre en bas de 64 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto('/');
    const box = await navBox(page);
    expect(Math.round(box.height)).toBe(64);
    expect(Math.round(box.y + box.height)).toBe(760);
    expect(Math.round(box.width)).toBe(390);
  });

  test('aucune page ne déborde sur le côté (1440, 1180, 820 px)', async ({ page }) => {
    await loadSamples(page);
    for (const width of [1440, 1180, 820]) {
      await page.setViewportSize({ width, height: 900 });
      for (const name of ['Accueil', 'Abonnements', 'Agenda', 'Réglages'] as const) {
        await nav(page, name);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${name} à ${width} px`).toBeLessThanOrEqual(0);
      }
    }
    // Menu réduit aussi
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Réduire le menu' }).click();
    for (const name of ['Accueil', 'Abonnements'] as const) {
      await nav(page, name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
  });

  test('la pastille suit le lien actif', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await nav(page, 'Agenda');
    const pill = page.locator('.tab-pill');
    await expect
      .poll(async () => {
        const p = (await pill.boundingBox())!;
        const l = (await page.getByRole('link', { name: 'Agenda' }).boundingBox())!;
        return Math.abs(p.y - l.y) < 2 && Math.abs(p.height - l.height) < 2;
      })
      .toBe(true);
  });
});
