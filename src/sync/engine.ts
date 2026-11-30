/**
 * Une passe de synchronisation : lire le fichier distant, fusionner, appliquer en local,
 * réécrire le fichier si besoin. Indépendant de Google (le stockage est injecté).
 */
import { DEFAULT_SETTINGS, type AppDB } from '../db/db';
import type { SyncStore } from './drive';
import { contentKey, emptyDoc, isSyncable, mergeDocs, parseSyncDoc, stableStringify, type SyncDoc } from './merge';

export interface SyncOutcome {
  pulled: number;
  removed: number;
  pushed: boolean;
  fileId: string;
}

export async function readLocalDoc(db: AppDB, now = new Date()): Promise<SyncDoc> {
  const [subscriptions, categories, tombstones, settings, receipts] = await Promise.all([
    db.subscriptions.toArray(),
    db.categories.toArray(),
    db.tombstones.toArray(),
    db.settings.get('app'),
    db.receipts.toArray(),
  ]);
  const doc = emptyDoc(now);
  doc.subscriptions = subscriptions.filter((s) => isSyncable(s.id));
  doc.categories = categories;
  doc.tombstones = tombstones;
  doc.receipts = receipts;
  const s = settings ?? DEFAULT_SETTINGS;
  doc.alerts = { ...s.alerts, updatedAt: s.alertsUpdatedAt ?? '' };
  return doc;
}

/** Applique le résultat de la fusion à la base locale, en une seule transaction. */
async function applyLocal(db: AppDB, local: SyncDoc, merged: SyncDoc): Promise<{ pulled: number; removed: number }> {
  const same = (a: unknown, b: unknown) => stableStringify(a) === stableStringify(b);
  const localSubs = new Map(local.subscriptions.map((s) => [s.id, s]));
  const localCats = new Map(local.categories.map((c) => [c.id, c]));
  const mergedSubIds = new Set(merged.subscriptions.map((s) => s.id));
  const mergedCatIds = new Set(merged.categories.map((c) => c.id));

  const putSubs = merged.subscriptions.filter((s) => !same(s, localSubs.get(s.id)));
  const delSubs = local.subscriptions.filter((s) => !mergedSubIds.has(s.id)).map((s) => s.id);
  const putCats = merged.categories.filter((c) => !same(c, localCats.get(c.id)));
  const delCats = local.categories.filter((c) => !mergedCatIds.has(c.id)).map((c) => c.id);
  const localReceipts = new Map((local.receipts ?? []).map((r) => [r.id, r]));
  const mergedReceiptIds = new Set((merged.receipts ?? []).map((r) => r.id));
  const putReceipts = (merged.receipts ?? []).filter((r) => !same(r, localReceipts.get(r.id)));
  const delReceipts = (local.receipts ?? []).filter((r) => !mergedReceiptIds.has(r.id)).map((r) => r.id);

  await db.transaction('rw', [db.subscriptions, db.categories, db.tombstones, db.settings, db.receipts], async () => {
    if (putReceipts.length) await db.receipts.bulkPut(putReceipts);
    if (delReceipts.length) await db.receipts.bulkDelete(delReceipts);
    if (putSubs.length) await db.subscriptions.bulkPut(putSubs);
    if (delSubs.length) await db.subscriptions.bulkDelete(delSubs);
    if (putCats.length) await db.categories.bulkPut(putCats);
    if (delCats.length) await db.categories.bulkDelete(delCats);
    if (!same(local.tombstones.slice().sort((a, b) => a.id.localeCompare(b.id)), merged.tombstones.slice().sort((a, b) => a.id.localeCompare(b.id)))) {
      await db.tombstones.clear();
      await db.tombstones.bulkPut(merged.tombstones);
    }
    if (merged.alerts && merged.alerts.updatedAt > (local.alerts?.updatedAt ?? '')) {
      const cur = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      const { updatedAt, ...alerts } = merged.alerts;
      await db.settings.put({ ...cur, alerts, alertsUpdatedAt: updatedAt });
    }
  });
  return {
    pulled: putSubs.length + putCats.length + putReceipts.length,
    removed: delSubs.length + delCats.length + delReceipts.length,
  };
}

export async function syncOnce(db: AppDB, store: SyncStore, knownFileId: string | null, now = new Date()): Promise<SyncOutcome> {
  const remoteFile = await store.read();
  // Un fichier illisible n'est jamais écrasé : on s'arrête avec une erreur.
  const remote = remoteFile ? parseSyncDoc(remoteFile.text) : null;
  const local = await readLocalDoc(db, now);
  const merged = mergeDocs(local, remote, now);

  const { pulled, removed } = await applyLocal(db, local, merged);

  let fileId = remoteFile?.id ?? knownFileId;
  let pushed = false;
  if (!remote || contentKey(merged) !== contentKey(remote)) {
    fileId = await store.write(JSON.stringify(merged), remoteFile?.id ?? null);
    pushed = true;
  }
  return { pulled, removed, pushed, fileId: fileId! };
}
