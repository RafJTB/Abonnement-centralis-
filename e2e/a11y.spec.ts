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
      const openBtn = page.getByRole('button', { name: 'Ouvrir l’assistant' });
      if (await openBtn.isVisible()) await openBtn.click();
      await page.getByRole('button', { name: 'Combien je paie par mois ?' }).click();
      await page.getByLabel('Question pour l’assistant').fill('@net');
      await check('assistant');
      await page.keyboard.press('Escape');
      if (await page.getByRole('dialog').isVisible()) await page.keyboard.press('Escape');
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
      await nav(page, 'Courses');
      await check('courses vide');
      await page.getByRole('main').getByRole('button', { name: /Saisir/ }).first().click();
      await page.getByRole('dialog', { name: 'Nouveau ticket' }).getByLabel('Article 1', { exact: true }).fill('Pain');
      await page.getByRole('dialog', { name: 'Nouveau ticket' }).getByLabel('Prix de l’article 1').fill('1,20');
      await check('ticket');
      await page.getByRole('dialog', { name: 'Nouveau ticket' }).getByRole('button', { name: 'Enregistrer' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
      await page.waitForTimeout(6000); // laisse partir le toast
      await check('courses');
      await nav(page, 'Réglages');
      await check('réglages');
      await page.getByRole('button', { name: /^Catégories/ }).click();
      await check('catégories');
      await page.getByRole('main').getByRole('button', { name: /Streaming/ }).click();
      await check('catégorie');
    });

    test('0 violation sur grand écran (panneau de droite)', async ({ page, isMobile }) => {
      test.skip(isMobile, 'grand écran uniquement');
      await page.setViewportSize({ width: 1600, height: 900 });
      await loadSamples(page);
      await page.waitForTimeout(6000);
      await page.getByRole('button', { name: 'Prochains prélèvements', exact: true }).click();
      await page.waitForTimeout(150);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      const summary = r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
      expect(summary, summary.join('\n')).toEqual([]);
    });
  });
}
