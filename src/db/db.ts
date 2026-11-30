import Dexie, { type EntityTable } from 'dexie';
import { DEFAULT_CATEGORIES, LEGACY_DEFAULT_COLORS, type Category, type Subscription, type Tombstone } from '../domain/model';
import { DEFAULT_ALERT_SETTINGS, type AlertSettings } from '../domain/alerts';
import type { Receipt } from '../receipts/model';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  key: 'app';
  theme: ThemePreference;
  alerts: AlertSettings;
  /** Date (ISO complète) du dernier export, pour rappeler de sauvegarder. */
  lastBackupAt?: string;
  /** Dernière modification des délais d'alerte (synchronisation). */
  alertsUpdatedAt?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  theme: 'system',
  alerts: DEFAULT_ALERT_SETTINGS,
};

export class AppDB extends Dexie {
  subscriptions!: EntityTable<Subscription, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  settings!: EntityTable<Settings, 'key'>;
  tombstones!: EntityTable<Tombstone, 'id'>;
  receipts!: EntityTable<Receipt, 'id'>;

  constructor(name = 'abonnements') {
    super(name);
    // Seuls les champs indexés sont listés ; les autres sont stockés tels quels.
    this.version(1).stores({
      subscriptions: 'id, name, status, categoryId, updatedAt',
      categories: 'id, name',
      settings: 'key',
    });
    // v2 : palette des catégories validée pour le daltonisme, et catégorie « Alimentation ».
    // Les couleurs modifiées par l'utilisateur sont conservées.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        const table = tx.table<Category, string>('categories');
        for (const def of DEFAULT_CATEGORIES) {
          const cur = await table.get(def.id);
          if (!cur) {
            if (def.id === 'cat-alimentation') await table.add(def); // nouvelle en v2 ; les autres ont pu être supprimées volontairement
          }
          else if (cur.color.toLowerCase() === LEGACY_DEFAULT_COLORS[def.id]) await table.update(def.id, { color: def.color });
        }
      });
    // v3 : traces de suppression pour la synchronisation entre appareils.
    this.version(3).stores({ tombstones: 'id, kind' });
    // v4 : tickets de caisse (onglet Courses)
    this.version(4).stores({ receipts: 'id, date, store, updatedAt' });
    this.on('populate', async (tx) => {
      await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES);
      await tx.table('settings').add(DEFAULT_SETTINGS);
    });
  }
}

export const db = new AppDB();

/**
 * Demande au navigateur de ne pas effacer les données en cas de manque d'espace
 * (important sur iOS/Safari). Sans effet si l'API n'existe pas.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
