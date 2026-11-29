import type { Subscription } from '../src/domain/model';

let counter = 0;

/** Fabrique un abonnement mensuel actif de 10 €, à personnaliser. */
export function sub(overrides: Partial<Subscription> = {}): Subscription {
  counter++;
  return {
    id: `s${counter}`,
    name: `Abonnement ${counter}`,
    priceCents: 1000,
    period: { unit: 'month', every: 1 },
    anchorDate: '2026-01-15',
    categoryId: 'cat-autre',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}
