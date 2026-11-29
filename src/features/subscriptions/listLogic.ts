import type { ISODate } from '../../domain/dates';
import { monthlyCents } from '../../domain/costs';
import type { Category, Subscription } from '../../domain/model';
import { nextChargeDate } from '../../domain/recurrence';
import { normalizeText } from '../format';

export type StatusFilter = 'all' | 'active' | 'trial' | 'paused' | 'cancelled';
export type SortKey = 'next' | 'price' | 'name' | 'category';

export interface ListOptions {
  query: string;
  status: StatusFilter;
  categoryId: string | null;
  sort: SortKey;
}

export const DEFAULT_LIST_OPTIONS: ListOptions = { query: '', status: 'all', categoryId: null, sort: 'next' };

export const SORT_LABELS: Record<SortKey, string> = {
  next: 'Prochaine échéance',
  price: 'Coût mensuel',
  name: 'Nom',
  category: 'Catégorie',
};

export function isTrial(s: Subscription, today: ISODate): boolean {
  return s.status === 'active' && !!s.trialEndDate && s.trialEndDate >= today;
}

export function matchesStatus(s: Subscription, status: StatusFilter, today: ISODate): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'active':
      return s.status === 'active';
    case 'trial':
      return isTrial(s, today);
    case 'paused':
      return s.status === 'paused';
    case 'cancelled':
      return s.status === 'cancelled';
  }
}

export function statusCounts(subs: Subscription[], today: ISODate): Record<StatusFilter, number> {
  const out: Record<StatusFilter, number> = { all: 0, active: 0, trial: 0, paused: 0, cancelled: 0 };
  for (const s of subs) {
    for (const k of Object.keys(out) as StatusFilter[]) if (matchesStatus(s, k, today)) out[k]++;
  }
  return out;
}

export interface ListItem {
  sub: Subscription;
  next: ISODate | undefined;
  monthly: number;
  category: Category | undefined;
}

/** Recherche, filtres et tri. Les abonnements arrêtés passent toujours après les actifs. */
export function buildList(
  subs: Subscription[],
  categories: Category[],
  opts: ListOptions,
  today: ISODate,
): ListItem[] {
  const cats = new Map(categories.map((c) => [c.id, c]));
  const q = normalizeText(opts.query.trim());

  const items = subs
    .filter((s) => matchesStatus(s, opts.status, today))
    .filter((s) => !opts.categoryId || s.categoryId === opts.categoryId)
    .filter((s) => {
      if (!q) return true;
      const hay = [s.name, cats.get(s.categoryId)?.name, s.paymentLabel, s.note].filter(Boolean).join(' ');
      return normalizeText(hay).includes(q);
    })
    .map<ListItem>((sub) => ({
      sub,
      next: nextChargeDate(sub, today),
      monthly: monthlyCents(sub.priceCents, sub.period),
      category: cats.get(sub.categoryId),
    }));

  const byName = (a: ListItem, b: ListItem) => a.sub.name.localeCompare(b.sub.name, 'fr', { sensitivity: 'base' });
  const rank = (i: ListItem) => (i.sub.status === 'active' ? 0 : i.sub.status === 'paused' ? 1 : 2);

  const cmp: Record<SortKey, (a: ListItem, b: ListItem) => number> = {
    next: (a, b) => (a.next ?? '9999') .localeCompare(b.next ?? '9999') || byName(a, b),
    price: (a, b) => b.monthly - a.monthly || byName(a, b),
    name: byName,
    category: (a, b) =>
      (a.category?.name ?? '').localeCompare(b.category?.name ?? '', 'fr') || byName(a, b),
  };

  return items.sort((a, b) => rank(a) - rank(b) || cmp[opts.sort](a, b));
}
