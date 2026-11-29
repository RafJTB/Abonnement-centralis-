import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  daysInMonth,
  diffDays,
  endOfMonth,
  isLeapYear,
  isValidISODate,
  todayISO,
} from '../src/domain/dates';

describe('années bissextiles', () => {
  it.each([
    [2024, true],
    [2025, false],
    [2028, true],
    [1900, false], // divisible par 100 mais pas par 400
    [2000, true], // divisible par 400
    [2100, false],
  ])('%i bissextile ? %s', (y, expected) => {
    expect(isLeapYear(y)).toBe(expected);
  });

  it('février compte 29 jours les années bissextiles', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
  });
});

describe('validation des dates', () => {
  it('refuse les dates qui n’existent pas', () => {
    expect(isValidISODate('2027-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-04-31')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('26-01-01')).toBe(false);
    expect(isValidISODate(20260101)).toBe(false);
  });
});

describe('ajout de mois avec ramenage en fin de mois', () => {
  it('31 janvier + 1 mois = 28 février (année normale)', () => {
    expect(addMonthsClamped('2027-01-31', 1)).toBe('2027-02-28');
  });
  it('31 janvier + 1 mois = 29 février (année bissextile)', () => {
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29');
  });
  it('31 janvier + 2 mois = 31 mars (on repart de la référence)', () => {
    expect(addMonthsClamped('2027-01-31', 2)).toBe('2027-03-31');
  });
  it('31 mars + 1 mois = 30 avril', () => {
    expect(addMonthsClamped('2026-03-31', 1)).toBe('2026-04-30');
  });
  it('passe l’année dans les deux sens', () => {
    expect(addMonthsClamped('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsClamped('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonthsClamped('2026-03-31', -13)).toBe('2025-02-28');
  });
  it('29 février + 12 mois = 28 février, + 48 mois = 29 février', () => {
    expect(addMonthsClamped('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonthsClamped('2028-02-29', 48)).toBe('2032-02-29');
  });
});

describe('jours', () => {
  it('traverse le changement d’heure sans décalage', () => {
    // Passage à l’heure d’été en France : 29 mars 2026
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    // Retour à l’heure d’hiver : 25 octobre 2026
    expect(addDays('2026-10-24', 7)).toBe('2026-10-31');
  });
  it('traverse le 29 février', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(diffDays('2028-01-01', '2029-01-01')).toBe(366);
  });
  it('date du jour selon l’heure locale', () => {
    expect(todayISO(new Date(2026, 10, 29, 23, 59))).toBe('2026-11-29');
    expect(todayISO(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});
