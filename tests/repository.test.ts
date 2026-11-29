import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db/db';
import { createRepository, type SubscriptionInput } from '../src/db/repository';
import { parseExportJSON } from '../src/domain/io/json';

let db: AppDB;
let repo: ReturnType<typeof createRepository>;
let n = 0;

const input = (overrides: Partial<SubscriptionInput> = {}): SubscriptionInput => ({
  name: 'Netflix',
  priceCents: 1349,
  period: { unit: 'month', every: 1 },
  anchorDate: '2026-12-05',
  categoryId: 'cat-streaming',
  ...overrides,
});

beforeEach(async () => {
  db = new AppDB(`test-${++n}`);
  await db.open();
  repo = createRepository(db);
});
afterEach(async () => {
  await db.delete();
});

describe('base locale', () => {
  it('crée les catégories et réglages par défaut', async () => {
    expect((await repo.listCategories()).length).toBe(10);
    expect((await repo.getSettings()).theme).toBe('system');
  });

  it('ajouter, modifier, supprimer, restaurer', async () => {
    const s = await repo.addSubscription(input({ note: 'à revoir' }));
    expect(s.status).toBe('active');

    const updated = await repo.updateSubscription(s.id, input({ priceCents: 1499 }));
    expect(updated.priceCents).toBe(1499);
    expect(updated.note).toBeUndefined(); // champ vidé = supprimé
    expect(updated.createdAt).toBe(s.createdAt);

    const removed = await repo.deleteSubscription(s.id);
    expect(await repo.listSubscriptions()).toEqual([]);
    await repo.restoreSubscription(removed);
    expect(await repo.listSubscriptions()).toHaveLength(1);
  });

  it('pause, résiliation, reprise', async () => {
    const s = await repo.addSubscription(input());
    const p = await repo.pauseSubscription(s.id, '2026-11-29');
    expect([p.status, p.pausedAt]).toEqual(['paused', '2026-11-29']);
    const c = await repo.cancelSubscription(s.id, '2026-11-30');
    expect([c.status, c.cancelledAt, c.pausedAt]).toEqual(['cancelled', '2026-11-30', undefined]);
    const r = await repo.resumeSubscription(s.id);
    expect([r.status, r.pausedAt, r.cancelledAt]).toEqual(['active', undefined, undefined]);
    expect(r.anchorDate).toBe('2026-12-05');
  });

  it('refuse une saisie invalide', async () => {
    await expect(repo.addSubscription(input({ name: '  ' }))).rejects.toThrow();
    await expect(repo.addSubscription(input({ priceCents: 9.99 }))).rejects.toThrow();
    await expect(repo.addSubscription(input({ cancelUrl: 'javascript:alert(1)' }))).rejects.toThrow();
    await expect(repo.addSubscription(input({ paymentLabel: '4970101234567890' }))).rejects.toThrow();
  });

  it('supprimer une catégorie range ses abonnements dans « Autre »', async () => {
    const s = await repo.addSubscription(input());
    await repo.deleteCategory('cat-streaming');
    expect((await repo.getSubscription(s.id)).categoryId).toBe('cat-autre');
    await expect(repo.deleteCategory('cat-autre')).rejects.toThrow();
  });
});

describe('import', () => {
  it('fusion : met à jour par identifiant et ajoute les nouveaux', async () => {
    const a = await repo.addSubscription(input({ name: 'A' }));
    const exported = parseExportJSON(await repo.exportJSON());
    exported.subscriptions[0] = { ...exported.subscriptions[0]!, priceCents: 999 };
    exported.subscriptions.push({ ...exported.subscriptions[0]!, id: 'nouveau', name: 'B' });

    const res = await repo.applyImport(exported, 'merge');
    expect(res).toEqual({ added: 1, updated: 1 });
    expect((await repo.getSubscription(a.id)).priceCents).toBe(999);
    expect(await repo.listSubscriptions()).toHaveLength(2);
  });

  it('remplacement : efface les abonnements existants', async () => {
    await repo.addSubscription(input({ name: 'Ancien' }));
    const other = createRepository(new AppDB(`test-other-${n}`));
    await other.addSubscription(input({ name: 'Nouveau' }));
    const data = parseExportJSON(await other.exportJSON());

    await repo.applyImport(data, 'replace');
    expect((await repo.listSubscriptions()).map((s) => s.name)).toEqual(['Nouveau']);
  });

  it('catégorie inconnue → « Autre »', async () => {
    const data = parseExportJSON(await repo.exportJSON());
    const s = await repo.addSubscription(input());
    await repo.deleteSubscription(s.id);
    await repo.applyImport({ ...data, subscriptions: [{ ...s, categoryId: 'disparue' }] }, 'merge');
    expect((await repo.getSubscription(s.id)).categoryId).toBe('cat-autre');
  });
});
