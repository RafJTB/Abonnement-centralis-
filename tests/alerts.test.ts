import { describe, expect, it } from 'vitest';
import { computeAlerts } from '../src/domain/alerts';
import { sub } from './fixtures';

const today = '2026-11-29';
const yearly = { unit: 'year', every: 1 } as const;

describe('alertes', () => {
  it('fin d’essai dans les 3 jours', () => {
    const s = sub({ name: 'Essai', trialEndDate: '2026-12-01', anchorDate: '2026-12-01' });
    expect(computeAlerts([s], today)).toEqual([
      expect.objectContaining({ kind: 'trial-end', date: '2026-12-01', daysLeft: 2 }),
    ]);
  });

  it('fin d’essai trop lointaine ou passée : rien', () => {
    expect(computeAlerts([sub({ trialEndDate: '2026-12-10' })], today)).toEqual([]);
    expect(computeAlerts([sub({ trialEndDate: '2026-11-28' })], today)).toEqual([]);
  });

  it('fin d’essai aujourd’hui : daysLeft = 0', () => {
    const [a] = computeAlerts([sub({ trialEndDate: today, anchorDate: today })], today);
    expect(a?.daysLeft).toBe(0);
  });

  it('renouvellement annuel dans les 14 jours', () => {
    const s = sub({ name: 'Annuel', period: yearly, anchorDate: '2025-12-10', priceCents: 9900 });
    expect(computeAlerts([s], today)).toEqual([
      expect.objectContaining({ kind: 'renewal', date: '2026-12-10', daysLeft: 11, amountCents: 9900 }),
    ]);
  });

  it('pas d’alerte de renouvellement pour un mensuel', () => {
    expect(computeAlerts([sub({ anchorDate: '2026-01-01' })], today)).toEqual([]);
  });

  it('abonnement en pause ou résilié : aucune alerte', () => {
    const paused = sub({ period: yearly, anchorDate: '2025-12-01', status: 'paused', pausedAt: '2026-06-01' });
    const cancelled = sub({ trialEndDate: '2026-11-30', status: 'cancelled', cancelledAt: '2026-11-20' });
    expect(computeAlerts([paused, cancelled], today)).toEqual([]);
  });

  it('essai annuel : une seule alerte (fin d’essai), pas de doublon', () => {
    const s = sub({ period: yearly, trialEndDate: '2026-12-01', anchorDate: '2026-12-01' });
    const alerts = computeAlerts([s], today);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.kind).toBe('trial-end');
  });

  it('respecte les délais personnalisés et trie par urgence', () => {
    const a = sub({ name: 'A', period: yearly, anchorDate: '2025-12-20' });
    const b = sub({ name: 'B', trialEndDate: '2026-12-05' });
    const alerts = computeAlerts([a, b], today, { trialDays: 7, renewalDays: 30 });
    expect(alerts.map((x) => x.name)).toEqual(['B', 'A']);
  });
});
