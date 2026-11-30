import type { ISODate } from '../domain/dates';
import type { Cents } from '../domain/money';

/** Rayons d'un ticket de caisse. « maison » n'est pas alimentaire (hygiène, entretien). */
export type FoodCategory =
  | 'fruits-legumes'
  | 'viande-poisson'
  | 'cremerie'
  | 'boulangerie'
  | 'epicerie'
  | 'sucre'
  | 'boissons'
  | 'surgeles'
  | 'maison'
  | 'autre';

export interface FoodCategoryInfo {
  id: FoodCategory;
  name: string;
  color: string;
  /** Compte dans les dépenses alimentaires ? */
  food: boolean;
}

export const FOOD_CATEGORIES: FoodCategoryInfo[] = [
  { id: 'fruits-legumes', name: 'Fruits & légumes', color: '#34c690', food: true },
  { id: 'viande-poisson', name: 'Viande & poisson', color: '#f26b79', food: true },
  { id: 'cremerie', name: 'Crèmerie & œufs', color: '#f2b24c', food: true },
  { id: 'boulangerie', name: 'Pain & viennoiseries', color: '#d49a6a', food: true },
  { id: 'epicerie', name: 'Épicerie', color: '#818cf8', food: true },
  { id: 'sucre', name: 'Sucré & biscuits', color: '#f472b6', food: true },
  { id: 'boissons', name: 'Boissons', color: '#60a5fa', food: true },
  { id: 'surgeles', name: 'Surgelés', color: '#5ec8d8', food: true },
  { id: 'maison', name: 'Hygiène & maison', color: '#a78bfa', food: false },
  { id: 'autre', name: 'Autre', color: '#94a3b8', food: true },
];

export const FOOD_CATEGORY_BY_ID = new Map(FOOD_CATEGORIES.map((c) => [c.id, c]));

export function isFoodCategory(x: unknown): x is FoodCategory {
  return typeof x === 'string' && FOOD_CATEGORY_BY_ID.has(x as FoodCategory);
}

export interface ReceiptItem {
  id: string;
  label: string;
  /** Prix payé pour la ligne (quantité comprise), remises en négatif. */
  priceCents: Cents;
  category: FoodCategory;
}

export interface Receipt {
  id: string;
  store: string;
  date: ISODate;
  /** Total payé, tel qu'écrit sur le ticket. */
  totalCents: Cents;
  items: ReceiptItem[];
  /** Comment le ticket a été saisi. */
  source: 'scan' | 'ai' | 'manual';
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type ReceiptInput = Omit<Receipt, 'id' | 'createdAt' | 'updatedAt'>;

/** Somme des lignes, par rayon. Si le ticket n'a pas de détail, tout va dans « Autre ». */
export function receiptByCategory(r: Receipt): Map<FoodCategory, Cents> {
  const m = new Map<FoodCategory, Cents>();
  if (!r.items.length) {
    m.set('autre', r.totalCents);
    return m;
  }
  for (const it of r.items) m.set(it.category, (m.get(it.category) ?? 0) + it.priceCents);
  return m;
}

/** Part alimentaire du ticket (tout sauf « Hygiène & maison »). */
export function foodCents(r: Receipt): Cents {
  if (!r.items.length) return r.totalCents;
  const nonFood = r.items.filter((i) => !FOOD_CATEGORY_BY_ID.get(i.category)?.food).reduce((a, i) => a + i.priceCents, 0);
  // Les lignes peuvent ne pas tomber juste (remises, lignes oubliées) : on part du total payé
  return Math.max(0, r.totalCents - nonFood);
}

/** Validation d'un ticket venant d'un fichier importé (les champs inconnus sont ignorés). */
export function readReceipt(raw: unknown): Receipt | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 200) => (typeof v === 'string' && v.length <= max ? v : null);
  const int = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && Math.abs(v) <= 100_000_000 ? v : null);
  const id = str(r.id, 100);
  const date = str(r.date, 10);
  const total = int(r.totalCents);
  if (!id || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || total === null || !Array.isArray(r.items) || r.items.length > 500) return null;
  const items: ReceiptItem[] = [];
  for (const it of r.items as unknown[]) {
    if (typeof it !== 'object' || it === null) return null;
    const o = it as Record<string, unknown>;
    const iid = str(o.id, 100);
    const label = str(o.label);
    const price = int(o.priceCents);
    if (!iid || label === null || price === null) return null;
    items.push({ id: iid, label, priceCents: price, category: isFoodCategory(o.category) ? o.category : 'autre' });
  }
  const source = r.source === 'ai' || r.source === 'manual' ? r.source : 'scan';
  const note = str(r.note, 2000);
  return {
    id,
    store: str(r.store) ?? '',
    date,
    totalCents: total,
    items,
    source,
    ...(note ? { note } : {}),
    createdAt: str(r.createdAt, 40) ?? new Date().toISOString(),
    updatedAt: str(r.updatedAt, 40) ?? new Date().toISOString(),
  };
}
