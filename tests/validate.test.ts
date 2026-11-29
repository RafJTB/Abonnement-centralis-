import { describe, expect, it } from 'vitest';
import { categorySchema, subscriptionSchema } from '../src/domain/model';
import { ValidationError } from '../src/domain/validate';
import { sub } from './fixtures';

describe('validateur', () => {
  it('ignore les clés inconnues et supprime les champs vides', () => {
    const r = subscriptionSchema.safeParse({ ...sub(), pirate: '<script>', note: '   ', paymentLabel: ' CB ' });
    expect(r.success).toBe(true);
    if (r.success) {
      expect('pirate' in r.data).toBe(false);
      expect('note' in r.data).toBe(false);
      expect(r.data.paymentLabel).toBe('CB');
    }
  });
  it('indique le chemin de l’erreur, y compris dans un sous-objet', () => {
    const r = subscriptionSchema.safeParse({ ...sub(), period: { unit: 'day', every: 1 } });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]!.path).toEqual(['period']);
  });
  it.each([
    ['prix décimal', { priceCents: 9.99 }],
    ['prix négatif', { priceCents: -1 }],
    ['date impossible', { anchorDate: '2027-02-29' }],
    ['statut inconnu', { status: 'archived' }],
    ['nom vide', { name: '   ' }],
    ['date nulle', { trialEndDate: null }],
  ])('refuse : %s', (_, patch) => {
    expect(subscriptionSchema.safeParse({ ...sub(), ...patch }).success).toBe(false);
  });
  it('parse() lève une ValidationError lisible', () => {
    expect(() => subscriptionSchema.parse({ ...sub(), name: '' })).toThrow(ValidationError);
    expect(() => subscriptionSchema.parse('pas un objet')).toThrow(/Objet attendu/);
  });
  it('catégories', () => {
    expect(categorySchema.safeParse({ id: 'x', name: 'Banque', color: '#00b894', icon: 'tag' }).success).toBe(true);
    expect(categorySchema.safeParse({ id: 'x', name: 'Banque', color: 'red', icon: 'tag' }).success).toBe(false);
  });
});
