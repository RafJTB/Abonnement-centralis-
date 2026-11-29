/**
 * Export iCalendar (.ics) : un événement récurrent par abonnement actif,
 * plus un rappel pour chaque fin d'essai gratuit.
 *
 * La récurrence (RRULE) reproduit exactement nos règles de fin de mois :
 * un abonnement du 31 devient « le dernier jour du mois » grâce à
 * BYMONTHDAY=28,29,30,31;BYSETPOS=-1. Les tests le vérifient avec une
 * bibliothèque RRULE indépendante.
 */
import { addDays, parseISODate, type ISODate } from './dates';
import { formatEuros } from './money';
import { periodLabel, type Period, type Subscription } from './model';
import { isLongRenewal, type AlertSettings } from './alerts';
import { nextChargeDate } from './recurrence';

const CRLF = '\r\n';

/** Échappement des valeurs texte (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Coupe les lignes à 75 octets UTF-8 sans casser un caractère (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let curBytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // les lignes suivantes commencent par une espace
    if (curBytes + b > limit) {
      parts.push(cur);
      cur = '';
      curBytes = 0;
    }
    cur += ch;
    curBytes += b;
  }
  parts.push(cur);
  return parts.join(CRLF + ' ');
}

const icsDate = (d: ISODate) => d.replace(/-/g, '');

function icsStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Liste de jours pour « le d du mois, ou le dernier jour s'il n'existe pas ». */
function monthDayRule(day: number): string {
  if (day <= 28) return `BYMONTHDAY=${day}`;
  const days = [];
  for (let d = 28; d <= day; d++) days.push(d);
  return `BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
}

/** Règle de récurrence équivalente au calendrier de l'abonnement, à partir de la date de référence. */
export function rruleFor(period: Period, anchor: ISODate): string {
  const { m, d } = parseISODate(anchor);
  const interval = period.every > 1 ? `;INTERVAL=${period.every}` : '';
  switch (period.unit) {
    case 'week':
      return `FREQ=WEEKLY${interval}`;
    case 'month':
      return `FREQ=MONTHLY${interval};${monthDayRule(d)}`;
    case 'year':
      return `FREQ=YEARLY${interval};BYMONTH=${m};${monthDayRule(d)}`;
  }
}

/** Déclencheur d'alarme « N jours avant, à 9 h » pour un événement sur la journée. */
function alarmTrigger(daysBefore: number): string {
  // L'événement commence à 0 h : 9 h la veille = -15 h ; N jours avant = -(N-1) j 15 h
  return daysBefore <= 1 ? '-PT15H' : `-P${daysBefore - 1}DT15H`;
}

function alarm(description: string, daysBefore: number): string[] {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(description)}`, `TRIGGER:${alarmTrigger(daysBefore)}`, 'END:VALARM'];
}

export interface IcsOptions {
  today: ISODate;
  alerts: AlertSettings;
  now?: Date;
  categoryName?: (id: string) => string | undefined;
}

export function toICS(subs: Subscription[], { today, alerts, now = new Date(), categoryName }: IcsOptions): string {
  const stamp = icsStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Abonnements//Suivi local//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Abonnements',
  ];

  for (const s of subs) {
    if (s.status !== 'active') continue;
    const first = nextChargeDate(s, today);
    if (!first) continue;

    const details = [periodLabel(s.period), s.paymentLabel, categoryName?.(s.categoryId)].filter(Boolean).join(' · ');
    const description = [details, s.cancelUrl ? `Résilier : ${s.cancelUrl}` : '', s.note ?? ''].filter(Boolean).join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@abonnements`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(first)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(first, 1))}`,
      `RRULE:${rruleFor(s.period, s.anchorDate)}`,
      `SUMMARY:${escapeText(`${s.name} · ${formatEuros(s.priceCents)}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      'CATEGORIES:Abonnements',
    );
    if (s.cancelUrl) lines.push(`URL:${s.cancelUrl}`);
    if (isLongRenewal(s.period)) {
      lines.push(...alarm(`${s.name} se renouvelle bientôt (${formatEuros(s.priceCents)})`, alerts.renewalDays));
    }
    lines.push('END:VEVENT');

    if (s.trialEndDate && s.trialEndDate >= today) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${s.id}-essai@abonnements`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${icsDate(s.trialEndDate)}`,
        `DTEND;VALUE=DATE:${icsDate(addDays(s.trialEndDate, 1))}`,
        `SUMMARY:${escapeText(`Fin de l’essai ${s.name}`)}`,
        `DESCRIPTION:${escapeText(`Premier prélèvement de ${formatEuros(s.priceCents)} si tu ne résilies pas.${s.cancelUrl ? `\nRésilier : ${s.cancelUrl}` : ''}`)}`,
        'TRANSP:TRANSPARENT',
        ...alarm(`L’essai ${s.name} se termine bientôt`, alerts.trialDays),
        'END:VEVENT',
      );
    }
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}
