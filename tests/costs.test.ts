import { describe, expect, it } from 'vitest';
import {
  annualCents,
  categoryBreakdown,
  monthCharges,
  monthlyCents,
  recurringTotals,
  upcomingCharges,
} from '../src/domain/costs';
import { DEFAULT_CATEGORIES } from '../src/domain/model';
import { sub } from './fixtures';

describe('conversion des périodicités', () => {
  it('mensuel', () => {
    expect(annualCents(999, { unit: 'month', every: 1 })).toBe(11988);
    expect(monthlyCents(999, { unit: 'month', every: 1 })).toBe(999);
  });
  it('trimestriel', () => {
    expect(annualCents(3000, { unit: 'month', every: 3 })).toBe(12000);
    expect(monthlyCents(3000, { unit: 'month', every: 3 })).toBe(1000);
  });
  it('annuel', () => {
    expect(annualCents(11900, { unit: 'year', every: 1 })).toBe(11900);
    expect(monthlyCents(11900, { unit: 'year', every: 1 })).toBe(992); // 991,67 → 992
  });
  it('hebdomadaire : 52,1775 semaines par an, pas 52 ni 4 par mois', () => {
    expect(annualCents(500, { unit: 'week', every: 1 })).toBe(26089); // 500 × 52,1775 = 26 088,75
    expect(monthlyCents(500, { unit: 'week', every: 1 })).toBe(2174); // et non 2000 (× 4)
  });
  it('toutes les 2 semaines, tous les 2 ans', () => {
    expect(annualCents(1000, { unit: 'week', every: 2 })).toBe(26089); // 26 088,75
    expect(annualCents(10000, { unit: 'year', every: 2 })).toBe(5000);
  });
  it('résultats toujours entiers', () => {
    for (const price of [1, 7, 333, 999, 1234, 99999]) {
      for (const period of [
        { unit: 'week', every: 1 },
        { unit: 'week', every: 3 },
        { unit: 'month', every: 1 },
        { unit: 'month', every: 7 },
        { unit: 'year', every: 1 },
        { unit: 'year', every: 3 },
      ] as const) {
        expect(Number.isInteger(annualCents(price, period))).toBe(true);
        expect(Number.isInteger(monthlyCents(price, period))).toBe(true);
      }
    }
  });
});

describe('totaux lissés', () => {
  it('additionne les annuels puis divise une seule fois', () => {
    // 3 abonnements annuels à 1 € : 3 × arrondi(8,33 c) = 24 c serait faux ; 300 / 12 = 25 c
    const subs = [1, 2, 3].map(() => sub({ priceCents: 100, period: { unit: 'year', every: 1 } }));
    expect(recurringTotals(subs, '2026-11-29').monthlyCents).toBe(25);
  });

  it('ignore les abonnements en pause et résiliés', () => {
    const subs = [
      sub({ priceCents: 1000 }),
      sub({ priceCents: 2000, status: 'paused', pausedAt: '2026-10-01' }),
      sub({ priceCents: 4000, status: 'cancelled', cancelledAt: '2026-10-01' }),
    ];
    const t = recurringTotals(subs, '2026-11-29');
    expect(t.monthlyCents).toBe(1000);
    expect(t.annualCents).toBe(12000);
    expect(t.activeCount).toBe(1);
  });

  it('isole la part des essais gratuits en cours', () => {
    const subs = [sub({ priceCents: 1000 }), sub({ priceCents: 500, trialEndDate: '2026-12-05' })];
    const t = recurringTotals(subs, '2026-11-29');
    expect(t.monthlyCents).toBe(1500);
    expect(t.trialMonthlyCents).toBe(500);
    expect(recurringTotals(subs, '2026-12-05').trialMonthlyCents).toBe(0);
  });

  it('aucun abonnement : zéro partout', () => {
    expect(recurringTotals([], '2026-11-29')).toEqual({
      annualCents: 0,
      monthlyCents: 0,
      trialMonthlyCents: 0,
      activeCount: 0,
    });
  });
});

describe('prélevé ce mois-ci', () => {
  const today = '2026-11-15';

  it('sépare le déjà prélevé et le reste à venir', () => {
    const subs = [
      sub({ name: 'A', priceCents: 1000, anchorDate: '2026-01-05' }), // 5 nov. : passé
      sub({ name: 'B', priceCents: 2000, anchorDate: '2026-01-15' }), // aujourd’hui : à venir
      sub({ name: 'C', priceCents: 500, anchorDate: '2026-01-30' }), // 30 nov. : à venir
    ];
    const m = monthCharges(subs, today);
    expect(m.paidCents).toBe(1000);
    expect(m.upcomingCents).toBe(2500);
    expect(m.totalCents).toBe(3500);
    expect(m.charges.map((c) => c.date)).toEqual(['2026-11-05', '2026-11-15', '2026-11-30']);
  });

  it('un hebdo tombe 4 ou 5 fois selon le mois', () => {
    const s = sub({ priceCents: 500, period: { unit: 'week', every: 1 }, anchorDate: '2026-11-02' });
    expect(monthCharges([s], '2026-11-15').totalCents).toBe(2500); // lundis 2, 9, 16, 23, 30
    expect(monthCharges([s], '2027-02-15').totalCents).toBe(2000); // 1, 8, 15, 22
  });

  it('un annuel ne compte que le mois de son échéance', () => {
    const s = sub({ priceCents: 11900, period: { unit: 'year', every: 1 }, anchorDate: '2025-11-20' });
    expect(monthCharges([s], '2026-11-01').totalCents).toBe(11900);
    expect(monthCharges([s], '2026-12-01').totalCents).toBe(0);
  });

  it('abonnement du 31 en février', () => {
    const s = sub({ priceCents: 1000, anchorDate: '2026-01-31' });
    const m = monthCharges([s], '2027-02-10');
    expect(m.charges.map((c) => c.date)).toEqual(['2027-02-28']);
  });

  it('mis en pause en cours de mois : les échéances d’avant restent comptées', () => {
    const s = sub({ priceCents: 1000, anchorDate: '2026-01-05', status: 'paused', pausedAt: '2026-11-10' });
    expect(monthCharges([s], today).paidCents).toBe(1000);
    expect(monthCharges([s], '2026-12-15').totalCents).toBe(0);
  });

  it('essai gratuit en cours : rien avant la fin de l’essai', () => {
    const s = sub({ priceCents: 1000, anchorDate: '2026-11-25', trialEndDate: '2026-11-25' });
    const m = monthCharges([s], '2026-11-01');
    expect(m.charges.map((c) => c.date)).toEqual(['2026-11-25']);
    const before = sub({ priceCents: 1000, anchorDate: '2026-11-05', trialEndDate: '2026-12-05' });
    expect(monthCharges([before], '2026-11-01').totalCents).toBe(0);
  });
});

describe('prochains prélèvements', () => {
  it('liste 30 jours, aujourd’hui inclus, triés par date', () => {
    const subs = [
      sub({ name: 'Mensuel', anchorDate: '2026-01-10' }),
      sub({ name: 'Annuel', period: { unit: 'year', every: 1 }, anchorDate: '2025-12-01' }),
      sub({ name: 'Pause', status: 'paused', pausedAt: '2026-11-01', anchorDate: '2026-01-02' }),
    ];
    const list = upcomingCharges(subs, '2026-11-29', 30);
    expect(list.map((c) => [c.date, c.subscriptionId])).toEqual([
      ['2026-12-01', subs[1]!.id],
      ['2026-12-10', subs[0]!.id],
    ]);
  });
});

describe('répartition par catégorie', () => {
  it('regroupe, trie et calcule les parts', () => {
    const subs = [
      sub({ categoryId: 'cat-streaming', priceCents: 1000 }),
      sub({ categoryId: 'cat-streaming', priceCents: 500 }),
      sub({ categoryId: 'cat-musique', priceCents: 12000, period: { unit: 'year', every: 1 } }),
      sub({ categoryId: 'cat-musique', priceCents: 99999, status: 'paused', pausedAt: '2026-01-01' }),
      sub({ categoryId: 'inconnue', priceCents: 500 }),
    ];
    const r = categoryBreakdown(subs, DEFAULT_CATEGORIES);
    expect(r.map((c) => [c.name, c.monthlyCents, c.count])).toEqual([
      ['Streaming', 1500, 2],
      ['Musique', 1000, 1],
      ['Sans catégorie', 500, 1],
    ]);
    expect(r.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1);
    expect(r[0]!.share).toBeCloseTo(0.5);
  });
});
