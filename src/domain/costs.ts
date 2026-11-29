import { addDays, endOfMonth, startOfMonth, type ISODate } from './dates';
import { divRound, type Cents } from './money';
import type { Category, Period, Subscription } from './model';
import { chargeDatesBetween } from './recurrence';

/**
 * Nombre moyen de semaines par an dans le calendrier grégorien :
 * 365,2425 / 7 = 52,1775. On l'exprime en fraction entière 3 652 425 / 70 000
 * pour rester en arithmétique entière.
 */
const WEEKS_PER_YEAR_NUM = 3_652_425;
const WEEKS_PER_YEAR_DEN = 70_000;

/**
 * Coût annuel moyen d'un prix pour une périodicité, en centimes entiers.
 * - mensuel 9,99 € → 119,88 €
 * - hebdo 5 € → 260,89 € (52,1775 semaines, pas 52)
 * - tous les 2 ans 100 € → 50 €
 */
export function annualCents(priceCents: Cents, period: Period): Cents {
  switch (period.unit) {
    case 'week':
      return divRound(priceCents * WEEKS_PER_YEAR_NUM, WEEKS_PER_YEAR_DEN * period.every);
    case 'month':
      return divRound(priceCents * 12, period.every);
    case 'year':
      return divRound(priceCents, period.every);
  }
}

/** Coût mensuel lissé d'un abonnement seul. */
export function monthlyCents(priceCents: Cents, period: Period): Cents {
  return divRound(annualCents(priceCents, period), 12);
}

/** Un abonnement compte dans les coûts récurrents s'il est actif. */
export function countsInRecurring(sub: Subscription): boolean {
  return sub.status === 'active';
}

export function isInTrial(sub: Subscription, today: ISODate): boolean {
  return !!sub.trialEndDate && today < sub.trialEndDate;
}

export interface RecurringTotals {
  /** Coût annuel des abonnements actifs. */
  annualCents: Cents;
  /** Coût mensuel lissé = annuel / 12, arrondi une seule fois. */
  monthlyCents: Cents;
  /** Part du mensuel lissé due à des abonnements encore en essai gratuit. */
  trialMonthlyCents: Cents;
  activeCount: number;
}

/**
 * Totaux lissés. On additionne les coûts annuels puis on divise par 12
 * une seule fois : additionner des mensuels déjà arrondis cumulerait les erreurs.
 * Les abonnements en essai sont inclus (c'est ce qu'ils coûteront),
 * leur part est donnée à part pour l'affichage.
 */
export function recurringTotals(subs: Subscription[], today: ISODate): RecurringTotals {
  let annual = 0;
  let trialAnnual = 0;
  let activeCount = 0;
  for (const s of subs) {
    if (!countsInRecurring(s)) continue;
    const a = annualCents(s.priceCents, s.period);
    annual += a;
    if (isInTrial(s, today)) trialAnnual += a;
    activeCount++;
  }
  return {
    annualCents: annual,
    monthlyCents: divRound(annual, 12),
    trialMonthlyCents: divRound(trialAnnual, 12),
    activeCount,
  };
}

export interface Charge {
  subscriptionId: string;
  date: ISODate;
  amountCents: Cents;
}

/** Tous les prélèvements réels entre deux dates incluses, triés par date puis par nom. */
export function chargesBetween(subs: Subscription[], start: ISODate, end: ISODate): Charge[] {
  const names = new Map(subs.map((s) => [s.id, s.name]));
  const out: Charge[] = [];
  for (const s of subs) {
    for (const date of chargeDatesBetween(s, start, end)) {
      out.push({ subscriptionId: s.id, date, amountCents: s.priceCents });
    }
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (names.get(a.subscriptionId) ?? '').localeCompare(names.get(b.subscriptionId) ?? '', 'fr'),
  );
}

export interface MonthCharges {
  start: ISODate;
  end: ISODate;
  /** Total des prélèvements du mois civil. */
  totalCents: Cents;
  /** Prélèvements datés d'avant aujourd'hui. */
  paidCents: Cents;
  /** Prélèvements d'aujourd'hui jusqu'à la fin du mois. */
  upcomingCents: Cents;
  charges: Charge[];
}

/**
 * Ce qui est réellement prélevé sur le mois civil de `today`.
 * Inclut les abonnements mis en pause ou résiliés en cours de mois
 * pour les échéances antérieures à la pause.
 */
export function monthCharges(subs: Subscription[], today: ISODate): MonthCharges {
  const start = startOfMonth(today);
  const end = endOfMonth(today);
  const charges = chargesBetween(subs, start, end);
  let paid = 0;
  let upcoming = 0;
  for (const c of charges) {
    if (c.date < today) paid += c.amountCents;
    else upcoming += c.amountCents;
  }
  return { start, end, totalCents: paid + upcoming, paidCents: paid, upcomingCents: upcoming, charges };
}

/** Prélèvements à venir sur `days` jours, aujourd'hui inclus. */
export function upcomingCharges(subs: Subscription[], today: ISODate, days = 30): Charge[] {
  return chargesBetween(subs, today, addDays(today, days));
}

export interface CategoryShare {
  categoryId: string;
  name: string;
  color: string;
  monthlyCents: Cents;
  /** Part du total, entre 0 et 1. */
  share: number;
  count: number;
}

/** Répartition du coût mensuel lissé par catégorie, de la plus chère à la moins chère. */
export function categoryBreakdown(subs: Subscription[], categories: Category[]): CategoryShare[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const annualByCat = new Map<string, { annual: number; count: number }>();
  let total = 0;
  for (const s of subs) {
    if (!countsInRecurring(s)) continue;
    const key = byId.has(s.categoryId) ? s.categoryId : '__unknown__';
    const a = annualCents(s.priceCents, s.period);
    const cur = annualByCat.get(key) ?? { annual: 0, count: 0 };
    cur.annual += a;
    cur.count++;
    annualByCat.set(key, cur);
    total += a;
  }
  return [...annualByCat.entries()]
    .map(([categoryId, { annual, count }]) => {
      const cat = byId.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Sans catégorie',
        color: cat?.color ?? '#94a3b8',
        monthlyCents: divRound(annual, 12),
        share: total === 0 ? 0 : annual / total,
        count,
      };
    })
    .sort((a, b) => b.monthlyCents - a.monthlyCents || a.name.localeCompare(b.name, 'fr'));
}
