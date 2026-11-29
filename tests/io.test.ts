import { describe, expect, it } from 'vitest';
import { parseCSV, parseCSVRows, parseFlexibleDate, parsePeriod, toCSV } from '../src/domain/io/csv';
import { parseExportJSON, toExportJSON } from '../src/domain/io/json';
import { DEFAULT_CATEGORIES } from '../src/domain/model';
import { occurrencesBetween } from '../src/domain/recurrence';
import { sub } from './fixtures';

const NOW = new Date('2026-11-29T10:00:00Z');

describe('JSON', () => {
  it('aller-retour sans perte', () => {
    const subs = [
      sub({ name: 'Netflix', note: 'Compte famille', cancelUrl: 'https://www.netflix.com/cancelplan' }),
      sub({ status: 'paused', pausedAt: '2026-10-01', trialEndDate: '2026-02-01' }),
    ];
    const parsed = parseExportJSON(toExportJSON({ categories: DEFAULT_CATEGORIES, subscriptions: subs }, NOW));
    expect(parsed.issues).toEqual([]);
    expect(parsed.subscriptions).toEqual(subs);
    expect(parsed.categories).toEqual(DEFAULT_CATEGORIES);
  });

  it('ignore les éléments invalides un par un', () => {
    const text = JSON.stringify({
      app: 'abonnements',
      version: 1,
      categories: [],
      subscriptions: [sub(), { ...sub(), priceCents: 9.5 }, { ...sub(), cancelUrl: 'javascript:alert(1)' }],
    });
    const parsed = parseExportJSON(text);
    expect(parsed.subscriptions).toHaveLength(1);
    expect(parsed.issues.map((i) => i.row)).toEqual([2, 3]);
  });

  it('refuse un fichier étranger ou trop récent', () => {
    expect(() => parseExportJSON('pas du json')).toThrow(/JSON valide/);
    expect(() => parseExportJSON('{"foo":1}')).toThrow(/ne vient pas/);
    expect(() =>
      parseExportJSON(JSON.stringify({ app: 'abonnements', version: 99, subscriptions: [] })),
    ).toThrow(/plus récente/);
  });

  it('refuse un numéro de carte dans le moyen de paiement', () => {
    const text = JSON.stringify({
      app: 'abonnements',
      version: 1,
      subscriptions: [{ ...sub(), paymentLabel: '4970 1012 3456 7890' }],
    });
    expect(parseExportJSON(text).issues[0]?.message).toMatch(/numéro de carte/);
  });
});

describe('CSV : lecture bas niveau', () => {
  it('guillemets, séparateurs et retours à la ligne dans une cellule', () => {
    const rows = parseCSVRows('a;b;c\r\n"x;y";"il dit ""ok""";"ligne1\nligne2"\r\n');
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['x;y', 'il dit "ok"', 'ligne1\nligne2'],
    ]);
  });
  it('détecte la virgule comme séparateur', () => {
    expect(parseCSVRows('nom,prix\nA,"9,99"')).toEqual([
      ['nom', 'prix'],
      ['A', '9,99'],
    ]);
  });
  it('ignore le BOM et les lignes vides', () => {
    expect(parseCSVRows('﻿nom;prix\n\n\nA;1\n')).toEqual([
      ['nom', 'prix'],
      ['A', '1'],
    ]);
  });
});

describe('CSV : valeurs', () => {
  it('dates françaises et ISO', () => {
    expect(parseFlexibleDate('31/03/2026')).toBe('2026-03-31');
    expect(parseFlexibleDate('1/2/2028')).toBe('2028-02-01');
    expect(parseFlexibleDate('2026-03-31')).toBe('2026-03-31');
    expect(parseFlexibleDate('29/02/2027')).toBeNull();
    expect(parseFlexibleDate('03/31/2026')).toBeNull(); // format américain refusé
  });
  it('périodicités', () => {
    expect(parsePeriod('Mensuel')).toEqual({ unit: 'month', every: 1 });
    expect(parsePeriod('trimestriel')).toEqual({ unit: 'month', every: 3 });
    expect(parsePeriod('Annuel')).toEqual({ unit: 'year', every: 1 });
    expect(parsePeriod('Hebdomadaire')).toEqual({ unit: 'week', every: 1 });
    expect(parsePeriod('Tous les 2 mois')).toEqual({ unit: 'month', every: 2 });
    expect(parsePeriod('Toutes les 2 semaines')).toEqual({ unit: 'week', every: 2 });
    expect(parsePeriod('Tous les 2 ans')).toEqual({ unit: 'year', every: 2 });
    expect(parsePeriod('quotidien')).toBeNull();
  });
});

describe('CSV : export puis import', () => {
  it('redonne le même calendrier d’échéances', () => {
    const subs = [
      sub({ name: 'Le 31', anchorDate: '2026-01-31', priceCents: 1299, categoryId: 'cat-streaming' }),
      sub({
        name: 'Annuel',
        period: { unit: 'year', every: 1 },
        anchorDate: '2028-02-29',
        priceCents: 11900,
        paymentLabel: 'CB perso',
        note: 'Facture; à vérifier\n"important"',
      }),
      sub({ name: 'En pause', status: 'paused', pausedAt: '2026-10-01' }),
    ];
    const csv = toCSV(subs, DEFAULT_CATEGORIES, '2026-11-29');
    const back = parseCSV(csv, DEFAULT_CATEGORIES, NOW);
    expect(back.issues).toEqual([]);
    expect(back.categories).toEqual([]); // catégories reconnues par leur nom
    expect(back.subscriptions).toHaveLength(3);

    for (const [i, original] of subs.entries()) {
      const r = back.subscriptions[i]!;
      expect(r.id).toBe(original.id);
      expect(r.name).toBe(original.name);
      expect(r.priceCents).toBe(original.priceCents);
      expect(r.period).toEqual(original.period);
      expect(r.categoryId).toBe(original.categoryId);
      expect(r.status).toBe(original.status);
      expect(r.note).toBe(original.note);
      const range = ['2026-01-01', '2032-12-31'] as const;
      expect(occurrencesBetween(r.anchorDate, r.period, ...range)).toEqual(
        occurrencesBetween(original.anchorDate, original.period, ...range),
      );
    }
    expect(back.subscriptions[2]!.pausedAt).toBe('2026-10-01');
  });

  it('format Excel français : BOM, « ; », virgule décimale', () => {
    const csv = toCSV([sub({ priceCents: 999 })], DEFAULT_CATEGORIES, '2026-11-29');
    expect(csv.startsWith('﻿Identifiant;Nom;Prix (€)')).toBe(true);
    expect(csv).toContain(';9,99;Mensuel;');
  });

  it('neutralise les formules (injection CSV) puis les restitue', () => {
    const s = sub({ name: '=HYPERLINK("http://x")' });
    const csv = toCSV([s], DEFAULT_CATEGORIES, '2026-11-29');
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(parseCSV(csv, DEFAULT_CATEGORIES, NOW).subscriptions[0]!.name).toBe(s.name);
  });
});

describe('CSV : fichier écrit à la main', () => {
  it('colonnes minimales, dates françaises, nouvelle catégorie', () => {
    const csv = [
      'Nom;Prix;Périodicité;Échéance;Catégorie',
      'Spotify;11,12;mensuel;05/12/2026;Musique',
      'Salle de sport;29,90;Mensuel;01/12/2026;Fitness',
      'Box;  ;Mensuel;01/12/2026;',
      'Revue;45;Quotidien;01/12/2026;',
    ].join('\n');
    const r = parseCSV(csv, DEFAULT_CATEGORIES, NOW);
    expect(r.subscriptions.map((s) => [s.name, s.priceCents, s.anchorDate])).toEqual([
      ['Spotify', 1112, '2026-12-05'],
      ['Salle de sport', 2990, '2026-12-01'],
    ]);
    expect(r.subscriptions[0]!.categoryId).toBe('cat-musique');
    expect(r.categories.map((c) => c.name)).toEqual(['Fitness']);
    expect(r.subscriptions[1]!.categoryId).toBe(r.categories[0]!.id);
    expect(r.issues.map((i) => i.row)).toEqual([4, 5]);
  });

  it('signale une colonne obligatoire manquante', () => {
    expect(() => parseCSV('Nom;Prix\nA;1', DEFAULT_CATEGORIES)).toThrow(/Périodicité/);
  });
});
