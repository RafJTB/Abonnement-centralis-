import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db/db';
import { createRepository, type SubscriptionInput } from '../src/db/repository';
import type { SyncStore } from '../src/sync/drive';
import { syncOnce } from '../src/sync/engine';
import { contentKey, emptyDoc, mergeDocs, parseSyncDoc, stableStringify, type SyncDoc } from '../src/sync/merge';
import { sub } from './fixtures';

/* ------------------------------------------------------------------ */
/* Fusion (logique pure)                                               */
/* ------------------------------------------------------------------ */

const doc = (patch: Partial<SyncDoc>): SyncDoc => ({ ...emptyDoc(new Date('2026-11-30T10:00:00Z')), ...patch });
const T = (h: number) => `2026-11-30T${String(h).padStart(2, '0')}:00:00.000Z`;

describe('fusion', () => {
  it('union des deux appareils', () => {
    const a = sub({ id: 'a', updatedAt: T(1) });
    const b = sub({ id: 'b', updatedAt: T(1) });
    const m = mergeDocs(doc({ subscriptions: [a] }), doc({ subscriptions: [b] }));
    expect(m.subscriptions.map((s) => s.id).sort()).toEqual(['a', 'b']);
  });

  it('la modification la plus récente gagne, dans les deux sens', () => {
    const old = sub({ id: 'x', priceCents: 1000, updatedAt: T(1) });
    const recent = { ...old, priceCents: 1500, updatedAt: T(2) };
    expect(mergeDocs(doc({ subscriptions: [old] }), doc({ subscriptions: [recent] })).subscriptions[0]!.priceCents).toBe(1500);
    expect(mergeDocs(doc({ subscriptions: [recent] }), doc({ subscriptions: [old] })).subscriptions[0]!.priceCents).toBe(1500);
  });

  it('une suppression se propage et ne revient pas', () => {
    const s = sub({ id: 'x', updatedAt: T(1) });
    const m = mergeDocs(doc({ tombstones: [{ id: 'x', kind: 'subscription', deletedAt: T(2) }] }), doc({ subscriptions: [s] }));
    expect(m.subscriptions).toEqual([]);
    expect(m.tombstones).toHaveLength(1);
  });

  it('une modification postérieure à la suppression ressuscite l’abonnement', () => {
    const s = sub({ id: 'x', updatedAt: T(3) });
    const m = mergeDocs(doc({ subscriptions: [s] }), doc({ tombstones: [{ id: 'x', kind: 'subscription', deletedAt: T(2) }] }));
    expect(m.subscriptions.map((x) => x.id)).toEqual(['x']);
  });

  it('les exemples de démo ne sont jamais synchronisés', () => {
    const m = mergeDocs(doc({ subscriptions: [sub({ id: 'exemple-1' }), sub({ id: 'vrai' })] }), null);
    expect(m.subscriptions.map((s) => s.id)).toEqual(['vrai']);
  });

  it('catégories : la plus récente gagne, les catégories par défaut (sans date) perdent', () => {
    const def = { id: 'cat-sport', name: 'Sport & santé', color: '#ee7fac', icon: 'heart' };
    const renamed = { ...def, name: 'Sport', updatedAt: T(1) };
    expect(mergeDocs(doc({ categories: [def] }), doc({ categories: [renamed] })).categories[0]!.name).toBe('Sport');
  });

  it('les délais d’alerte les plus récents gagnent', () => {
    const m = mergeDocs(
      doc({ alerts: { trialDays: 3, renewalDays: 14, updatedAt: T(1) } }),
      doc({ alerts: { trialDays: 7, renewalDays: 30, updatedAt: T(2) } }),
    );
    expect(m.alerts).toMatchObject({ trialDays: 7, renewalDays: 30 });
  });

  it('empreinte indépendante de l’ordre des clés et des éléments', () => {
    const a = sub({ id: 'a' });
    const b = sub({ id: 'b' });
    const reordered = Object.fromEntries(Object.entries(a).reverse()) as typeof a;
    expect(contentKey(doc({ subscriptions: [a, b] }))).toBe(contentKey(doc({ subscriptions: [b, reordered] })));
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
  });

  it('fichier distant : éléments invalides ignorés, version future refusée', () => {
    const text = JSON.stringify({ ...doc({}), subscriptions: [sub({ id: 'ok' }), { id: 'ko', priceCents: 'x' }] });
    expect(parseSyncDoc(text).subscriptions.map((s) => s.id)).toEqual(['ok']);
    expect(() => parseSyncDoc(JSON.stringify({ ...doc({}), schema: 99 }))).toThrow(/plus récente/);
    expect(() => parseSyncDoc('{"app":"autre"}')).toThrow();
  });
});

/* ------------------------------------------------------------------ */
/* Deux appareils, un faux Google Drive                                */
/* ------------------------------------------------------------------ */

function fakeDrive() {
  const state = { text: null as string | null, writes: 0 };
  const store: SyncStore = {
    async read() {
      return state.text ? { id: 'file-1', text: state.text } : null;
    },
    async write(text) {
      state.text = text;
      state.writes++;
      return 'file-1';
    },
    async whoAmI() {
      return { email: 'moi@gmail.com', name: 'Rafael Jeantin' };
    },
  };
  return { state, store };
}

const input = (name: string, overrides: Partial<SubscriptionInput> = {}): SubscriptionInput => ({
  name,
  priceCents: 999,
  period: { unit: 'month', every: 1 },
  anchorDate: '2026-12-05',
  categoryId: 'cat-streaming',
  ...overrides,
});

const dbs: AppDB[] = [];
let n = 0;
async function device() {
  const db = new AppDB(`sync-${++n}`);
  await db.open();
  dbs.push(db);
  return { db, repo: createRepository(db) };
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

const names = async (db: AppDB) => (await db.subscriptions.toArray()).map((s) => s.name).sort();
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('synchronisation entre appareils', () => {
  it('iPad ajoute, téléphone récupère', async () => {
    const { state, store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    await ipad.repo.addSubscription(input('Netflix'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    expect(await names(phone.db)).toEqual(['Netflix']);
    expect(state.writes).toBe(1); // le téléphone n'avait rien de nouveau : pas d'écriture inutile
  });

  it('les deux ajoutent hors ligne, tout se retrouve partout', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    await ipad.repo.addSubscription(input('Netflix'));
    await phone.repo.addSubscription(input('Spotify'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect(await names(ipad.db)).toEqual(['Netflix', 'Spotify']);
    expect(await names(phone.db)).toEqual(['Netflix', 'Spotify']);
  });

  it('une suppression sur un appareil supprime partout', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    const s = await ipad.repo.addSubscription(input('Netflix'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    await phone.repo.deleteSubscription(s.id);
    await syncOnce(phone.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect(await names(ipad.db)).toEqual([]);
    // et il ne revient pas à la synchro suivante
    await syncOnce(phone.db, store, null);
    expect(await names(phone.db)).toEqual([]);
  });

  it('annuler une suppression (toast) gagne aussi sur l’autre appareil', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    const s = await ipad.repo.addSubscription(input('Netflix'));
    await syncOnce(ipad.db, store, null);
    const removed = await ipad.repo.deleteSubscription(s.id);
    await syncOnce(ipad.db, store, null); // la suppression part sur Drive
    await tick();
    await ipad.repo.restoreSubscription(removed); // puis « Annuler »
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    expect(await names(phone.db)).toEqual(['Netflix']);
  });

  it('modification concurrente : la plus récente gagne', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    const s = await ipad.repo.addSubscription(input('Netflix'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    await ipad.repo.updateSubscription(s.id, input('Netflix', { priceCents: 1349 }));
    await tick();
    await phone.repo.updateSubscription(s.id, input('Netflix', { priceCents: 1599 }));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect((await ipad.db.subscriptions.get(s.id))!.priceCents).toBe(1599);
    expect((await phone.db.subscriptions.get(s.id))!.priceCents).toBe(1599);
  });

  it('catégorie supprimée sur un appareil : supprimée partout, abonnements dans « Autre »', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    const s = await ipad.repo.addSubscription(input('Netflix'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    await ipad.repo.deleteCategory('cat-streaming');
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    expect(await phone.db.categories.get('cat-streaming')).toBeUndefined();
    expect((await phone.db.subscriptions.get(s.id))!.categoryId).toBe('cat-autre');
  });

  it('les exemples restent sur l’appareil', async () => {
    const { state, store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    await ipad.repo.applyImport({ categories: [], issues: [], subscriptions: [{ ...sub({ id: 'exemple-1', name: 'Démo' }) }] }, 'merge');
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    expect(await names(phone.db)).toEqual([]);
    expect(await names(ipad.db)).toEqual(['Démo']);
    expect(state.text).not.toContain('exemple-1');
  });

  it('un fichier distant illisible n’est jamais écrasé', async () => {
    const { state, store } = fakeDrive();
    state.text = '{ corrompu';
    const ipad = await device();
    await ipad.repo.addSubscription(input('Netflix'));
    await expect(syncOnce(ipad.db, store, null)).rejects.toThrow();
    expect(state.text).toBe('{ corrompu');
    expect(await names(ipad.db)).toEqual(['Netflix']);
  });

  it('les délais d’alerte se synchronisent', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const phone = await device();
    await syncOnce(phone.db, store, null);
    await tick();
    await ipad.repo.updateSettings({ alerts: { trialDays: 7, renewalDays: 30 } });
    await syncOnce(ipad.db, store, null);
    await syncOnce(phone.db, store, null);
    expect((await phone.repo.getSettings()).alerts).toEqual({ trialDays: 7, renewalDays: 30 });
  });
});

describe('synchronisation des tickets de caisse', () => {
  const ticket = (store: string, totalCents = 1516) => ({
    store,
    date: '2026-11-25',
    totalCents,
    items: [{ id: `${store}-1`, label: 'Pain', priceCents: totalCents, category: 'boulangerie' as const }],
    source: 'scan' as const,
  });
  const stores = async (db: AppDB) => (await db.receipts.toArray()).map((r) => r.store).sort();

  it('un ticket scanné sur l’iPad arrive sur le PC', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const pc = await device();
    await ipad.repo.addReceipt(ticket('Carrefour'));
    await pc.repo.addReceipt(ticket('Lidl'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(pc.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect(await stores(pc.db)).toEqual(['Carrefour', 'Lidl']);
    expect(await stores(ipad.db)).toEqual(['Carrefour', 'Lidl']);
  });

  it('suppression propagée, puis annulation qui revient partout', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const pc = await device();
    const r = await ipad.repo.addReceipt(ticket('Carrefour'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(pc.db, store, null);
    await tick();
    const removed = await pc.repo.deleteReceipt(r.id);
    await syncOnce(pc.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect(await stores(ipad.db)).toEqual([]);
    await tick();
    await pc.repo.restoreReceipt(removed!);
    await syncOnce(pc.db, store, null);
    await syncOnce(ipad.db, store, null);
    expect(await stores(ipad.db)).toEqual(['Carrefour']);
  });

  it('la modification la plus récente d’un ticket gagne', async () => {
    const { store } = fakeDrive();
    const ipad = await device();
    const pc = await device();
    const r = await ipad.repo.addReceipt(ticket('Carrefour'));
    await syncOnce(ipad.db, store, null);
    await syncOnce(pc.db, store, null);
    await tick();
    await pc.repo.updateReceipt(r.id, { ...ticket('Carrefour Market'), totalCents: 2000 });
    await syncOnce(pc.db, store, null);
    await syncOnce(ipad.db, store, null);
    const got = await ipad.db.receipts.get(r.id);
    expect(got).toMatchObject({ store: 'Carrefour Market', totalCents: 2000 });
  });

  it('un appareil resté sur une ancienne version (fichier sans tickets) ne fait rien disparaître', async () => {
    const { state, store } = fakeDrive();
    const ipad = await device();
    await ipad.repo.addReceipt(ticket('Carrefour'));
    await syncOnce(ipad.db, store, null);
    // L'ancienne version réécrit le fichier sans la section « receipts »
    const old = JSON.parse(state.text!);
    delete old.receipts;
    state.text = JSON.stringify(old);
    await syncOnce(ipad.db, store, null);
    expect(await stores(ipad.db)).toEqual(['Carrefour']);
    expect(JSON.parse(state.text!).receipts).toHaveLength(1); // et le fichier est complété
  });

  it('fichier distant : tickets invalides ignorés', () => {
    const d = parseSyncDoc(
      JSON.stringify({ ...emptyDoc(), receipts: [{ id: 'ok', date: '2026-11-01', totalCents: 100, items: [] }, { id: 'ko', date: 'hier' }] }),
    );
    expect(d.receipts!.map((r) => r.id)).toEqual(['ok']);
  });
});
