import { isValidISODate, type ISODate } from '../../domain/dates';
import { centsToInput, parseEuros } from '../../domain/money';
import {
  FALLBACK_CATEGORY_ID,
  isSafeUrl,
  looksLikeCardNumber,
  PERIOD_PRESETS,
  type Period,
  type PeriodUnit,
  type Subscription,
} from '../../domain/model';
import { nextOccurrence } from '../../domain/recurrence';
import type { SubscriptionInput } from '../../db/repository';

export type PeriodPreset = keyof typeof PERIOD_PRESETS | 'custom';

export interface FormValues {
  name: string;
  price: string;
  preset: PeriodPreset;
  customEvery: string;
  customUnit: PeriodUnit;
  nextDate: ISODate | '';
  categoryId: string;
  paymentLabel: string;
  hasTrial: boolean;
  trialEndDate: ISODate | '';
  cancelUrl: string;
  note: string;
}

export type FormErrors = Partial<Record<keyof FormValues, string>>;

export function presetOf(period: Period): PeriodPreset {
  for (const [k, p] of Object.entries(PERIOD_PRESETS)) {
    if (p.unit === period.unit && p.every === period.every) return k as PeriodPreset;
  }
  if (period.unit === 'month' && period.every === 12) return 'yearly';
  return 'custom';
}

export function periodFromValues(v: FormValues): Period | null {
  if (v.preset !== 'custom') return { ...PERIOD_PRESETS[v.preset] };
  const every = Number(v.customEvery);
  if (!Number.isInteger(every) || every < 1 || every > 52) return null;
  return { unit: v.customUnit, every };
}

export function emptyValues(defaultCategoryId: string = FALLBACK_CATEGORY_ID): FormValues {
  return {
    name: '',
    price: '',
    preset: 'monthly',
    customEvery: '2',
    customUnit: 'month',
    nextDate: '',
    categoryId: defaultCategoryId,
    paymentLabel: '',
    hasTrial: false,
    trialEndDate: '',
    cancelUrl: '',
    note: '',
  };
}

/** Valeurs du formulaire pour un abonnement existant : la date affichée est la prochaine échéance. */
export function valuesFromSubscription(s: Subscription, today: ISODate): FormValues {
  const preset = presetOf(s.period);
  return {
    name: s.name,
    price: centsToInput(s.priceCents),
    preset,
    customEvery: String(s.period.every),
    customUnit: s.period.unit,
    nextDate: nextOccurrence(s.anchorDate, s.period, today),
    categoryId: s.categoryId,
    paymentLabel: s.paymentLabel ?? '',
    hasTrial: !!s.trialEndDate,
    trialEndDate: s.trialEndDate ?? '',
    cancelUrl: s.cancelUrl ?? '',
    note: s.note ?? '',
  };
}

/** Ajoute https:// si l'utilisateur a tapé « netflix.com/account ». */
export function normalizeUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return v;
  return `https://${v}`;
}

/**
 * Convertit et valide la saisie.
 * En modification, si la date et la périodicité n'ont pas bougé, on garde la date
 * de référence d'origine : un abonnement du 31 affiché « 30 nov. » reste un abonnement du 31.
 */
export function inputFromValues(
  v: FormValues,
  original: Subscription | undefined,
  today: ISODate,
): { input: SubscriptionInput; errors?: undefined } | { input?: undefined; errors: FormErrors } {
  const errors: FormErrors = {};
  const name = v.name.trim();
  if (!name) errors.name = 'Donne un nom à cet abonnement.';
  else if (name.length > 80) errors.name = '80 caractères maximum.';

  const priceCents = parseEuros(v.price);
  if (priceCents === null) errors.price = v.price.trim() ? 'Montant invalide, par exemple 9,99.' : 'Indique le prix.';

  const period = periodFromValues(v);
  if (!period) errors.customEvery = 'Choisis un nombre entre 1 et 52.';

  if (!v.nextDate) errors.nextDate = 'Indique la date du prochain prélèvement.';
  else if (!isValidISODate(v.nextDate)) errors.nextDate = 'Date invalide.';

  if (v.hasTrial) {
    if (!v.trialEndDate) errors.trialEndDate = 'Indique la fin de l’essai.';
    else if (!isValidISODate(v.trialEndDate)) errors.trialEndDate = 'Date invalide.';
  }

  const paymentLabel = v.paymentLabel.trim();
  if (paymentLabel && looksLikeCardNumber(paymentLabel)) {
    errors.paymentLabel = 'Mets seulement un libellé (« CB perso »), jamais un numéro de carte.';
  }

  const cancelUrl = normalizeUrl(v.cancelUrl);
  if (cancelUrl && !isSafeUrl(cancelUrl)) errors.cancelUrl = 'Lien invalide.';

  if (Object.keys(errors).length || priceCents === null || !period || !v.nextDate) return { errors };

  let anchorDate: ISODate = v.nextDate;
  if (original) {
    const samePeriod = original.period.unit === period.unit && original.period.every === period.every;
    if (samePeriod && v.nextDate === nextOccurrence(original.anchorDate, original.period, today)) {
      anchorDate = original.anchorDate;
    }
  }

  const input: SubscriptionInput = { name, priceCents, period, anchorDate, categoryId: v.categoryId };
  if (original?.startDate) input.startDate = original.startDate;
  if (paymentLabel) input.paymentLabel = paymentLabel;
  if (v.hasTrial && v.trialEndDate) input.trialEndDate = v.trialEndDate;
  if (cancelUrl) input.cancelUrl = cancelUrl;
  if (v.note.trim()) input.note = v.note.trim();
  return { input };
}
