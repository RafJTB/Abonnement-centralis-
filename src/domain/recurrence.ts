import {
  addDays,
  addMonthsClamped,
  diffDays,
  maxISO,
  monthIndexDiff,
  type ISODate,
} from './dates';
import type { Period, Subscription } from './model';

const MAX_OCCURRENCES = 5_000;

/** Longueur d'un pas en mois (0 pour les semaines). */
function stepMonths(period: Period): number {
  if (period.unit === 'month') return period.every;
  if (period.unit === 'year') return period.every * 12;
  return 0;
}

/**
 * k-ième échéance à partir de la date de référence (k peut être négatif).
 * Toujours calculée depuis la référence : un abonnement du 31 revient au 31
 * dès que le mois le permet.
 */
export function occurrence(anchor: ISODate, period: Period, k: number): ISODate {
  if (period.unit === 'week') return addDays(anchor, 7 * period.every * k);
  return addMonthsClamped(anchor, stepMonths(period) * k);
}

/** Plus petit indice k tel que occurrence(k) >= from. */
function firstIndexOnOrAfter(anchor: ISODate, period: Period, from: ISODate): number {
  let k: number;
  if (period.unit === 'week') {
    k = Math.ceil(diffDays(anchor, from) / (7 * period.every));
  } else {
    k = Math.floor(monthIndexDiff(anchor, from) / stepMonths(period));
  }
  // Ajustements (au plus quelques tours à cause du ramenage en fin de mois)
  while (occurrence(anchor, period, k) < from) k++;
  while (occurrence(anchor, period, k - 1) >= from) k--;
  return k;
}

/** Première échéance du calendrier théorique, le jour même ou après `from`. */
export function nextOccurrence(anchor: ISODate, period: Period, from: ISODate): ISODate {
  return occurrence(anchor, period, firstIndexOnOrAfter(anchor, period, from));
}

/** Échéances du calendrier théorique entre `start` et `end` inclus. */
export function occurrencesBetween(
  anchor: ISODate,
  period: Period,
  start: ISODate,
  end: ISODate,
): ISODate[] {
  if (end < start) return [];
  const out: ISODate[] = [];
  let k = firstIndexOnOrAfter(anchor, period, start);
  for (let i = 0; i < MAX_OCCURRENCES; i++, k++) {
    const d = occurrence(anchor, period, k);
    if (d > end) break;
    out.push(d);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Fenêtre de facturation d'un abonnement                              */
/* ------------------------------------------------------------------ */

export interface BillingWindow {
  /** Première date facturable (incluse). */
  from?: ISODate;
  /** Date à partir de laquelle plus rien n'est facturé (exclue). */
  until?: ISODate;
}

/**
 * Période pendant laquelle les échéances sont réellement prélevées :
 * - pas avant la date de souscription ni avant la fin de l'essai ;
 * - plus rien à partir de la pause ou de la résiliation.
 * Retourne null si l'abonnement ne génère aucun prélèvement.
 */
export function billingWindow(sub: Subscription): BillingWindow | null {
  const from = maxISO(sub.startDate, sub.trialEndDate);
  let until: ISODate | undefined;
  if (sub.status === 'paused') {
    if (!sub.pausedAt) return null;
    until = sub.pausedAt;
  } else if (sub.status === 'cancelled') {
    if (!sub.cancelledAt) return null;
    until = sub.cancelledAt;
  }
  if (from && until && until <= from) return null;
  const w: BillingWindow = {};
  if (from) w.from = from;
  if (until) w.until = until;
  return w;
}

/** Dates de prélèvement réelles d'un abonnement entre `start` et `end` inclus. */
export function chargeDatesBetween(sub: Subscription, start: ISODate, end: ISODate): ISODate[] {
  const w = billingWindow(sub);
  if (!w) return [];
  const s = w.from && w.from > start ? w.from : start;
  const e = w.until && addDays(w.until, -1) < end ? addDays(w.until, -1) : end;
  return occurrencesBetween(sub.anchorDate, sub.period, s, e);
}

/** Prochain prélèvement réel le jour même ou après `from`, ou undefined. */
export function nextChargeDate(sub: Subscription, from: ISODate): ISODate | undefined {
  const w = billingWindow(sub);
  if (!w) return undefined;
  const start = w.from && w.from > from ? w.from : from;
  const d = nextOccurrence(sub.anchorDate, sub.period, start);
  if (w.until && d >= w.until) return undefined;
  return d;
}
