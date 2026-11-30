import { todayISO, type ISODate } from '../domain/dates';
import {
  FALLBACK_CATEGORY_ID,
  categorySchema,
  newId,
  subscriptionSchema,
  type Category,
  type Subscription,
} from '../domain/model';
import { toExportJSON, type ParsedImport } from '../domain/io/json';
import { DEFAULT_SETTINGS, db as defaultDb, type AppDB, type Settings } from './db';
import type { Receipt, ReceiptInput } from '../receipts/model';

/** Champs saisis dans le formulaire (le reste est géré ici). */
export type SubscriptionInput = Omit<
  Subscription,
  'id' | 'createdAt' | 'updatedAt' | 'status' | 'pausedAt' | 'cancelledAt'
>;

export function createRepository(db: AppDB = defaultDb) {
  const now = () => new Date().toISOString();

  async function getSubscription(id: string): Promise<Subscription> {
    const s = await db.subscriptions.get(id);
    if (!s) throw new Error('Abonnement introuvable');
    return s;
  }

  async function save(sub: Subscription): Promise<Subscription> {
    const valid = subscriptionSchema.parse(sub);
    await db.subscriptions.put(valid);
    return valid;
  }

  return {
    /* -------- Abonnements -------- */

    listSubscriptions: () => db.subscriptions.toArray(),

    getSubscription,

    async addSubscription(input: SubscriptionInput): Promise<Subscription> {
      const stamp = now();
      return save({ ...input, id: newId(), status: 'active', createdAt: stamp, updatedAt: stamp });
    },

    async updateSubscription(id: string, input: SubscriptionInput): Promise<Subscription> {
      const cur = await getSubscription(id);
      // On reconstruit l'objet pour que les champs vidés disparaissent vraiment
      return save({
        ...input,
        id,
        status: cur.status,
        ...(cur.pausedAt ? { pausedAt: cur.pausedAt } : {}),
        ...(cur.cancelledAt ? { cancelledAt: cur.cancelledAt } : {}),
        createdAt: cur.createdAt,
        updatedAt: now(),
      });
    },

    /** Supprime et renvoie l'abonnement, pour pouvoir annuler (toast « Annuler »). */
    async deleteSubscription(id: string): Promise<Subscription> {
      const cur = await getSubscription(id);
      await db.transaction('rw', db.subscriptions, db.tombstones, async () => {
        await db.subscriptions.delete(id);
        await db.tombstones.put({ id, kind: 'subscription', deletedAt: now() });
      });
      return cur;
    },

    /**
     * Remet un abonnement dans l'état donné (annulation d'une suppression ou d'une action).
     * La date de modification est rafraîchie pour que l'annulation gagne aussi
     * sur les autres appareils lors de la synchronisation.
     */
    async restoreSubscription(sub: Subscription): Promise<void> {
      await db.transaction('rw', db.subscriptions, db.tombstones, async () => {
        await db.subscriptions.put({ ...sub, updatedAt: now() });
        await db.tombstones.delete(sub.id);
      });
    },

    async pauseSubscription(id: string, on: ISODate = todayISO()): Promise<Subscription> {
      const cur = await getSubscription(id);
      const { cancelledAt: _c, ...rest } = cur;
      return save({ ...rest, status: 'paused', pausedAt: on, updatedAt: now() });
    },

    async cancelSubscription(id: string, on: ISODate = todayISO()): Promise<Subscription> {
      const cur = await getSubscription(id);
      const { pausedAt: _p, ...rest } = cur;
      return save({ ...rest, status: 'cancelled', cancelledAt: on, updatedAt: now() });
    },

    /** Réactive un abonnement en pause ou résilié. Le calendrier d'échéances est conservé. */
    async resumeSubscription(id: string): Promise<Subscription> {
      const cur = await getSubscription(id);
      const { pausedAt: _p, cancelledAt: _c, ...rest } = cur;
      return save({ ...rest, status: 'active', updatedAt: now() });
    },

    /* -------- Catégories -------- */

    listCategories: () => db.categories.toArray(),

    async saveCategory(cat: Omit<Category, 'id'> & { id?: string }): Promise<Category> {
      const valid = categorySchema.parse({ ...cat, id: cat.id ?? newId(), updatedAt: now() });
      await db.categories.put(valid);
      return valid;
    },

    /** Supprime une catégorie ; ses abonnements passent dans « Autre ». */
    async deleteCategory(id: string): Promise<void> {
      if (id === FALLBACK_CATEGORY_ID) throw new Error('La catégorie « Autre » ne peut pas être supprimée.');
      await db.transaction('rw', db.categories, db.subscriptions, db.tombstones, async () => {
        const stamp = now();
        await db.subscriptions.where('categoryId').equals(id).modify({ categoryId: FALLBACK_CATEGORY_ID, updatedAt: stamp });
        await db.categories.delete(id);
        await db.tombstones.put({ id, kind: 'category', deletedAt: stamp });
      });
    },

    /* -------- Réglages -------- */

    async getSettings(): Promise<Settings> {
      return (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
    },

    async updateSettings(patch: Partial<Omit<Settings, 'key'>>): Promise<void> {
      const cur = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      const stamp = patch.alerts ? { alertsUpdatedAt: now() } : {};
      await db.settings.put({ ...cur, ...patch, ...stamp, key: 'app' });
    },

    /* -------- Tickets de caisse -------- */

    listReceipts: () => db.receipts.orderBy('date').reverse().toArray(),

    async addReceipt(input: ReceiptInput): Promise<Receipt> {
      const stamp = now();
      const r: Receipt = { ...input, id: newId(), createdAt: stamp, updatedAt: stamp };
      await db.receipts.put(r);
      return r;
    },

    async updateReceipt(id: string, input: ReceiptInput): Promise<Receipt> {
      const cur = await db.receipts.get(id);
      if (!cur) throw new Error('Ticket introuvable');
      const r: Receipt = { ...input, id, createdAt: cur.createdAt, updatedAt: now() };
      await db.receipts.put(r);
      return r;
    },

    /** Supprime et renvoie le ticket, pour pouvoir annuler. */
    async deleteReceipt(id: string): Promise<Receipt | undefined> {
      return db.transaction('rw', db.receipts, db.tombstones, async () => {
        const cur = await db.receipts.get(id);
        await db.receipts.delete(id);
        // Trace de suppression : le ticket disparaît aussi des autres appareils
        await db.tombstones.put({ id, kind: 'receipt', deletedAt: now() });
        return cur;
      });
    },

    /** Annule une suppression ; la date rafraîchie fait gagner l'annulation sur les autres appareils. */
    async restoreReceipt(r: Receipt): Promise<void> {
      await db.transaction('rw', db.receipts, db.tombstones, async () => {
        await db.receipts.put({ ...r, updatedAt: now() });
        await db.tombstones.delete(r.id);
      });
    },

    /* -------- Import / export -------- */

    async exportJSON(): Promise<string> {
      const [categories, subscriptions, receipts] = await Promise.all([
        db.categories.toArray(),
        db.subscriptions.toArray(),
        db.receipts.toArray(),
      ]);
      return toExportJSON({ categories, subscriptions, receipts });
    },

    async markBackupDone(): Promise<void> {
      const cur = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      await db.settings.put({ ...cur, lastBackupAt: now() });
    },

    /**
     * Applique un import.
     * - merge : ajoute les nouveaux et remplace ceux qui ont le même identifiant ;
     * - replace : efface tout puis importe (les catégories par défaut sont gardées).
     * Les abonnements dont la catégorie n'existe pas vont dans « Autre ».
     * Tout se fait dans une transaction : en cas d'erreur, rien n'est modifié.
     */
    async applyImport(data: ParsedImport, mode: 'merge' | 'replace'): Promise<{ added: number; updated: number }> {
      return db.transaction('rw', [db.subscriptions, db.categories, db.tombstones, db.receipts], async () => {
        const stamp = now();
        // Tickets : seulement si le fichier en contient (un ancien export ne les efface pas)
        if (data.receipts) {
          if (mode === 'replace') {
            const keep = new Set(data.receipts.map((r) => r.id));
            const removed = (await db.receipts.toCollection().primaryKeys()).filter((id) => !keep.has(id));
            await db.tombstones.bulkPut(removed.map((id) => ({ id, kind: 'receipt' as const, deletedAt: stamp })));
            await db.receipts.clear();
          }
          // Un import explicite l'emporte sur une suppression antérieure
          await db.tombstones.bulkDelete(data.receipts.map((r) => r.id));
          await db.receipts.bulkPut(data.receipts.map((r) => ({ ...r, updatedAt: stamp })));
        }
        const importedIds = new Set(data.subscriptions.map((s) => s.id));
        if (mode === 'replace') {
          // Ce qui disparaît doit aussi disparaître sur les autres appareils
          const removed = (await db.subscriptions.toCollection().primaryKeys()).filter((id) => !importedIds.has(id));
          await db.tombstones.bulkPut(removed.map((id) => ({ id, kind: 'subscription' as const, deletedAt: stamp })));
          await db.subscriptions.clear();
        }
        await db.categories.bulkPut(data.categories);
        const knownCats = new Set((await db.categories.toArray()).map((c) => c.id));
        const existing = new Set(await db.subscriptions.toCollection().primaryKeys());
        // Un import explicite l'emporte sur une suppression antérieure
        const buried = new Set((await db.tombstones.bulkGet([...importedIds])).filter(Boolean).map((t) => t!.id));
        let added = 0;
        let updated = 0;
        const subs = data.subscriptions.map((s) => {
          if (existing.has(s.id)) updated++;
          else added++;
          const fixed = knownCats.has(s.categoryId) ? s : { ...s, categoryId: FALLBACK_CATEGORY_ID };
          return buried.has(s.id) ? { ...fixed, updatedAt: stamp } : fixed;
        });
        await db.subscriptions.bulkPut(subs);
        await db.tombstones.bulkDelete([...buried]);
        return { added, updated };
      });
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
