import { describe, expect, it } from 'vitest';
import { categorize } from '../src/receipts/categorize';
import { parseReceiptText } from '../src/receipts/parse';
import { foodCents, type Receipt } from '../src/receipts/model';

const TODAY = '2026-11-30';

describe('classement des articles', () => {
  it.each([
    ['POM GOLDEN X6', 'fruits-legumes'],
    ['BANANE BIO', 'fruits-legumes'],
    ['YAOUR NAT X8', 'cremerie'],
    ['EMMENTAL RAPE 200G', 'cremerie'],
    ['STEAK HACHE 5%', 'viande-poisson'],
    ['BAGUETTE TRADITION', 'boulangerie'],
    ['SAUCE TOMATE BASILIC', 'epicerie'],
    ['PATES SPAGHETTI 500G', 'epicerie'],
    ['EAU MIN CRISTALINE 6X1.5L', 'boissons'],
    ['COCA COLA 1.25L', 'boissons'],
    ['GLACE VANILLE', 'surgeles'],
    ['PAPIER TOILETTE X12', 'maison'],
    ['GEL DOUCHE', 'maison'],
    ['GATEAU CHOCOLAT', 'sucre'],
    ['POIREAU', 'fruits-legumes'],
    ['VINAIGRE BALSAMIQUE', 'epicerie'],
    ['ZZZ 123', 'autre'],
  ])('%s → %s', (label, cat) => {
    expect(categorize(label)).toBe(cat);
  });
});

describe('lecture d’un ticket', () => {
  const ticket = `CARREFOUR MARKET
  12 RUE DE LA PAIX 69002 LYON
  TEL 04 78 00 00 00
  25/11/2026 18:42
  BANANE BIO           1,89 A
  YAOUR NAT X8         2,35 A
  TOMATES GRAPPE
  0,512 kg x 2,99 €/kg  1,53 A
  COCA COLA 1.25L      1,79 B
  2 x 1,25
  PATES SPAGHETTI      2,50 A
  REMISE IMMEDIATE    -0,50 A
  PAPIER TOILETTE X12  4,99 B
  SOUS TOTAL          14,55
  TOTAL A PAYER       14,55
  CB                  14,55
  TVA 5,5%  0,51
  MERCI DE VOTRE VISITE`;

  const r = parseReceiptText(ticket, TODAY);

  it('trouve le magasin, la date et le total', () => {
    expect(r.store).toBe('Carrefour Market');
    expect(r.date).toBe('2026-11-25');
    expect(r.totalCents).toBe(1455);
  });

  it('retrouve les articles, pesées et quantités comprises', () => {
    expect(r.items.map((i) => [i.label, i.priceCents, i.category])).toEqual([
      ['Banane bio', 189, 'fruits-legumes'],
      ['Yaour nat x8', 235, 'cremerie'],
      ['Tomates grappe', 153, 'fruits-legumes'],
      ['Coca cola 1.25l', 179, 'boissons'],
      ['Pates spaghetti', 250, 'epicerie'],
      ['Remise immediate', -50, 'epicerie'],
      ['Papier toilette x12', 499, 'maison'],
    ]);
    expect(r.items.reduce((a, i) => a + i.priceCents, 0)).toBe(1455);
  });

  it('corrige les confusions de l’OCR dans les prix et ignore les lignes de paiement', () => {
    const t = parseReceiptText('LIDL\nLAIT DEMI ECREME 1,O9\nBEURRE DOUX 2.l9 A\nTOTAL 3,28\nVISA 3,28', TODAY);
    expect(t.store).toBe('Lidl');
    expect(t.items.map((i) => i.priceCents)).toEqual([109, 219]);
    expect(t.totalCents).toBe(328);
  });

  it('sans ligne TOTAL, le total est la somme des articles ; date future ignorée', () => {
    const t = parseReceiptText('Epicerie du coin\n01/01/2099\nPAIN 1,20\nOEUFS X6 2,10', TODAY);
    expect(t.store).toBe('Epicerie du coin');
    expect(t.date).toBeNull();
    expect(t.totalCents).toBe(330);
  });
});

describe('part alimentaire', () => {
  it('retire l’hygiène et la maison du total payé', () => {
    const base = { id: 'r', store: 'X', date: TODAY, source: 'scan', createdAt: '', updatedAt: '' } as const;
    const r: Receipt = {
      ...base,
      totalCents: 1000,
      items: [
        { id: 'a', label: 'Pain', priceCents: 300, category: 'boulangerie' },
        { id: 'b', label: 'Savon', priceCents: 200, category: 'maison' },
        { id: 'c', label: 'Lait', priceCents: 500, category: 'cremerie' },
      ],
    };
    expect(foodCents(r)).toBe(800);
    expect(foodCents({ ...r, items: [] })).toBe(1000);
  });
});

import { groceryStats } from '../src/receipts/stats';

describe('statistiques des courses', () => {
  const mk = (id: string, date: string, total: number, items: Receipt['items'] = [], store = 'Lidl'): Receipt => ({
    id, store, date, totalCents: total, items, source: 'manual', createdAt: '', updatedAt: '',
  });
  const receipts = [
    mk('a', '2026-11-03', 4000, [
      { id: '1', label: 'Pommes', priceCents: 1000, category: 'fruits-legumes' },
      { id: '2', label: 'Lessive', priceCents: 1000, category: 'maison' },
      { id: '3', label: 'Pâtes', priceCents: 2000, category: 'epicerie' },
    ]),
    mk('b', '2026-11-20', 2000, [], 'Carrefour'),
    mk('c', '2026-10-10', 4000),
    mk('d', '2026-06-01', 9999),
  ];
  const s = groceryStats(receipts, '2026-11-30');

  it('mois en cours, mois précédent et écart (alimentaire seulement)', () => {
    expect(s.foodThisMonth).toBe(3000 + 2000);
    expect(s.foodLastMonth).toBe(4000);
    expect(s.deltaPct).toBe(25);
    expect(s.paidThisMonth).toBe(6000);
    expect(s.nonFoodThisMonth).toBe(1000);
    expect(s.receiptsThisMonth).toBe(2);
  });

  it('panier moyen sur 3 mois, historique sur 6 mois', () => {
    expect(s.averageBasket).toBe(Math.round((4000 + 2000 + 4000) / 3));
    expect(s.months.map((m) => m.month)).toEqual(['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01']);
    expect(s.months.map((m) => m.food)).toEqual([9999, 0, 0, 0, 4000, 5000]);
  });

  it('rayons et magasins du mois', () => {
    expect(s.byCategory.map((c) => [c.id, c.cents])).toEqual([
      ['epicerie', 2000],
      ['autre', 2000],
      ['fruits-legumes', 1000],
      ['maison', 1000],
    ]);
    expect(s.byStore).toEqual([
      { store: 'Lidl', cents: 4000, count: 1 },
      { store: 'Carrefour', cents: 2000, count: 1 },
    ]);
  });
});
