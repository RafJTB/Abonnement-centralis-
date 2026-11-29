/**
 * Montants en centimes, toujours des entiers.
 * La conversion en euros n'a lieu qu'à l'affichage.
 */

export type Cents = number;

/** Plafond raisonnable pour un abonnement : 1 000 000 €. */
export const MAX_PRICE_CENTS = 100_000_000;

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * Division entière arrondie au plus proche (0,5 → vers le haut en valeur absolue),
 * en arithmétique entière uniquement.
 */
export function divRound(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator === 0) {
    throw new RangeError('divRound attend des entiers et un diviseur non nul');
  }
  const sign = Math.sign(numerator) * Math.sign(denominator);
  const n = Math.abs(numerator);
  const d = Math.abs(denominator);
  const q = Math.floor((2 * n + d) / (2 * d));
  return sign * q || 0;
}

/**
 * Lit un prix saisi par l'utilisateur : "9,99", "9.99", "1 299,50 €", "12".
 * Retourne null si la saisie n'est pas un montant positif valide (max 2 décimales).
 */
export function parseEuros(input: string): Cents | null {
  const cleaned = input
    .trim()
    .replace(/€|eur/gi, '')
    .replace(/[\s  ]/g, '');
  if (cleaned === '') return null;

  let normalized = cleaned;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');
  if (hasComma && hasDot) {
    // Le dernier séparateur est le séparateur décimal : "1.299,50" ou "1,299.50"
    const decimalSep = normalized.lastIndexOf(',') > normalized.lastIndexOf('.') ? ',' : '.';
    const thousandSep = decimalSep === ',' ? '.' : ',';
    normalized = normalized.split(thousandSep).join('').replace(decimalSep, '.');
  } else if (hasComma) {
    normalized = normalized.replace(',', '.');
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;
  const euros = Number(match[1]);
  const decimals = (match[2] ?? '').padEnd(2, '0');
  const cents = euros * 100 + Number(decimals);
  if (!Number.isSafeInteger(cents) || cents > MAX_PRICE_CENTS) return null;
  return cents;
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(compact: boolean): Intl.NumberFormat {
  const key = compact ? 'compact' : 'full';
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: 2,
    });
    formatters.set(key, f);
  }
  return f;
}

/** 1299 → "12,99 €". Avec `compact`, les montants ronds perdent leurs décimales : "12 €". */
export function formatEuros(cents: Cents, { compact = false } = {}): string {
  const useCompact = compact && cents % 100 === 0;
  return formatter(useCompact).format(cents / 100);
}

/** Valeur éditable pour un champ de formulaire : 1299 → "12,99". */
export function centsToInput(cents: Cents): string {
  const euros = Math.trunc(cents / 100);
  const rest = Math.abs(cents % 100);
  return `${euros},${String(rest).padStart(2, '0')}`;
}
