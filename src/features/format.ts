import { diffDays, parseISODate, type ISODate } from '../domain/dates';

const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS_LONG = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
const WEEKDAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const WEEKDAYS_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function weekday(date: ISODate): number {
  const { y, m, d } = parseISODate(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "1 déc." (+ année si différente de l'année de référence). */
export function shortDate(date: ISODate, refYear?: number): string {
  const { y, m, d } = parseISODate(date);
  const base = `${d} ${MONTHS_SHORT[m - 1]}`;
  return refYear !== undefined && refYear !== y ? `${base} ${y}` : base;
}

/** "1 décembre 2026". */
export function longDate(date: ISODate): string {
  const { y, m, d } = parseISODate(date);
  return `${d === 1 ? '1er' : d} ${MONTHS_LONG[m - 1]} ${y}`;
}

export function monthName(date: ISODate): string {
  return MONTHS_LONG[parseISODate(date).m - 1]!;
}

/** « Aujourd'hui », « Demain », « Mar. 1 déc. », « 12 janv. ». */
export function relativeDay(date: ISODate, today: ISODate): string {
  const n = diffDays(today, date);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Demain';
  if (n === -1) return 'Hier';
  const year = parseISODate(today).y;
  if (n > 1 && n < 7) return `${cap(WEEKDAYS_SHORT[weekday(date)]!)} ${shortDate(date, year)}`;
  return shortDate(date, year);
}

/** « mardi » pour les 6 prochains jours, sinon « le 12 déc. ». */
export function whenPhrase(date: ISODate, today: ISODate): string {
  const n = diffDays(today, date);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n > 1 && n < 7) return WEEKDAYS_LONG[weekday(date)]!;
  return `le ${shortDate(date, parseISODate(today).y)}`;
}

/** « dans 3 jours ». */
export function inDays(date: ISODate, today: ISODate): string {
  const n = diffDays(today, date);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n < 0) return `il y a ${-n} j`;
  return `dans ${n} j`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  return h >= 5 && h < 18 ? 'Bonjour !' : 'Bonsoir !';
}

export function initials(name: string): string {
  const words = name.trim().split(/[\s\-_.]+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return [...words[0]!][0]!.toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

/** Comparaison insensible aux accents et à la casse. */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
