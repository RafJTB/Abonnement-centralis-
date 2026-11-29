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
      await db.subscriptions.delete(id);
      return cur;
    },

    /** Remet un abonnement supprimé tel quel. */
    async restoreSubscription(sub: Subscription): Promise<void> {
      await db.subscriptions.put(sub);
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
      const valid = categorySchema.parse({ ...cat, id: cat.id ?? newId() });
      await db.categories.put(valid);
      return valid;
    },

    /** Supprime une catégorie ; ses abonnements passent dans « Autre ». */
    async deleteCategory(id: string): Promise<void> {
      if (id === FALLBACK_CATEGORY_ID) throw new Error('La catégorie « Autre » ne peut pas être supprimée.');
      await db.transaction('rw', db.categories, db.subscriptions, async () => {
        await db.subscriptions.where('categoryId').equals(id).modify({ categoryId: FALLBACK_CATEGORY_ID });
        await db.categories.delete(id);
      });
    },

    /* -------- Réglages -------- */

    async getSettings(): Promise<Settings> {
      return (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
    },

    async updateSettings(patch: Partial<Omit<Settings, 'key'>>): Promise<void> {
      const cur = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      await db.settings.put({ ...cur, ...patch, key: 'app' });
    },

    /* -------- Import / export -------- */

    async exportJSON(): Promise<string> {
      const [categories, subscriptions] = await Promise.all([db.categories.toArray(), db.subscriptions.toArray()]);
      return toExportJSON({ categories, subscriptions });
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
      return db.transaction('rw', db.subscriptions, db.categories, async () => {
        if (mode === 'replace') {
          await db.subscriptions.clear();
        }
        await db.categories.bulkPut(data.categories);
        const knownCats = new Set((await db.categories.toArray()).map((c) => c.id));
        const existing = new Set(await db.subscriptions.toCollection().primaryKeys());
        let added = 0;
        let updated = 0;
        const subs = data.subscriptions.map((s) => {
          if (existing.has(s.id)) updated++;
          else added++;
          return knownCats.has(s.categoryId) ? s : { ...s, categoryId: FALLBACK_CATEGORY_ID };
        });
        await db.subscriptions.bulkPut(subs);
        return { added, updated };
      });
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
