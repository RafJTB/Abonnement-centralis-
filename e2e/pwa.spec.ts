import { expect, test } from '@playwright/test';
import { addSubscription, nav } from './helpers';

test.describe('PWA', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'service worker testé sur Chromium');

  test('fonctionne hors ligne après la première visite, données comprises', async ({ page, context, isMobile }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Le service worker prend le contrôle au rechargement suivant
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await addSubscription(page, { name: 'Hors ligne', price: '4,99' });

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Bonjour|Bonsoir/);
    await nav(page, 'Abonnements');
    await expect(
      isMobile ? page.getByRole('status').filter({ hasText: 'Hors ligne' }) : page.getByRole('button', { name: 'Hors ligne : ouvrir les réglages' }),
    ).toBeVisible();
    // Navigation directe vers une autre « page » hors ligne
    await page.goto('/#/agenda');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agenda');
    await context.setOffline(false);
  });

  test('manifeste valide et icônes disponibles', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m).toMatchObject({ name: 'Abonnements', lang: 'fr', display: 'standalone', start_url: './' });
    expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`)).toEqual([
      '192x192:any',
      '512x512:any',
      '512x512:maskable',
    ]);
    for (const icon of m.icons) expect((await request.get(icon.src)).headers()['content-type']).toContain('image/png');
    expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBe(true);
  });

  test('raccourci « Ajouter » de l’icône installée', async ({ page }) => {
    await page.goto('/#/ajouter');
    await expect(page.getByRole('dialog', { name: 'Nouvel abonnement' })).toBeVisible();
  });

  test('aucune violation de la politique de sécurité (CSP)', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Explorer avec des exemples' }).click();
    await nav(page, 'Abonnements');
    await nav(page, 'Agenda');
    await nav(page, 'Réglages');
    expect(violations).toEqual([]);
  });
});
