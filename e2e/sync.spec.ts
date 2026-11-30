import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addSubscription, nav } from './helpers';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

/** Faux Google : connexion immédiate et Drive en mémoire, partagé entre les « appareils ». */
function fakeGoogle() {
  const drive = { text: null as string | null, writes: 0 };

  async function install(context: BrowserContext) {
    await context.route('https://accounts.google.com/**', async (route) => {
      const url = new URL(route.request().url());
      const back = new URL(url.searchParams.get('redirect_uri')!);
      const params = new URLSearchParams({
        access_token: 'jeton-de-test',
        token_type: 'Bearer',
        expires_in: '3599',
        scope: DRIVE_SCOPE,
        state: url.searchParams.get('state')!,
      });
      await route.fulfill({ status: 302, headers: { location: `${back.href}#${params}` } });
    });
    await context.route('https://www.googleapis.com/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (req.headers()['authorization'] !== 'Bearer jeton-de-test') return route.fulfill({ status: 401, body: '{}' });
      if (url.pathname === '/drive/v3/about') {
        expect(url.searchParams.get('fields')).toBe('user(emailAddress,displayName)');
        return json({ user: { emailAddress: 'moi@gmail.com', displayName: 'Rafael Jeantin' } });
      }
      if (url.pathname === '/drive/v3/files' && req.method() === 'GET') {
        expect(url.searchParams.get('spaces')).toBe('appDataFolder');
        return json({ files: drive.text ? [{ id: 'f1' }] : [] });
      }
      if (url.pathname === '/drive/v3/files/f1' && url.searchParams.get('alt') === 'media') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: drive.text ?? '' });
      }
      if (url.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
        const body = req.postData() ?? '';
        const parts = body.split(/--abonnements[a-z0-9]+/);
        const meta = JSON.parse(parts[1]!.split('\r\n\r\n')[1]!);
        expect(meta).toMatchObject({ name: 'abonnements-sync.json', parents: ['appDataFolder'] });
        drive.text = parts[2]!.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
        drive.writes++;
        return json({ id: 'f1' });
      }
      if (url.pathname === '/upload/drive/v3/files/f1' && req.method() === 'PATCH') {
        drive.text = req.postData();
        drive.writes++;
        return json({ id: 'f1' });
      }
      return route.fulfill({ status: 404, body: '{}' });
    });
  }
  return { drive, install };
}

async function connect(page: Page) {
  await page.goto('/#/reglages');
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await expect(page.getByText('Connecté à Google : synchronisation activée')).toBeVisible();
  await expect(page.getByRole('main').getByText('moi@gmail.com')).toBeVisible();
  await expect(page.getByText(/^Synchronisé (à|il)/)).toBeVisible();
  // Prénom repris du compte Google (« Rafael Jeantin »), le champ était vide
  await expect(page.locator('#first-name')).toHaveValue('Rafael');
  // La carte du compte, en bas du menu (tablette et ordinateur), reflète la connexion
  const phone = (page.viewportSize()?.width ?? 0) <= 760;
  await expect(page.getByRole('link', { name: /^moi@gmail\.com : Synchronisé/ })).toHaveCount(phone ? 0 : 1);
}

test.describe('synchronisation Google Drive', () => {
  test.use({ serviceWorkers: 'block' });

  test('deux appareils : ajout, puis suppression, se propagent', async ({ browser }) => {
    const google = fakeGoogle();
    const ipadCtx = await browser.newContext();
    const phoneCtx = await browser.newContext();
    await google.install(ipadCtx);
    await google.install(phoneCtx);
    const ipad = await ipadCtx.newPage();
    const phone = await phoneCtx.newPage();

    // iPad : un abonnement, puis connexion
    await ipad.goto('/');
    await addSubscription(ipad, { name: 'Netflix', price: '13,49' });
    await connect(ipad);
    await expect.poll(() => google.drive.text ?? '').toContain('Netflix');
    await nav(ipad, 'Accueil');
    await expect(ipad.getByRole('heading', { level: 1 })).toContainText('Rafael');

    // Téléphone : se connecte et récupère Netflix
    await connect(phone);
    await nav(phone, 'Abonnements');
    await expect(phone.getByRole('button', { name: /Netflix/ })).toBeVisible();

    // Téléphone : supprime ; l'iPad le voit disparaître à la synchro suivante
    await phone.getByRole('button', { name: /Netflix/ }).click();
    await phone.getByRole('button', { name: 'Supprimer' }).click();
    await expect.poll(() => google.drive.text ?? '', { timeout: 10_000 }).not.toContain('"name":"Netflix"');
    await nav(ipad, 'Réglages');
    await ipad.getByRole('button', { name: 'Synchroniser maintenant' }).click();
    await nav(ipad, 'Abonnements');
    await expect(ipad.getByRole('heading', { name: 'Ta liste est vide' })).toBeVisible();

    await ipadCtx.close();
    await phoneCtx.close();
  });

  test('jeton expiré : « Reconnexion nécessaire », puis reconnexion', async ({ browser }) => {
    const google = fakeGoogle();
    const ctx = await browser.newContext();
    await google.install(ctx);
    const page = await ctx.newPage();
    await connect(page);
    // Simule l'expiration du jeton (et bloque le renouvellement silencieux automatique)
    await page.evaluate(() => {
      localStorage.setItem('abonnements.google.token', JSON.stringify({ accessToken: 'x', expiresAt: 0 }));
      localStorage.setItem('abonnements.google.silentAt', JSON.stringify(Date.now()));
    });
    await page.reload();
    await expect(page.getByRole('main').getByText('Reconnexion nécessaire')).toBeVisible();
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await expect(page.getByText(/^Synchronisé (à|il)/)).toBeVisible();
    await ctx.close();
  });

  test('jeton expiré : renouvellement silencieux automatique à l’ouverture', async ({ browser }) => {
    const google = fakeGoogle();
    const ctx = await browser.newContext();
    await google.install(ctx);
    let silentAsked = false;
    ctx.on('request', (r) => {
      if (r.url().startsWith('https://accounts.google.com/') && new URL(r.url()).searchParams.get('prompt') === 'none') silentAsked = true;
    });
    const page = await ctx.newPage();
    await connect(page);
    await page.evaluate(() => {
      localStorage.setItem('abonnements.google.token', JSON.stringify({ accessToken: 'x', expiresAt: 0 }));
      localStorage.removeItem('abonnements.google.silentAt');
    });
    await page.reload();
    await expect(page.getByText(/^Synchronisé (à|il)/)).toBeVisible();
    await expect(page.getByText('Connecté à Google : synchronisation activée')).toHaveCount(0); // silencieux
    expect(silentAsked).toBe(true);
    await ctx.close();
  });

  test('arrêter la synchronisation garde les données locales', async ({ browser }) => {
    const google = fakeGoogle();
    const ctx = await browser.newContext();
    await google.install(ctx);
    const page = await ctx.newPage();
    await page.goto('/');
    await addSubscription(page, { name: 'Spotify', price: '11,12' });
    await connect(page);
    await page.getByRole('button', { name: /Arrêter la synchronisation/ }).click();
    await page.getByRole('button', { name: 'Arrêter', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Se connecter avec Google' })).toBeVisible();
    await nav(page, 'Abonnements');
    await expect(page.getByRole('button', { name: /Spotify/ })).toBeVisible();
    await ctx.close();
  });
});
