import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { loadSamples, nav } from './helpers';

test('la légende de l’analyse rapide ouvre la liste filtrée', async ({ page }) => {
  await loadSamples(page);
  const donut = page.getByRole('region', { name: 'Analyse rapide' });
  await expect(donut.getByRole('button', { name: 'Alimentation : 41 %' })).toBeVisible();
  await donut.getByRole('button', { name: /^Streaming/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Abonnements');
  const list = page.getByRole('list', { name: 'Liste des abonnements' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: /Retirer le filtre/ }).click();
  await expect(list.getByRole('listitem')).toHaveCount(10);
});

test('panneau des alertes et délai personnalisé', async ({ page }) => {
  await loadSamples(page);
  await page.getByRole('button', { name: 'Alertes : 2' }).click();
  const dialog = page.getByRole('dialog', { name: 'Alertes' });
  await expect(dialog.getByText('Fin de l’essai Disney+')).toBeVisible();
  await expect(dialog.getByText('Renouvellement Amazon Prime')).toBeVisible();
  await dialog.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel(/Renouvellement annuel/).selectOption('7');
  await nav(page, 'Accueil');
  await expect(page.getByRole('button', { name: 'Alertes : 1' })).toBeVisible();
});

test('export calendrier .ics', async ({ page }) => {
  await loadSamples(page);
  await nav(page, 'Réglages');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Ajouter à mon calendrier/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const ics = readFileSync((await download.path())!, 'utf8');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10); // 9 actifs + 1 fin d'essai
  expect(ics).toContain('RRULE:FREQ=WEEKLY');
});

test('agenda : calendrier, sélection d’un jour et navigation', async ({ page }) => {
  await loadSamples(page);
  await nav(page, 'Agenda');
  const cal = page.getByRole('region', { name: /Calendrier de/ });
  const withCharge = cal.getByRole('button', { name: /1 prélèvement/ }).first();
  await withCharge.click();
  await expect(withCharge).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Tout le mois' })).toBeVisible();
  await page.getByRole('button', { name: 'Mois suivant' }).click();
  await expect(page.getByRole('button', { name: 'Tout le mois' })).toHaveCount(0);
  await expect(cal.getByRole('button', { name: /prélèvement/ }).first()).toBeVisible();
});

test('catégories : créer, renommer, supprimer', async ({ page }) => {
  await loadSamples(page);
  await nav(page, 'Réglages');
  await page.getByRole('button', { name: /^Catégories/ }).click();
  await page.getByRole('button', { name: 'Nouvelle catégorie' }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Streaming');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Une catégorie porte déjà ce nom.')).toBeVisible();
  await page.getByLabel('Nom', { exact: true }).fill('Banque');
  await page.getByRole('radio', { name: 'Vert' }).check();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('button', { name: /Banque/ })).toBeVisible();

  await page.getByRole('button', { name: /Musique/ }).click();
  await page.getByRole('button', { name: 'Supprimer la catégorie' }).click();
  await expect(page.getByText('1 abonnement passera dans « Autre ».')).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText(/1 abonnement déplacé dans « Autre »/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Musique/ })).toHaveCount(0);
});
