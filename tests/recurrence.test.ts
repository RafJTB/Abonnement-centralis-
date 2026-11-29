import { describe, expect, it } from 'vitest';
import {
  billingWindow,
  chargeDatesBetween,
  nextChargeDate,
  nextOccurrence,
  occurrencesBetween,
} from '../src/domain/recurrence';
import { sub } from './fixtures';

const monthly = { unit: 'month', every: 1 } as const;
const quarterly = { unit: 'month', every: 3 } as const;
const weekly = { unit: 'week', every: 1 } as const;
const yearly = { unit: 'year', every: 1 } as const;

describe('échéances en fin de mois', () => {
  it('un abonnement du 31 revient au 31 après février', () => {
    expect(occurrencesBetween('2027-01-31', monthly, '2027-01-01', '2027-06-30')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
      '2027-06-30',
    ]);
  });

  it('tient compte du 29 février en année bissextile', () => {
    expect(occurrencesBetween('2028-01-31', monthly, '2028-02-01', '2028-03-31')).toEqual([
      '2028-02-29',
      '2028-03-31',
    ]);
  });

  it('le calendrier est le même quel que soit le point de départ du calcul', () => {
    // Référence au 31 mai : en remontant le temps, on retombe bien au 31 janvier
    expect(occurrencesBetween('2027-05-31', monthly, '2027-01-01', '2027-03-31')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
  });

  it('trimestriel depuis le 30 novembre', () => {
    expect(occurrencesBetween('2026-11-30', quarterly, '2026-11-01', '2027-12-31')).toEqual([
      '2026-11-30',
      '2027-02-28',
      '2027-05-30',
      '2027-08-30',
      '2027-11-30',
    ]);
  });
});

describe('années bissextiles', () => {
  it('annuel au 29 février : 28 février les années normales', () => {
    expect(occurrencesBetween('2028-02-29', yearly, '2028-01-01', '2032-12-31')).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('hebdomadaire à travers le 29 février', () => {
    expect(occurrencesBetween('2028-02-22', weekly, '2028-02-20', '2028-03-10')).toEqual([
      '2028-02-22',
      '2028-02-29',
      '2028-03-07',
    ]);
  });
});

describe('prochaine échéance', () => {
  it('le jour même compte comme prochaine échéance', () => {
    expect(nextOccurrence('2026-01-15', monthly, '2026-11-15')).toBe('2026-11-15');
  });
  it('sinon la suivante', () => {
    expect(nextOccurrence('2026-01-15', monthly, '2026-11-16')).toBe('2026-12-15');
  });
  it('fonctionne avec une référence dans le futur', () => {
    expect(nextOccurrence('2027-06-10', monthly, '2026-11-29')).toBe('2026-12-10');
  });
  it('toutes les 2 semaines', () => {
    expect(nextOccurrence('2026-11-02', { unit: 'week', every: 2 }, '2026-11-17')).toBe('2026-11-30');
  });
  it('reste rapide sur une référence très ancienne', () => {
    expect(nextOccurrence('1990-03-31', monthly, '2026-11-29')).toBe('2026-11-30');
    expect(nextOccurrence('1990-01-01', weekly, '2026-11-29')).toBe('2026-11-30'); // lundis
  });
});

describe('fenêtre de facturation', () => {
  it('pas de prélèvement avant la date de début', () => {
    const s = sub({ anchorDate: '2026-01-10', startDate: '2026-03-01' });
    expect(chargeDatesBetween(s, '2026-01-01', '2026-04-30')).toEqual(['2026-03-10', '2026-04-10']);
  });

  it('essai gratuit : premier prélèvement le jour de fin d’essai', () => {
    const s = sub({ anchorDate: '2026-12-12', trialEndDate: '2026-12-12' });
    expect(chargeDatesBetween(s, '2026-11-01', '2027-01-31')).toEqual(['2026-12-12', '2027-01-12']);
    expect(nextChargeDate(s, '2026-11-29')).toBe('2026-12-12');
  });

  it('en pause : rien à partir de la date de pause', () => {
    const s = sub({ anchorDate: '2026-01-05', status: 'paused', pausedAt: '2026-11-10' });
    expect(chargeDatesBetween(s, '2026-10-01', '2026-12-31')).toEqual(['2026-10-05', '2026-11-05']);
    expect(nextChargeDate(s, '2026-11-29')).toBeUndefined();
  });

  it('en pause le jour même d’une échéance : elle n’est pas prélevée', () => {
    const s = sub({ anchorDate: '2026-01-05', status: 'paused', pausedAt: '2026-11-05' });
    expect(chargeDatesBetween(s, '2026-11-01', '2026-11-30')).toEqual([]);
  });

  it('en pause sans date : aucun prélèvement', () => {
    const s = sub({ status: 'paused' });
    expect(billingWindow(s)).toBeNull();
    expect(chargeDatesBetween(s, '2026-01-01', '2026-12-31')).toEqual([]);
  });

  it('résilié : mêmes règles que la pause', () => {
    const s = sub({ anchorDate: '2026-01-20', status: 'cancelled', cancelledAt: '2026-03-01' });
    expect(chargeDatesBetween(s, '2026-01-01', '2026-12-31')).toEqual(['2026-01-20', '2026-02-20']);
  });

  it('pause avant le début : aucun prélèvement', () => {
    const s = sub({ startDate: '2026-06-01', status: 'paused', pausedAt: '2026-05-01' });
    expect(billingWindow(s)).toBeNull();
  });
});
