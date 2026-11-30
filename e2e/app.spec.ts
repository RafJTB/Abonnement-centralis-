import { expect, test } from '@playwright/test';
import { addSubscription, clean, loadSamples, nav } from './helpers';

test.describe('premier lancement', () => {
  test('page vide puis premier abonnement', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Ajoute ton premier abonnement' })).toBeVisible();
    await addSubscription(page, { name: 'Netflix', price: '13,49' });
    await expect(page.getByText('Netflix ajouté')).toBeVisible();
    const hero = page.getByRole('region', { name: 'Coût de tes abonnements' });
    await expect.poll(async () => clean(await hero.textContent())).toContain('13,49 € par mois');
    await expect.poll(async () => clean(await hero.textContent())).toContain('161,88 €');
  });

  test('les données survivent au rechargement', async ({ page }) => {
    await page.goto('/');
    await addSubscription(page, { name: 'Spotify', price: '11,12' });
    await page.reload();
    await nav(page, 'Abonnements');
    await expect(page.getByRole('button', { name: /Spotify/ })).toBeVisible();
  });
});

test.describe('formulaire', () => {
  test('affiche les erreurs et met le focus sur le premier champ', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Ajouter un abonnement' }).first().click();
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByText('Donne un nom à cet abonnement.')).toBeVisible();
    await expect(page.getByText('Indique le prix.')).toBeVisible();
    await expect(page.getByLabel('Nom')).toBeFocused();
    await page.getByLabel('Prix').fill('9,999');
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByText('Montant invalide')).toBeVisible();
  });

  test('refuse un numéro de carte comme moyen de paiement', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Ajouter un abonnement' }).first().click();
    await page.getByText('Plus de détails').click();
    await page.getByLabel('Moyen de paiement').fill('4970 1012 3456 7890');
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByText(/jamais un numéro de carte/)).toBeVisible();
  });

  test('aperçu du coût mensuel pour un abonnement annuel', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Ajouter un abonnement' }).first().click();
    await page.getByLabel('Prix').fill('120');
    await page.getByRole('radio', { name: 'An', exact: true }).check();
    await expect(page.getByText(/Soit 10,00\s€ par mois/)).toBeVisible();
  });

  test('modifier un abonnement', async ({ page }) => {
    await loadSamples(page);
    await nav(page, 'Abonnements');
    await page.getByRole('button', { name: /Netflix/ }).click();
    await page.getByRole('button', { name: 'Modifier' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier l’abonnement' });
    await expect(dialog.getByLabel('Nom')).toHaveValue('Netflix');
    await dialog.getByLabel('Prix').fill('15,99');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('button', { name: /Netflix/ })).toContainText(/15,99/);
  });
});

test.describe('actions', () => {
  test('pause puis réactivation, avec mise à jour du total', async ({ page }) => {
    await loadSamples(page);
    const hero = page.getByRole('region', { name: 'Coût de tes abonnements' });
    const before = clean(await hero.textContent());
    await nav(page, 'Abonnements');
    await page.getByRole('button', { name: /Claude Pro/ }).click();
    await page.getByRole('button', { name: 'Mettre en pause' }).click();
    await expect(page.getByText('Claude Pro mis en pause')).toBeVisible();
    await expect(page.getByRole('dialog').getByText(/En pause depuis/)).toBeVisible();
    await page.keyboard.press('Escape');
    await nav(page, 'Accueil');
    await expect.poll(async () => clean(await hero.textContent())).not.toBe(before);
    await nav(page, 'Abonnements');
    await page.getByRole('button', { name: /Claude Pro/ }).click();
    await page.getByRole('button', { name: 'Réactiver' }).click();
    await page.keyboard.press('Escape');
    await nav(page, 'Accueil');
    await expect.poll(async () => clean(await hero.textContent())).toBe(before);
  });

  test('supprimer puis annuler', async ({ page }) => {
    await loadSamples(page);
    await nav(page, 'Abonnements');
    await page.getByRole('button', { name: /iCloud/ }).click();
    await page.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByRole('button', { name: /iCloud/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(page.getByRole('button', { name: /iCloud/ })).toBeVisible();
  });
});

test.describe('liste', () => {
  test('recherche insensible aux accents, filtres et tri', async ({ page }) => {
    await loadSamples(page);
    await nav(page, 'Abonnements');
    const list = page.getByRole('list', { name: 'Liste des abonnements' });
    await expect(list.getByRole('listitem')).toHaveCount(10);

    await page.getByRole('main').getByRole('searchbox').fill('telephone');
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('Forfait mobile');
    await page.getByRole('button', { name: 'Effacer la recherche' }).click();

    await page.getByRole('button', { name: /^Essais/ }).click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('Disney+');
    await page.getByRole('button', { name: /^En pause/ }).click();
    await expect(list).toContainText('Salle de sport');
    await page.getByRole('button', { name: /^Tous/ }).click();

    await page.getByRole('button', { name: 'Trier et filtrer par catégorie' }).click();
    await page.getByRole('radio', { name: 'Coût mensuel' }).check();
    await page.keyboard.press('Escape');
    await expect(list.getByRole('listitem').first()).toContainText('Panier bio'); // 65,22 €/mois lissé
    await expect(list.getByRole('listitem').last()).toContainText('Salle de sport'); // en pause : à la fin
  });

  test('Ctrl K place le curseur dans la recherche', async ({ page, isMobile }) => {
    test.skip(isMobile, 'raccourci clavier');
    await loadSamples(page);
    await nav(page, 'Abonnements');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('main').getByRole('searchbox')).toBeFocused();
  });
});

test.describe('réglages', () => {
  test('le thème choisi est conservé', async ({ page }) => {
    await page.goto('/');
    await nav(page, 'Réglages');
    await page.getByRole('radio', { name: 'Clair' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('radio', { name: 'Sombre' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('export JSON puis réimport en remplacement', async ({ page }) => {
    await loadSamples(page);
    await nav(page, 'Réglages');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Exporter une sauvegarde/ }).click(),
    ]);
    const path = await download.path();
    expect(download.suggestedFilename()).toMatch(/^abonnements-\d{4}-\d{2}-\d{2}\.json$/);
    await expect(page.getByText(/Dernière sauvegarde aujourd’hui/)).toBeVisible();

    // Efface tout puis réimporte
    await page.getByRole('button', { name: /Tout effacer/ }).click();
    await page.getByRole('button', { name: 'Effacer', exact: true }).click();
    await expect(page.getByText('Tous les abonnements ont été effacés')).toBeVisible();
    await page.locator('input[type=file]').setInputFiles(path!);
    await expect(page.getByText('10 abonnements prêts')).toBeVisible();
    await page.getByRole('button', { name: 'Importer', exact: true }).click();
    await expect(page.getByText(/Import terminé : 10 ajoutés/)).toBeVisible();
  });

  test('import CSV écrit à la main, avec une ligne invalide', async ({ page }) => {
    await page.goto('/');
    await nav(page, 'Réglages');
    const csv = 'Nom;Prix;Périodicité;Échéance;Catégorie\nSpotify;11,12;Mensuel;05/12/2030;Musique\nCassé;abc;Mensuel;05/12/2030;\n';
    await page.locator('input[type=file]').setInputFiles({ name: 'abos.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.getByText('1 abonnement prêt')).toBeVisible();
    await expect(page.getByText('1 ligne ignorée')).toBeVisible();
    await page.getByRole('button', { name: 'Importer', exact: true }).click();
    await nav(page, 'Abonnements');
    await expect(page.getByRole('button', { name: /Spotify/ })).toBeVisible();
  });

  test('retirer les exemples', async ({ page }) => {
    await loadSamples(page);
    await nav(page, 'Réglages');
    await page.getByRole('button', { name: /Retirer les exemples/ }).click();
    await nav(page, 'Accueil');
    await expect(page.getByRole('heading', { name: 'Ajoute ton premier abonnement' })).toBeVisible();
  });
});
