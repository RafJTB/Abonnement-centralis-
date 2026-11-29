/**
 * Dates « calendaires » au format ISO "AAAA-MM-JJ".
 *
 * On ne manipule jamais d'heure ni de fuseau : une échéance est un jour,
 * pas un instant. Les calculs passent par un numéro de jour UTC pour
 * éviter les décalages liés au changement d'heure.
 */

export type ISODate = string;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface YMD {
  y: number;
  m: number; // 1-12
  d: number; // 1-31
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false;
  const match = ISO_RE.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return y >= 1900 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parseISODate(value: ISODate): YMD {
  if (!isValidISODate(value)) throw new RangeError(`Date invalide : ${String(value)}`);
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

export function toISODate({ y, m, d }: YMD): ISODate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Numéro de jour depuis l'époque Unix (indépendant du fuseau). */
function toDayNumber(date: ISODate): number {
  const { y, m, d } = parseISODate(date);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * MS_PER_DAY);
  return toISODate({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Nombre de jours de `a` à `b` (positif si b est après a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

/**
 * Ajoute des mois en ramenant le jour au dernier jour du mois si besoin.
 * 31 janv. + 1 mois → 28 (ou 29) févr. ; 29 févr. + 12 mois → 28 févr.
 *
 * Important : pour une série d'échéances, toujours partir de la date de
 * référence (anchor + k mois) et non de l'échéance précédente, sinon un
 * abonnement du 31 « glisserait » définitivement au 28.
 */
export function addMonthsClamped(date: ISODate, months: number): ISODate {
  const { y, m, d } = parseISODate(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total - ny * 12) + 1;
  return toISODate({ y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) });
}

/** Nombre de mois entiers « calendaires » entre deux dates (ignore le jour). */
export function monthIndexDiff(a: ISODate, b: ISODate): number {
  const pa = parseISODate(a);
  const pb = parseISODate(b);
  return (pb.y - pa.y) * 12 + (pb.m - pa.m);
}

export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function maxISO(...dates: (ISODate | undefined)[]): ISODate | undefined {
  return dates.reduce<ISODate | undefined>((acc, d) => (d && (!acc || d > acc) ? d : acc), undefined);
}

export function startOfMonth(date: ISODate): ISODate {
  const { y, m } = parseISODate(date);
  return toISODate({ y, m, d: 1 });
}

export function endOfMonth(date: ISODate): ISODate {
  const { y, m } = parseISODate(date);
  return toISODate({ y, m, d: daysInMonth(y, m) });
}

/** Date du jour dans le fuseau local de l'appareil. */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}
