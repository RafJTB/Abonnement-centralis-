import { addMonthsClamped, endOfMonth, startOfMonth, type ISODate } from '../domain/dates';
import type { Cents } from '../domain/money';
import { FOOD_CATEGORIES, foodCents, receiptByCategory, type FoodCategory, type Receipt } from './model';

const inMonth = (r: Receipt, month: ISODate) => r.date >= startOfMonth(month) && r.date <= endOfMonth(month);

export interface GroceryStats {
  /** Dépenses alimentaires du mois en cours (hygiène et maison exclues). */
  foodThisMonth: Cents;
  foodLastMonth: Cents;
  /** Écart en % avec le mois précédent, null s'il n'y a rien à comparer. */
  deltaPct: number | null;
  /** Total payé (tout compris) ce mois-ci. */
  paidThisMonth: Cents;
  nonFoodThisMonth: Cents;
  receiptsThisMonth: number;
  /** Panier moyen sur les 3 derniers mois (total payé par ticket). */
  averageBasket: Cents | null;
  /** 6 derniers mois, du plus ancien au plus récent. */
  months: { month: ISODate; food: Cents }[];
  /** Rayons du mois en cours, du plus gros au plus petit. */
  byCategory: { id: FoodCategory; name: string; color: string; cents: Cents }[];
  /** Magasins du mois en cours. */
  byStore: { store: string; cents: Cents; count: number }[];
}

export function groceryStats(receipts: Receipt[], today: ISODate): GroceryStats {
  const prev = addMonthsClamped(startOfMonth(today), -1);
  const cur = receipts.filter((r) => inMonth(r, today));
  const last = receipts.filter((r) => inMonth(r, prev));
  const sumFood = (rs: Receipt[]) => rs.reduce((a, r) => a + foodCents(r), 0);
  const sumPaid = (rs: Receipt[]) => rs.reduce((a, r) => a + r.totalCents, 0);

  const foodThisMonth = sumFood(cur);
  const foodLastMonth = sumFood(last);
  const paidThisMonth = sumPaid(cur);

  const since = addMonthsClamped(startOfMonth(today), -2);
  const recent = receipts.filter((r) => r.date >= since && r.date <= today);

  const cats = new Map<FoodCategory, Cents>();
  for (const r of cur) for (const [k, v] of receiptByCategory(r)) cats.set(k, (cats.get(k) ?? 0) + v);
  const byCategory = FOOD_CATEGORIES.map((c) => ({ id: c.id, name: c.name, color: c.color, cents: cats.get(c.id) ?? 0 }))
    .filter((c) => c.cents > 0)
    .sort((a, b) => b.cents - a.cents);

  const stores = new Map<string, { cents: Cents; count: number }>();
  for (const r of cur) {
    const key = r.store.trim() || 'Magasin inconnu';
    const s = stores.get(key) ?? { cents: 0, count: 0 };
    stores.set(key, { cents: s.cents + r.totalCents, count: s.count + 1 });
  }

  return {
    foodThisMonth,
    foodLastMonth,
    deltaPct: foodLastMonth ? Math.round(((foodThisMonth - foodLastMonth) / foodLastMonth) * 100) : null,
    paidThisMonth,
    nonFoodThisMonth: Math.max(0, paidThisMonth - foodThisMonth),
    receiptsThisMonth: cur.length,
    averageBasket: recent.length ? Math.round(sumPaid(recent) / recent.length) : null,
    months: [-5, -4, -3, -2, -1, 0].map((k) => {
      const m = addMonthsClamped(startOfMonth(today), k);
      return { month: m, food: sumFood(receipts.filter((r) => inMonth(r, m))) };
    }),
    byCategory,
    byStore: [...stores.entries()].map(([store, v]) => ({ store, ...v })).sort((a, b) => b.cents - a.cents),
  };
}
