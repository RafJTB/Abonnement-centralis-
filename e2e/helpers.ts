import { expect, type Page } from '@playwright/test';

export function isoIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function nav(page: Page, name: 'Accueil' | 'Abonnements' | 'Agenda' | 'Courses' | 'Réglages') {
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name === 'Accueil' ? /Bonjour|Bonsoir/ : name);
}

export async function loadSamples(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explorer avec des exemples' }).click();
  await expect(page.getByRole('region', { name: 'Coût de tes abonnements' })).toBeVisible();
}

export async function addSubscription(
  page: Page,
  { name, price, days = 5, period }: { name: string; price: string; days?: number; period?: string },
) {
  await page.getByRole('button', { name: /Ajouter/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel abonnement' });
  await dialog.getByLabel('Nom').fill(name);
  await dialog.getByLabel('Prix').fill(price);
  await dialog.getByLabel('Prochain prélèvement').fill(isoIn(days));
  if (period) await dialog.getByRole('radio', { name: period, exact: true }).check();
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Texte sans espaces insécables, pour comparer des montants formatés. */
export const clean = (s: string | null) => (s ?? '').replace(/[  ]/g, ' ');
