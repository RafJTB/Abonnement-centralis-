import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { loadSamples, nav } from './helpers';

for (const theme of ['dark', 'light'] as const) {
  test.describe(`accessibilité (thème ${theme === 'dark' ? 'sombre' : 'clair'})`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });

    test('0 violation sur toutes les pages et panneaux', async ({ page }) => {
      const check = async (where: string) => {
        await page.waitForTimeout(150);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        const summary = r.violations.map((v) => `${where} · ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
        expect(summary, summary.join('\n')).toEqual([]);
      };
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await check('vide');
      await loadSamples(page);
      await page.waitForTimeout(6000); // laisse partir le toast
      await check('accueil');
      await page.getByRole('button', { name: /^Alertes/ }).click();
      await check('alertes');
      await page.keyboard.press('Escape');
      await nav(page, 'Abonnements');
      await check('liste');
      await page.getByRole('button', { name: /Netflix/ }).click();
      await check('détail');
      await page.getByRole('button', { name: 'Modifier' }).click();
      await page.getByText('Plus de détails').click();
      await check('formulaire');
      await page.keyboard.press('Escape');
      await nav(page, 'Agenda');
      await check('agenda');
      await nav(page, 'Réglages');
      await check('réglages');
      await page.getByRole('button', { name: /^Catégories/ }).click();
      await check('catégories');
      await page.getByRole('button', { name: /Streaming/ }).click();
      await check('catégorie');
    });
  });
}
