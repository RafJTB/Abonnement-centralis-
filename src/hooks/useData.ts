import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, DEFAULT_SETTINGS, type Settings } from '../db/db';
import { createRepository } from '../db/repository';
import { todayISO, type ISODate } from '../domain/dates';
import { FALLBACK_CATEGORY_ID, type Category, type Subscription } from '../domain/model';

export const repo = createRepository(db);

export interface AppData {
  subs: Subscription[];
  categories: Category[];
  settings: Settings;
  loaded: boolean;
}

/** Données en direct : l'écran se met à jour dès qu'une écriture a lieu. */
export function useAppData(): AppData {
  const subs = useLiveQuery(() => db.subscriptions.toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('app'), []);
  return {
    subs: subs ?? [],
    categories: (categories ?? [])
      .slice()
      .sort((a, b) => Number(a.id === FALLBACK_CATEGORY_ID) - Number(b.id === FALLBACK_CATEGORY_ID) || a.name.localeCompare(b.name, 'fr')),
    settings: settings ?? DEFAULT_SETTINGS,
    loaded: subs !== undefined && categories !== undefined,
  };
}

/** Date du jour, recalculée au retour sur l'appli et à minuit. */
export function useToday(): ISODate {
  const [today, setToday] = useState(todayISO);
  useEffect(() => {
    const refresh = () => setToday(todayISO());
    const now = new Date();
    const msToMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 500;
    const t = window.setTimeout(refresh, msToMidnight);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [today]);
  return today;
}
