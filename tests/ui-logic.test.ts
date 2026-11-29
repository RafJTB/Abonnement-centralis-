import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../src/domain/model';
import { buildList, DEFAULT_LIST_OPTIONS, statusCounts } from '../src/features/subscriptions/listLogic';
import { emptyValues, inputFromValues, normalizeUrl, valuesFromSubscription } from '../src/features/subscriptions/formLogic';
import { initials, relativeDay } from '../src/features/format';
import { sub } from './fixtures';

const today = '2026-11-29';

describe('formulaire', () => {
  it('modifier un abonnement du 31 sans toucher la date garde le jour 31', () => {
    const s = sub({ anchorDate: '2026-01-31' });
    const v = valuesFromSubscription(s, today);
    expect(v.nextDate).toBe('2026-11-30'); // affichage ramené au 30
    const r = inputFromValues({ ...v, price: '12,00' }, s, today);
    expect(r.input?.anchorDate).toBe('2026-01-31');
    expect(r.input?.priceCents).toBe(1200);
  });

  it('changer la date ou la périodicité remplace la référence', () => {
    const s = sub({ anchorDate: '2026-01-31' });
    const v = valuesFromSubscription(s, today);
    expect(inputFromValues({ ...v, nextDate: '2026-12-15' }, s, today).input?.anchorDate).toBe('2026-12-15');
    expect(inputFromValues({ ...v, preset: 'yearly' }, s, today).input?.anchorDate).toBe('2026-11-30');
  });

  it('champs vides → absents, lien complété en https', () => {
    const r = inputFromValues(
      { ...emptyValues(), name: ' Netflix ', price: '13,49', nextDate: '2026-12-05', cancelUrl: 'netflix.com/cancel', note: '  ' },
      undefined,
      today,
    );
    expect(r.input).toEqual({
      name: 'Netflix',
      priceCents: 1349,
      period: { unit: 'month', every: 1 },
      anchorDate: '2026-12-05',
      categoryId: 'cat-autre',
      cancelUrl: 'https://netflix.com/cancel',
    });
  });

  it('erreurs de saisie', () => {
    const r = inputFromValues({ ...emptyValues(), preset: 'custom', customEvery: '0', hasTrial: true }, undefined, today);
    expect(Object.keys(r.errors ?? {}).sort()).toEqual(['customEvery', 'name', 'nextDate', 'price', 'trialEndDate']);
  });

  it('lien dangereux refusé', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBe('javascript:alert(1)');
    const r = inputFromValues({ ...emptyValues(), name: 'X', price: '1', nextDate: today, cancelUrl: 'javascript:alert(1)' }, undefined, today);
    expect(r.errors?.cancelUrl).toBeDefined();
  });
});

describe('liste', () => {
  const subs = [
    sub({ name: 'Été', priceCents: 500, anchorDate: '2026-12-10', categoryId: 'cat-musique' }),
    sub({ name: 'Abc', priceCents: 3000, anchorDate: '2026-12-02', categoryId: 'cat-streaming', note: 'famille' }),
    sub({ name: 'Pause', priceCents: 9000, status: 'paused', pausedAt: '2026-11-01' }),
    sub({ name: 'Essai', priceCents: 100, trialEndDate: '2026-12-01', anchorDate: '2026-12-01' }),
  ];
  const names = (o = {}) => buildList(subs, DEFAULT_CATEGORIES, { ...DEFAULT_LIST_OPTIONS, ...o }, today).map((i) => i.sub.name);

  it('tri par échéance, arrêtés en dernier', () => {
    expect(names()).toEqual(['Essai', 'Abc', 'Été', 'Pause']);
  });
  it('tri par coût et par nom (accents)', () => {
    expect(names({ sort: 'price' })).toEqual(['Abc', 'Été', 'Essai', 'Pause']);
    expect(names({ sort: 'name' })).toEqual(['Abc', 'Essai', 'Été', 'Pause']);
  });
  it('recherche dans le nom, la catégorie et la note, sans accents', () => {
    expect(names({ query: 'ete' })).toEqual(['Été']);
    expect(names({ query: 'MUSIQUE' })).toEqual(['Été']);
    expect(names({ query: 'famil' })).toEqual(['Abc']);
  });
  it('filtres et compteurs', () => {
    expect(names({ status: 'trial' })).toEqual(['Essai']);
    expect(names({ status: 'paused' })).toEqual(['Pause']);
    expect(names({ categoryId: 'cat-streaming' })).toEqual(['Abc']);
    expect(statusCounts(subs, today)).toEqual({ all: 4, active: 3, trial: 1, paused: 1, cancelled: 0 });
  });
});

describe('affichage', () => {
  it('jours relatifs', () => {
    expect(relativeDay('2026-11-29', today)).toBe("Aujourd'hui");
    expect(relativeDay('2026-11-30', today)).toBe('Demain');
    expect(relativeDay('2026-12-01', today)).toBe('Mar. 1 déc.');
    expect(relativeDay('2026-12-20', today)).toBe('20 déc.');
    expect(relativeDay('2027-01-05', today)).toBe('5 janv. 2027');
  });
  it('initiales', () => {
    expect(initials('Netflix')).toBe('N');
    expect(initials('Amazon Prime')).toBe('AP');
    expect(initials('iCloud+')).toBe('I');
  });
});
