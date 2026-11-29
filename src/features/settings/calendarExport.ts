import type { ISODate } from '../../domain/dates';
import { toICS } from '../../domain/ics';
import type { Category, Subscription } from '../../domain/model';
import type { Settings } from '../../db/db';
import { saveFile, stampedName } from './download';

/** Exporte les prélèvements et rappels au format calendrier. Renvoie le nombre d'abonnements exportés. */
export async function exportCalendar(subs: Subscription[], categories: Category[], settings: Settings, today: ISODate): Promise<number> {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const ics = toICS(subs, { today, alerts: settings.alerts, categoryName: (id) => names.get(id) });
  await saveFile(stampedName('abonnements', 'ics'), ics, 'text/calendar;charset=utf-8');
  return (ics.match(/BEGIN:VEVENT/g) ?? []).length;
}
