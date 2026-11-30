/**
 * Fusion des données de deux appareils (logique pure, sans réseau).
 *
 * Règles :
 * - un abonnement ou une catégorie : la version la plus récente (updatedAt) gagne ;
 * - une suppression (trace) gagne sur toute version plus ancienne qu'elle ;
 *   une modification postérieure à la suppression « ressuscite » l'élément ;
 * - les exemples de démonstration ne sont jamais synchronisés.
 */
import { categorySchema, subscriptionSchema, type Category, type Subscription, type Tombstone } from '../domain/model';
import { SAMPLE_PREFIX } from '../demo/sampleData';
import type { AlertSettings } from '../domain/alerts';
import { readReceipt, type Receipt } from '../receipts/model';

export const SYNC_FILE_NAME = 'abonnements-sync.json';
export const SYNC_SCHEMA = 1;

export interface SyncDoc {
  app: 'abonnements-sync';
  schema: number;
  updatedAt: string;
  subscriptions: Subscription[];
  categories: Category[];
  tombstones: Tombstone[];
  /** Tickets de caisse (absent des fichiers écrits par une version plus ancienne de l'appli). */
  receipts?: Receipt[];
  /** Réglages partagés (le thème reste propre à chaque appareil). */
  alerts?: AlertSettings & { updatedAt: string };
}

/** Les traces de plus de 400 jours sont oubliées (tous les appareils ont eu le temps de les voir). */
const TOMBSTONE_TTL_MS = 400 * 86_400_000;

export const isSyncable = (id: string) => !id.startsWith(SAMPLE_PREFIX);

export function emptyDoc(now = new Date()): SyncDoc {
  return { app: 'abonnements-sync', schema: SYNC_SCHEMA, updatedAt: now.toISOString(), subscriptions: [], categories: [], tombstones: [] };
}

/** Lit et valide un fichier de synchro. Les éléments invalides sont ignorés. */
export function parseSyncDoc(text: string): SyncDoc {
  const raw = JSON.parse(text) as Partial<SyncDoc>;
  if (raw?.app !== 'abonnements-sync') throw new Error('Fichier de synchronisation inconnu');
  if ((raw.schema ?? 0) > SYNC_SCHEMA) throw new Error('Fichier créé par une version plus récente de l’appli : mets-la à jour.');
  const subs: Subscription[] = [];
  for (const s of raw.subscriptions ?? []) {
    const r = subscriptionSchema.safeParse(s);
    if (r.success) subs.push(r.data);
  }
  const cats: Category[] = [];
  for (const c of raw.categories ?? []) {
    const r = categorySchema.safeParse(c);
    if (r.success) cats.push(r.data);
  }
  const tombstones = (raw.tombstones ?? []).filter(
    (t): t is Tombstone =>
      !!t &&
      typeof t.id === 'string' &&
      (t.kind === 'subscription' || t.kind === 'category' || t.kind === 'receipt') &&
      typeof t.deletedAt === 'string',
  );
  const doc: SyncDoc = {
    app: 'abonnements-sync',
    schema: SYNC_SCHEMA,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
    subscriptions: subs,
    categories: cats,
    tombstones,
    receipts: (Array.isArray(raw.receipts) ? raw.receipts : []).map(readReceipt).filter((r): r is Receipt => !!r),
  };
  if (raw.alerts && typeof raw.alerts.trialDays === 'number' && typeof raw.alerts.renewalDays === 'number') {
    doc.alerts = { trialDays: raw.alerts.trialDays, renewalDays: raw.alerts.renewalDays, updatedAt: String(raw.alerts.updatedAt ?? '') };
  }
  return doc;
}

const stampOf = (x: { updatedAt?: string }) => x.updatedAt ?? '';

/** Fusionne deux ensembles d'éléments selon « le plus récent gagne », en tenant compte des suppressions. */
function mergeRecords<T extends { id: string; updatedAt?: string }>(
  a: T[],
  b: T[],
  deletedAt: Map<string, string>,
): T[] {
  const byId = new Map<string, T>();
  for (const item of [...a, ...b]) {
    if (!isSyncable(item.id)) continue;
    const cur = byId.get(item.id);
    if (!cur || stampOf(item) > stampOf(cur)) byId.set(item.id, item);
  }
  return [...byId.values()].filter((item) => {
    const del = deletedAt.get(item.id);
    return !del || stampOf(item) > del;
  });
}

function mergeTombstones(a: Tombstone[], b: Tombstone[], now: Date): Tombstone[] {
  const byKey = new Map<string, Tombstone>();
  const limit = new Date(now.getTime() - TOMBSTONE_TTL_MS).toISOString();
  for (const t of [...a, ...b]) {
    if (t.deletedAt < limit || !isSyncable(t.id)) continue;
    const key = `${t.kind}:${t.id}`;
    const cur = byKey.get(key);
    if (!cur || t.deletedAt > cur.deletedAt) byKey.set(key, t);
  }
  return [...byKey.values()];
}

export function mergeDocs(local: SyncDoc, remote: SyncDoc | null, now = new Date()): SyncDoc {
  if (!remote) return { ...local, subscriptions: local.subscriptions.filter((s) => isSyncable(s.id)), receipts: local.receipts ?? [] };
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones, now);
  const delSubs = new Map(tombstones.filter((t) => t.kind === 'subscription').map((t) => [t.id, t.deletedAt]));
  const delCats = new Map(tombstones.filter((t) => t.kind === 'category').map((t) => [t.id, t.deletedAt]));
  const delReceipts = new Map(tombstones.filter((t) => t.kind === 'receipt').map((t) => [t.id, t.deletedAt]));

  const merged: SyncDoc = {
    app: 'abonnements-sync',
    schema: SYNC_SCHEMA,
    updatedAt: now.toISOString(),
    subscriptions: mergeRecords(local.subscriptions, remote.subscriptions, delSubs),
    categories: mergeRecords(local.categories, remote.categories, delCats),
    tombstones,
    receipts: mergeRecords(local.receipts ?? [], remote.receipts ?? [], delReceipts),
  };
  const alerts = [local.alerts, remote.alerts].filter(Boolean).sort((x, y) => stampOf(y!).localeCompare(stampOf(x!)))[0];
  if (alerts) merged.alerts = alerts;
  return merged;
}

/** JSON avec clés triées : deux objets égaux donnent la même chaîne quel que soit l'ordre des clés. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Empreinte stable du contenu (sans la date du document), pour savoir si quelque chose a changé. */
export function contentKey(doc: SyncDoc): string {
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
  return stableStringify({
    s: byId(doc.subscriptions),
    c: byId(doc.categories),
    r: byId(doc.receipts ?? []),
    t: [...doc.tombstones].sort((a, b) => `${a.kind}${a.id}`.localeCompare(`${b.kind}${b.id}`)),
    a: doc.alerts ? [doc.alerts.trialDays, doc.alerts.renewalDays, doc.alerts.updatedAt] : null,
  });
}
