import { addDays, diffDays, type ISODate } from './dates';
import type { Cents } from './money';
import type { Period, Subscription } from './model';
import { nextChargeDate } from './recurrence';

export interface AlertSettings {
  /** Jours d'avance pour prévenir de la fin d'un essai gratuit. */
  trialDays: number;
  /** Jours d'avance pour prévenir d'un renouvellement annuel (ou plus long). */
  renewalDays: number;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { trialDays: 3, renewalDays: 14 };

export type AlertKind = 'trial-end' | 'renewal';

export interface Alert {
  kind: AlertKind;
  subscriptionId: string;
  name: string;
  date: ISODate;
  /** 0 = aujourd'hui. */
  daysLeft: number;
  amountCents: Cents;
}

/** Renouvellement « long » : annuel ou plus (12 mois et plus). */
export function isLongRenewal(period: Period): boolean {
  if (period.unit === 'year') return true;
  if (period.unit === 'month') return period.every >= 12;
  return false;
}

/**
 * Alertes à afficher aujourd'hui, de la plus urgente à la moins urgente.
 * - fin d'essai : l'abonnement est actif et l'essai finit dans la fenêtre ;
 * - renouvellement : abonnement annuel (ou plus) dont le prochain prélèvement
 *   tombe dans la fenêtre (sauf s'il coïncide avec une fin d'essai déjà signalée).
 */
export function computeAlerts(
  subs: Subscription[],
  today: ISODate,
  settings: AlertSettings = DEFAULT_ALERT_SETTINGS,
): Alert[] {
  const alerts: Alert[] = [];
  for (const s of subs) {
    if (s.status !== 'active') continue;

    let trialAlertDate: ISODate | undefined;
    if (s.trialEndDate && s.trialEndDate >= today && s.trialEndDate <= addDays(today, settings.trialDays)) {
      trialAlertDate = s.trialEndDate;
      alerts.push({
        kind: 'trial-end',
        subscriptionId: s.id,
        name: s.name,
        date: s.trialEndDate,
        daysLeft: diffDays(today, s.trialEndDate),
        amountCents: s.priceCents,
      });
    }

    if (isLongRenewal(s.period)) {
      const next = nextChargeDate(s, today);
      if (next && next <= addDays(today, settings.renewalDays) && next !== trialAlertDate) {
        alerts.push({
          kind: 'renewal',
          subscriptionId: s.id,
          name: s.name,
          date: next,
          daysLeft: diffDays(today, next),
          amountCents: s.priceCents,
        });
      }
    }
  }
  return alerts.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, 'fr'));
}
