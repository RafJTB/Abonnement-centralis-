import { isValidISODate, type ISODate } from '../domain/dates';
import type { Cents } from '../domain/money';
import { categorize, normalizeLabel } from './categorize';
import type { FoodCategory } from './model';

/**
 * Lecture du texte d'un ticket de caisse (sortie de l'OCR) : magasin, date, total, lignes.
 * Heuristiques pour les tickets français. Tout reste modifiable avant l'enregistrement.
 */

export interface ParsedItem {
  label: string;
  priceCents: Cents;
  category: FoodCategory;
}

export interface ParsedReceipt {
  store: string;
  date: ISODate | null;
  totalCents: Cents | null;
  items: ParsedItem[];
}

const STORES: [RegExp, string][] = [
  [/CARREFOUR\s*CITY/, 'Carrefour City'],
  [/CARREFOUR\s*MARKET/, 'Carrefour Market'],
  [/CARREFOUR\s*EXPRESS/, 'Carrefour Express'],
  [/CARREFOUR/, 'Carrefour'],
  [/LECLERC/, 'E.Leclerc'],
  [/AUCHAN/, 'Auchan'],
  [/\bLIDL\b/, 'Lidl'],
  [/\bALDI\b/, 'Aldi'],
  [/INTERMARCHE/, 'Intermarché'],
  [/HYPER\s*U\b/, 'Hyper U'],
  [/SUPER\s*U\b/, 'Super U'],
  [/U\s*EXPRESS/, 'U Express'],
  [/SYSTEME\s*U/, 'Système U'],
  [/MONOPRIX/, 'Monoprix'],
  [/FRANPRIX/, 'Franprix'],
  [/\bCASINO\b/, 'Casino'],
  [/\bCORA\b/, 'Cora'],
  [/\bNETTO\b/, 'Netto'],
  [/LEADER\s*PRICE/, 'Leader Price'],
  [/GRAND\s*FRAIS/, 'Grand Frais'],
  [/PICARD/, 'Picard'],
  [/BIOCOOP/, 'Biocoop'],
  [/NATURALIA/, 'Naturalia'],
  [/LA\s*VIE\s*CLAIRE/, 'La Vie Claire'],
  [/\bSPAR\b/, 'Spar'],
  [/\bVIVAL\b/, 'Vival'],
  [/\bMATCH\b/, 'Match'],
  [/\bG\s*20\b/, 'G20'],
  [/COLRUYT/, 'Colruyt'],
];

/** Lignes qui ne sont pas des articles (paiement, taxes, fidélité…). */
const SKIP = new RegExp(
  [
    'TOTAL', 'A PAYER', 'NET A', 'MONTANT', 'TVA', '\\bHT\\b', '\\bTTC\\b', 'TAUX', '\\bCB\\b', 'CARTE', 'BANCAIRE', 'ESPECES',
    'RENDU', 'MONNAIE', 'PAIEMENT', 'PAYE', 'DEBIT', 'CREDIT', 'SANS CONTACT', 'CONTACT', 'AUTORISATION', 'TRANSACTION',
    'NB ART', 'ARTICLES', 'ARTICLE\\(S\\)', 'TICKET', 'CAISSE', 'CAISSIER', 'MERCI', 'SIRET', 'SIREN', '\\bTEL\\b', 'FIDELITE',
    'POINTS', 'CAGNOTTE', 'SOLDE', 'BON D', 'EUROS', 'A CONSERVER', 'VISA', 'MASTERCARD', 'TPE', 'MAGASIN', 'HORAIRE',
    'OUVERT', 'WWW', 'HTTP', 'NUMERO', 'N° ', 'DATE', 'HEURE', 'CLIENT', 'VENDEUR', 'EMPORTER', 'ECONOMIE', 'VOUS AVEZ',
  ].join('|'),
);

const TOTAL_LINE = /(NET A PAYER|TOTAL A PAYER|A PAYER|MONTANT TTC|TOTAL TTC|\bTOTAL\b)/;
// Prix en fin de ligne, éventuellement suivi d'un code TVA (« 1,79 B ») séparé par une espace :
// « COCA 1.25L » n'est pas un prix de 1,25 €
const PRICE_END = /(?:^|\s)(-?\d{1,4}[.,]\d{2})\s*(?:€|EUR\b)?(?:\s+(?:[A-Z]{1,2}|\d|\*))?\s*$/;
const WEIGHT = /(\d+[.,]\d{2,3})\s*KG\b.*?(?:X|\*)\s*(\d+[.,]\d{2})/;
const QTY = /^(\d{1,2})\s*(?:X|\*)\s*(\d+[.,]\d{2})\b/;

/** Corrige les confusions courantes de l'OCR dans les nombres (O → 0, l/I → 1, S → 5). */
function fixDigits(line: string): string {
  return line.replace(/[0-9OoIlS][0-9OoIlS.,]*[.,][0-9OoIlS]{2}\b/g, (m) =>
    m.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5'),
  );
}

/** Majuscules sans accents, ponctuation conservée (virgules des prix, « € », « / »). */
const upper = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

const toCents = (s: string): Cents => Math.round(Number.parseFloat(s.replace(',', '.')) * 100);

/** Libellé lisible : sans codes ni quantités, en casse normale. */
export function cleanLabel(raw: string): string {
  const s = raw
    .replace(/\b\d{6,}\b/g, ' ') // codes EAN
    .replace(/\b\d+\s*(X|\*)\s*$/i, ' ')
    .replace(/[|_~^`"=<>{}[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-.*:,\s]+|[-.*:,\s]+$/g, '');
  if (!s) return '';
  const lower = s.toLocaleLowerCase('fr');
  return lower.charAt(0).toLocaleUpperCase('fr') + lower.slice(1);
}

function findDate(lines: string[], today: ISODate): ISODate | null {
  for (const l of lines) {
    const m = /\b(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})\b/.exec(l);
    if (!m) continue;
    const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    const iso = `${y}-${m[2]}-${m[1]}`;
    if (isValidISODate(iso) && iso <= today && iso >= '2000-01-01') return iso;
  }
  return null;
}

function findStore(lines: string[]): string {
  for (const l of lines.slice(0, 12)) {
    const n = normalizeLabel(l);
    for (const [re, name] of STORES) if (re.test(n)) return name;
  }
  for (const l of lines.slice(0, 5)) {
    const letters = l.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letters.length >= 3 && !PRICE_END.test(l)) return cleanLabel(l);
  }
  return '';
}

export function parseReceiptText(text: string, today: ISODate): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((l) => fixDigits(l.replace(/\s+/g, ' ').trim()))
    .filter(Boolean);

  const items: ParsedItem[] = [];
  const totals: Cents[] = [];
  let pendingLabel = '';

  for (const line of lines) {
    const n = upper(line);
    const price = PRICE_END.exec(n.replace(/(\d) ([.,]) ?(\d{2})\b/g, '$1$2$3'));
    if (TOTAL_LINE.test(n) && !/SOUS ?TOTAL/.test(n)) {
      if (price) totals.push(toCents(price[1]!));
      pendingLabel = '';
      continue;
    }
    if (SKIP.test(n)) {
      pendingLabel = '';
      continue;
    }
    if (!price) {
      // Ligne sans prix : souvent le libellé d'un article pesé (le prix suit sur la ligne d'après)
      const letters = n.replace(/[^A-Z]/g, '');
      pendingLabel = letters.length >= 3 && !QTY.test(n) ? line : '';
      continue;
    }
    const cents = toCents(price[1]!);
    if (cents === 0 || Math.abs(cents) > 50_000) continue;
    // Libellé pris sur la ligne d'origine pour garder les accents
    const orig = /(?:^|\s)(-?\d{1,4}\s?[.,]\s?\d{2})\s*(?:€|eur\b)?(?:\s+(?:[A-Za-z]{1,2}|\d|\*))?\s*$/i.exec(line);
    const before = (orig ? line.slice(0, orig.index) : n.slice(0, price.index)).trim();
    const beforeN = n.slice(0, price.index).trim();
    const letters = beforeN.replace(/[^A-Z]/g, '');

    // Ligne de pesée ou de quantité (« 0,512 kg x 2,99 €/kg 1,53 », « 2 x 1,25 2,50 ») : prix de l'article précédent
    if ((WEIGHT.test(beforeN) || QTY.test(beforeN) || letters.replace(/KG|X|EUR/g, '').length < 2) && letters.length < 6) {
      if (pendingLabel) {
        items.push({ label: cleanLabel(pendingLabel), priceCents: cents, category: categorize(pendingLabel) });
        pendingLabel = '';
      } else if (items.length && QTY.test(beforeN)) {
        // Quantité affichée après l'article : le prix de la ligne remplace le prix unitaire
        items[items.length - 1]!.priceCents = cents;
      }
      continue;
    }

    const isDiscount = cents < 0 || /REMISE|REDUC|PROMO|BON |COUPON|AVANTAGE/.test(beforeN);
    const label = cleanLabel(before) || 'Article';
    items.push({
      label: isDiscount && !/remise|réduc|promo/i.test(label) ? `Remise ${label}`.trim() : label,
      priceCents: isDiscount ? -Math.abs(cents) : cents,
      category: isDiscount && items.length ? items[items.length - 1]!.category : categorize(before),
    });
    pendingLabel = '';
  }

  // Le total : le plus grand montant parmi les lignes « TOTAL / À PAYER » (le sous-total est ignoré)
  const totalCents = totals.length ? Math.max(...totals) : items.length ? items.reduce((a, i) => a + i.priceCents, 0) : null;

  return { store: findStore(lines), date: findDate(lines, today), totalCents, items };
}
