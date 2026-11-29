import { addDays, type ISODate } from '../domain/dates';
import type { Subscription } from '../domain/model';

export const SAMPLE_PREFIX = 'exemple-';

export const isSample = (s: Subscription) => s.id.startsWith(SAMPLE_PREFIX);

/** Exemples réalistes, datés autour d'aujourd'hui, pour explorer l'appli. */
export function sampleSubscriptions(today: ISODate): Subscription[] {
  const stamp = new Date().toISOString();
  const d = (n: number) => addDays(today, n);
  const base = { status: 'active' as const, createdAt: stamp, updatedAt: stamp };
  const list: Omit<Subscription, 'id' | 'status' | 'createdAt' | 'updatedAt'>[] = [
    { name: 'Netflix', priceCents: 1349, period: { unit: 'month', every: 1 }, anchorDate: d(6), categoryId: 'cat-streaming', paymentLabel: 'CB perso', cancelUrl: 'https://www.netflix.com/cancelplan' },
    { name: 'Spotify', priceCents: 1112, period: { unit: 'month', every: 1 }, anchorDate: d(1), categoryId: 'cat-musique', paymentLabel: 'PayPal' },
    { name: 'Claude Pro', priceCents: 2160, period: { unit: 'month', every: 1 }, anchorDate: d(13), categoryId: 'cat-logiciels', paymentLabel: 'CB perso' },
    { name: 'Forfait mobile', priceCents: 1599, period: { unit: 'month', every: 1 }, anchorDate: d(3), categoryId: 'cat-telecom', paymentLabel: 'Prélèvement' },
    { name: 'Amazon Prime', priceCents: 6990, period: { unit: 'year', every: 1 }, anchorDate: d(9), categoryId: 'cat-streaming', paymentLabel: 'CB perso' },
    { name: 'Assurance habitation', priceCents: 3600, period: { unit: 'month', every: 3 }, anchorDate: d(2), categoryId: 'cat-maison', paymentLabel: 'Prélèvement' },
    { name: 'Panier bio', priceCents: 1500, period: { unit: 'week', every: 1 }, anchorDate: d(3), categoryId: 'cat-alimentation' },
    { name: 'Disney+', priceCents: 999, period: { unit: 'month', every: 1 }, anchorDate: d(2), trialEndDate: d(2), categoryId: 'cat-streaming', note: 'À résilier si on ne regarde pas.' },
    { name: 'iCloud+', priceCents: 299, period: { unit: 'month', every: 1 }, anchorDate: d(21), categoryId: 'cat-cloud' },
    { name: 'Salle de sport', priceCents: 2990, period: { unit: 'month', every: 1 }, anchorDate: d(11), categoryId: 'cat-sport' },
  ];
  return list.map((s, i) => {
    const sub: Subscription = { ...base, ...s, id: `${SAMPLE_PREFIX}${i + 1}` };
    if (s.name === 'Salle de sport') return { ...sub, status: 'paused', pausedAt: d(-14) };
    return sub;
  });
}
