import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { clean, nav } from './helpers';

test.describe('Courses : tickets de caisse', () => {
  test('scanner un ticket (lecture sur l’appareil), corriger une ligne, enregistrer', async ({ page }) => {
    await page.goto('/');
    await nav(page, 'Courses');
    await expect(page.getByRole('heading', { name: 'Scanne ton premier ticket' })).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: 'Scanner un ticket' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Scanner un ticket' });
    await dialog.getByLabel('Choisir une image du ticket').setInputFiles('e2e/fixtures/ticket.jpg');

    // Lecture locale : magasin, total et articles retrouvés, classés par rayon
    await expect(dialog.getByLabel('Magasin')).toHaveValue('Carrefour Market', { timeout: 60_000 });
    await expect(dialog.getByLabel('Total payé')).toHaveValue('15,16');
    await expect(dialog.getByLabel('Article 1', { exact: true })).toHaveValue(/Banane/i);
    await expect(dialog.getByLabel('Rayon de l’article 1')).toHaveValue('fruits-legumes');
    const labels = await dialog.locator('.receipt-line input:not(.price)').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(labels).toHaveLength(7);
    const douche = labels.findIndex((l) => /douche/i.test(l));
    await expect(dialog.getByLabel(`Rayon de l’article ${douche + 1}`)).toHaveValue('maison');

    // Si une ligne est mal lue, l'écart avec le total est signalé ; on la corrige
    const pates = labels.findIndex((l) => /spaghetti/i.test(l));
    await dialog.getByLabel(`Prix de l’article ${pates + 1}`).fill('0,95');
    await expect(dialog.getByText(/Somme des lignes : 15,16/)).toBeVisible();
    await expect(dialog.getByText(/écart de/)).toHaveCount(0);
    await expect(dialog.getByText('Texte lu sur la photo')).toBeVisible();

    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(/Ticket enregistré : 15,16/)).toBeVisible();
    const list = page.getByRole('main');
    await expect(list.getByRole('button', { name: /Carrefour Market/ })).toBeVisible();
    // Alimentaire = total sans le gel douche (2,49 €)
    await expect.poll(async () => clean(await list.textContent())).toContain('12,67 €');
  });

  test('saisie à la main, modification, suppression puis annulation', async ({ page }) => {
    await page.goto('/#/courses');
    await page.getByRole('main').getByRole('button', { name: /Saisir/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Nouveau ticket' });
    await dialog.getByLabel('Magasin').fill('Lidl');
    await dialog.getByLabel('Article 1', { exact: true }).fill('Pommes golden');
    await expect(dialog.getByLabel('Rayon de l’article 1')).toHaveValue('fruits-legumes');
    await dialog.getByLabel('Prix de l’article 1').fill('3,20');
    await dialog.getByRole('button', { name: 'Ajouter une ligne' }).click();
    await dialog.getByLabel('Article 2', { exact: true }).fill('Lessive');
    await dialog.getByLabel('Prix de l’article 2').fill('6,80');
    await expect(dialog.getByLabel('Rayon de l’article 2')).toHaveValue('maison');
    // Total vide : la somme des lignes est utilisée
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(/Ticket enregistré : 10,00/)).toBeVisible();

    const main = page.getByRole('main');
    await expect.poll(async () => clean(await main.textContent())).toContain('3,20 €'); // alimentaire du mois
    await main.getByRole('button', { name: /Lidl/ }).click();
    const edit = page.getByRole('dialog', { name: 'Ticket de caisse' });
    await edit.getByLabel('Magasin').fill('Lidl Bron');
    await edit.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(main.getByRole('button', { name: /Lidl Bron/ })).toBeVisible();

    await main.getByRole('button', { name: /Lidl Bron/ }).click();
    await page.getByRole('dialog', { name: 'Ticket de caisse' }).getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Scanne ton premier ticket' })).toBeVisible();
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(main.getByRole('button', { name: /Lidl Bron/ })).toBeVisible();
  });

  test('les tickets sont inclus dans la sauvegarde', async ({ page }) => {
    await page.goto('/#/courses');
    await page.getByRole('main').getByRole('button', { name: /Saisir/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Nouveau ticket' });
    await dialog.getByLabel('Magasin').fill('Monoprix');
    await dialog.getByLabel('Total payé').fill('42,00');
    await dialog.getByRole('button', { name: 'Retirer l’article 1' }).click();
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(/Ticket enregistré/)).toBeVisible();
    // Export via les réglages
    await nav(page, 'Réglages');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /Exporter une sauvegarde/ }).click();
    const file = await (await download).path();
    const content = JSON.parse(await readFile(file!, 'utf8'));
    expect(content.receipts).toHaveLength(1);
    expect(content.receipts[0]).toMatchObject({ store: 'Monoprix', totalCents: 4200 });
  });
});
