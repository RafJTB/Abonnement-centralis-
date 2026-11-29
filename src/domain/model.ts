import { z } from 'zod';
import { isValidISODate, type ISODate } from './dates';
import { MAX_PRICE_CENTS, type Cents } from './money';

export type PeriodUnit = 'week' | 'month' | 'year';

export interface Period {
  unit: PeriodUnit;
  /** Toutes les N unités (trimestre = { unit: 'month', every: 3 }). */
  every: number;
}

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export interface Subscription {
  id: string;
  name: string;
  priceCents: Cents;
  period: Period;
  /**
   * Date de référence d'une échéance (n'importe laquelle, en pratique la
   * prochaine saisie par l'utilisateur). Toutes les échéances en découlent.
   */
  anchorDate: ISODate;
  /** Date de souscription : aucune échéance n'est comptée avant. Facultative. */
  startDate?: ISODate;
  categoryId: string;
  /** Libellé seul (« CB perso », « PayPal »). Jamais de numéro de carte. */
  paymentLabel?: string;
  /**
   * Fin de l'essai gratuit = jour du premier prélèvement.
   * Les échéances strictement antérieures ne coûtent rien.
   */
  trialEndDate?: ISODate;
  cancelUrl?: string;
  note?: string;
  status: SubscriptionStatus;
  /** Date de mise en pause (les échéances à partir de ce jour ne sont plus comptées). */
  pausedAt?: ISODate;
  /** Date de résiliation (idem). */
  cancelledAt?: ISODate;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  /** Couleur hexadécimale, ex. "#6366f1". */
  color: string;
  /** Nom d'icône interne (voir l'interface). */
  icon: string;
}

export const PERIOD_PRESETS = {
  weekly: { unit: 'week', every: 1 },
  monthly: { unit: 'month', every: 1 },
  quarterly: { unit: 'month', every: 3 },
  yearly: { unit: 'year', every: 1 },
} as const satisfies Record<string, Period>;

export function periodLabel(period: Period): string {
  const { unit, every } = period;
  if (unit === 'week') return every === 1 ? 'Hebdomadaire' : `Toutes les ${every} semaines`;
  if (unit === 'year') return every === 1 ? 'Annuel' : `Tous les ${every} ans`;
  if (every === 1) return 'Mensuel';
  if (every === 3) return 'Trimestriel';
  if (every === 6) return 'Semestriel';
  if (every === 12) return 'Annuel';
  return `Tous les ${every} mois`;
}

/** Libellé court pour un prix : « /mois », « /trim. »… */
export function periodSuffix(period: Period): string {
  const { unit, every } = period;
  if (unit === 'week') return every === 1 ? '/sem.' : `/${every} sem.`;
  if (unit === 'year') return every === 1 ? '/an' : `/${every} ans`;
  if (every === 1) return '/mois';
  if (every === 3) return '/trim.';
  if (every === 12) return '/an';
  return `/${every} mois`;
}

/** Couleurs prises dans la palette validée (voir palette.ts). */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-streaming', name: 'Streaming', color: '#ec4647', icon: 'play' },
  { id: 'cat-musique', name: 'Musique', color: '#008a17', icon: 'music' },
  { id: 'cat-logiciels', name: 'Logiciels & IA', color: '#6a4ce2', icon: 'sparkles' },
  { id: 'cat-cloud', name: 'Cloud & stockage', color: '#257de0', icon: 'cloud' },
  { id: 'cat-telecom', name: 'Téléphone & internet', color: '#f2a600', icon: 'wifi' },
  { id: 'cat-sport', name: 'Sport & santé', color: '#ee7fac', icon: 'heart' },
  { id: 'cat-presse', name: 'Presse & lecture', color: '#00b894', icon: 'book' },
  { id: 'cat-jeux', name: 'Jeux', color: '#6a4ce2', icon: 'gamepad' },
  { id: 'cat-maison', name: 'Maison & assurances', color: '#00b894', icon: 'home' },
  { id: 'cat-alimentation', name: 'Alimentation', color: '#f47230', icon: 'basket' },
  { id: 'cat-autre', name: 'Autre', color: '#8a8fa3', icon: 'tag' },
];

/** Anciennes couleurs par défaut (lot 1-2), pour la migration de la base. */
export const LEGACY_DEFAULT_COLORS: Record<string, string> = {
  'cat-streaming': '#ef4444', 'cat-musique': '#22c55e', 'cat-logiciels': '#6366f1', 'cat-cloud': '#0ea5e9',
  'cat-telecom': '#f59e0b', 'cat-sport': '#ec4899', 'cat-presse': '#14b8a6', 'cat-jeux': '#a855f7',
  'cat-maison': '#84cc16', 'cat-alimentation': '#f97316', 'cat-autre': '#64748b',
};

export const FALLBACK_CATEGORY_ID = 'cat-autre';

/* ------------------------------------------------------------------ */
/* Schémas de validation (formulaire, import, base)                    */
/* ------------------------------------------------------------------ */

const isoDate = z.string().refine(isValidISODate, { message: 'Date invalide (AAAA-MM-JJ attendu)' });
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** N'accepte que des liens http(s) : bloque javascript:, data:, etc. */
export function isSafeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export const periodSchema = z.object({
  unit: z.enum(['week', 'month', 'year']),
  every: z.number().int().min(1).max(52),
});

/** Détecte un numéro de carte (13 à 19 chiffres, espaces/tirets tolérés). */
export function looksLikeCardNumber(value: string): boolean {
  return /(?:\d[ -]?){13,19}/.test(value);
}

export const subscriptionSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.string().trim().min(1, 'Le nom est obligatoire').max(80),
    priceCents: z.number().int().min(0).max(MAX_PRICE_CENTS),
    period: periodSchema,
    anchorDate: isoDate,
    startDate: isoDate.optional(),
    categoryId: z.string().min(1),
    paymentLabel: optionalText(40).refine((v) => !v || !looksLikeCardNumber(v), {
      message: 'Indique seulement un libellé, jamais un numéro de carte',
    }),
    trialEndDate: isoDate.optional(),
    cancelUrl: optionalText(2000).refine((v) => !v || isSafeUrl(v), {
      message: 'Lien invalide (doit commencer par https://)',
    }),
    note: optionalText(1000),
    status: z.enum(['active', 'paused', 'cancelled']),
    pausedAt: isoDate.optional(),
    cancelledAt: isoDate.optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .transform((s) => {
    // Supprime les clés à undefined pour garder des objets propres en base
    const out = { ...s } as Record<string, unknown>;
    for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
    return out as unknown as Subscription;
  });

export const categorySchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().min(1).max(30),
});

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Repli pour les contextes non sécurisés (http sur le réseau local)
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
