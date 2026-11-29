import { isValidISODate, todayISO, toISODate, type ISODate } from '../dates';
import { centsToInput, parseEuros } from '../money';
import {
  FALLBACK_CATEGORY_ID,
  newId,
  periodLabel,
  subscriptionSchema,
  type Category,
  type Period,
  type Subscription,
  type SubscriptionStatus,
} from '../model';
import { monthlyCents } from '../costs';
import { nextOccurrence } from '../recurrence';
import type { ImportIssue, ParsedImport } from './json';

/* ------------------------------------------------------------------ */
/* Format                                                              */
/* ------------------------------------------------------------------ */

/**
 * Séparateur « ; » et virgule décimale : c'est ce qu'Excel attend en France.
 * Le BOM UTF-8 évite que les accents s'affichent mal à l'ouverture.
 */
const SEP = ';';
const BOM = '﻿';

const COLUMNS = [
  { key: 'id', label: 'Identifiant' },
  { key: 'name', label: 'Nom' },
  { key: 'price', label: 'Prix (€)' },
  { key: 'period', label: 'Périodicité' },
  { key: 'next', label: 'Prochaine échéance' },
  { key: 'category', label: 'Catégorie' },
  { key: 'payment', label: 'Moyen de paiement' },
  { key: 'trialEnd', label: "Fin d'essai" },
  { key: 'start', label: 'Date de début' },
  { key: 'cancelUrl', label: 'Lien de résiliation' },
  { key: 'note', label: 'Note' },
  { key: 'status', label: 'Statut' },
  { key: 'pausedAt', label: 'Date de pause' },
  { key: 'cancelledAt', label: 'Date de résiliation' },
  { key: 'monthly', label: 'Coût mensuel lissé (€)' }, // informatif, ignoré à l'import
  // Date de référence interne : garde le « jour 31 » qu'une échéance ramenée au 30 perdrait.
  { key: 'anchor', label: 'Date de référence' },
] as const;

type ColumnKey = (typeof COLUMNS)[number]['key'];

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  active: 'Actif',
  paused: 'En pause',
  cancelled: 'Résilié',
};

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

/** Neutralise les cellules qui seraient interprétées comme formules par un tableur. */
function protectFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function escapeCell(value: string): string {
  if (/[";\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCSV(
  subs: Subscription[],
  categories: Category[],
  today: ISODate = todayISO(),
): string {
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const lines = [COLUMNS.map((c) => c.label).join(SEP)];
  for (const s of subs) {
    const row: Record<ColumnKey, string> = {
      id: s.id,
      name: protectFormula(s.name),
      price: centsToInput(s.priceCents),
      period: periodLabel(s.period),
      // Prochaine échéance lisible pour un humain. Elle peut être « ramenée »
      // (31 → 30), c'est pourquoi la date de référence est aussi exportée.
      next: nextOccurrence(s.anchorDate, s.period, today),
      category: protectFormula(catName.get(s.categoryId) ?? ''),
      payment: protectFormula(s.paymentLabel ?? ''),
      trialEnd: s.trialEndDate ?? '',
      start: s.startDate ?? '',
      cancelUrl: protectFormula(s.cancelUrl ?? ''),
      note: protectFormula(s.note ?? ''),
      status: STATUS_LABEL[s.status],
      pausedAt: s.pausedAt ?? '',
      cancelledAt: s.cancelledAt ?? '',
      monthly: centsToInput(monthlyCents(s.priceCents, s.period)),
      anchor: s.anchorDate,
    };
    lines.push(COLUMNS.map((c) => escapeCell(row[c.key])).join(SEP));
  }
  return BOM + lines.join('\r\n') + '\r\n';
}

/* ------------------------------------------------------------------ */
/* Lecture CSV bas niveau (RFC 4180)                                   */
/* ------------------------------------------------------------------ */

export function detectSeparator(firstLine: string): string {
  const counts = new Map<string, number>([[';', 0], [',', 0], ['\t', 0]]);
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let best = ';';
  let bestCount = -1;
  for (const [sep, n] of counts) {
    if (n > bestCount) {
      best = sep;
      bestCount = n;
    }
  }
  return best;
}

export function parseCSVRows(text: string, sep?: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const separator = sep ?? detectSeparator(src.split(/\r?\n/, 1)[0] ?? '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === separator) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/* ------------------------------------------------------------------ */
/* Interprétation des valeurs                                          */
/* ------------------------------------------------------------------ */

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<string, ColumnKey> = {};
for (const c of COLUMNS) HEADER_ALIASES[normalize(c.label)] = c.key;
Object.assign(HEADER_ALIASES, {
  id: 'id',
  nom: 'name',
  name: 'name',
  prix: 'price',
  price: 'price',
  montant: 'price',
  periodicite: 'period',
  frequence: 'period',
  period: 'period',
  echeance: 'next',
  prochaineecheance: 'next',
  nextdate: 'next',
  categorie: 'category',
  category: 'category',
  moyendepaiement: 'payment',
  paiement: 'payment',
  payment: 'payment',
  finessai: 'trialEnd',
  findessai: 'trialEnd',
  finessaigratuit: 'trialEnd',
  findessaigratuit: 'trialEnd',
  datedebut: 'start',
  datededebut: 'start',
  lienresiliation: 'cancelUrl',
  liendresiliation: 'cancelUrl',
  note: 'note',
  notes: 'note',
  statut: 'status',
  status: 'status',
  datereference: 'anchor',
  anchordate: 'anchor',
} satisfies Record<string, ColumnKey>);

/** Accepte "2026-03-31", "31/03/2026", "31-03-2026", "31.03.2026". */
export function parseFlexibleDate(value: string): ISODate | null {
  const v = value.trim();
  if (isValidISODate(v)) return v;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = toISODate({ y: Number(m[3]), m: Number(m[2]), d: Number(m[1]) });
  return isValidISODate(iso) ? iso : null;
}

export function parsePeriod(value: string): Period | null {
  const v = normalize(value);
  const simple: Record<string, Period> = {
    hebdomadaire: { unit: 'week', every: 1 },
    hebdo: { unit: 'week', every: 1 },
    semaine: { unit: 'week', every: 1 },
    weekly: { unit: 'week', every: 1 },
    mensuel: { unit: 'month', every: 1 },
    mois: { unit: 'month', every: 1 },
    monthly: { unit: 'month', every: 1 },
    bimestriel: { unit: 'month', every: 2 },
    trimestriel: { unit: 'month', every: 3 },
    trimestre: { unit: 'month', every: 3 },
    quarterly: { unit: 'month', every: 3 },
    semestriel: { unit: 'month', every: 6 },
    semestre: { unit: 'month', every: 6 },
    annuel: { unit: 'year', every: 1 },
    an: { unit: 'year', every: 1 },
    annee: { unit: 'year', every: 1 },
    yearly: { unit: 'year', every: 1 },
    annual: { unit: 'year', every: 1 },
  };
  if (simple[v]) return simple[v];
  const m = /^tou(?:te)?s?les(\d+)(semaines?|mois|ans?|annees?)$/.exec(v);
  if (m) {
    const every = Number(m[1]);
    if (every < 1 || every > 52) return null;
    const u = m[2]!;
    const unit = u.startsWith('sem') ? 'week' : u === 'mois' ? 'month' : 'year';
    return { unit, every };
  }
  return null;
}

function parseStatus(value: string): SubscriptionStatus | null {
  const v = normalize(value);
  if (v === '' || v === 'actif' || v === 'active' || v === 'oui') return 'active';
  if (v === 'enpause' || v === 'pause' || v === 'paused') return 'paused';
  if (v === 'resilie' || v === 'cancelled' || v === 'canceled' || v === 'termine') return 'cancelled';
  return null;
}

function unprotect(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

const NEW_CATEGORY_COLORS = ['#6366f1', '#f97316', '#06b6d4', '#d946ef', '#10b981', '#eab308', '#f43f5e'];

/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

/**
 * Lit un CSV d'abonnements.
 * `categories` = catégories existantes : les noms inconnus créent de nouvelles catégories
 * (renvoyées dans `categories` du résultat), un nom vide range dans « Autre ».
 */
export function parseCSV(text: string, categories: Category[], now = new Date()): ParsedImport {
  const rows = parseCSVRows(text);
  if (rows.length === 0) throw new Error('Le fichier CSV est vide.');

  const header = rows[0]!.map((h) => HEADER_ALIASES[normalize(h)]);
  const col = (key: ColumnKey) => header.indexOf(key);
  for (const required of ['name', 'price', 'period', 'next'] as const) {
    if (col(required) === -1) {
      const label = COLUMNS.find((c) => c.key === required)!.label;
      throw new Error(`Colonne « ${label} » introuvable dans le CSV.`);
    }
  }

  const catByName = new Map(categories.map((c) => [normalize(c.name), c]));
  const newCategories: Category[] = [];
  const issues: ImportIssue[] = [];
  const subscriptions: Subscription[] = [];
  const stamp = now.toISOString();
  const seenIds = new Set<string>();

  rows.slice(1).forEach((cells, i) => {
    const line = i + 2; // ligne 1 = en-têtes
    const get = (key: ColumnKey) => {
      const idx = col(key);
      return idx === -1 ? '' : unprotect((cells[idx] ?? '').trim());
    };
    const fail = (message: string) => issues.push({ row: line, message });

    const priceCents = parseEuros(get('price'));
    if (priceCents === null) return fail(`Prix illisible : « ${get('price')} »`);
    const period = parsePeriod(get('period'));
    if (!period) return fail(`Périodicité inconnue : « ${get('period')} »`);
    // La date de référence (exports de l'appli) prime sur la prochaine échéance.
    const anchorRaw = get('anchor') || get('next');
    const anchorDate = parseFlexibleDate(anchorRaw);
    if (!anchorDate) return fail(`Date d'échéance illisible : « ${anchorRaw} »`);
    const status = parseStatus(get('status'));
    if (!status) return fail(`Statut inconnu : « ${get('status')} »`);

    const optDate = (key: ColumnKey): ISODate | undefined | false => {
      const raw = get(key);
      if (!raw) return undefined;
      return parseFlexibleDate(raw) ?? false;
    };
    const trialEndDate = optDate('trialEnd');
    const startDate = optDate('start');
    const pausedAt = optDate('pausedAt');
    const cancelledAt = optDate('cancelledAt');
    if (trialEndDate === false || startDate === false || pausedAt === false || cancelledAt === false) {
      return fail('Une des dates est illisible (format attendu : JJ/MM/AAAA ou AAAA-MM-JJ)');
    }

    // Catégorie
    let categoryId = FALLBACK_CATEGORY_ID;
    const catRaw = get('category');
    if (catRaw) {
      const key = normalize(catRaw);
      let cat = catByName.get(key);
      if (!cat) {
        cat = {
          id: newId(),
          name: catRaw.slice(0, 40),
          color: NEW_CATEGORY_COLORS[newCategories.length % NEW_CATEGORY_COLORS.length]!,
          icon: 'tag',
        };
        catByName.set(key, cat);
        newCategories.push(cat);
      }
      categoryId = cat.id;
    }

    let id = get('id');
    if (!id || seenIds.has(id)) id = newId();
    seenIds.add(id);

    const candidate = {
      id,
      name: get('name'),
      priceCents,
      period,
      anchorDate,
      startDate,
      categoryId,
      paymentLabel: get('payment') || undefined,
      trialEndDate,
      cancelUrl: get('cancelUrl') || undefined,
      note: get('note') || undefined,
      status,
      // Une pause/résiliation sans date part d'aujourd'hui
      pausedAt: status === 'paused' ? (pausedAt ?? todayISO(now)) : undefined,
      cancelledAt: status === 'cancelled' ? (cancelledAt ?? todayISO(now)) : undefined,
      createdAt: stamp,
      updatedAt: stamp,
    };
    const r = subscriptionSchema.safeParse(candidate);
    if (!r.success) {
      const first = r.error.issues[0];
      return fail(first?.message ?? 'Ligne invalide');
    }
    subscriptions.push(r.data);
  });

  // Ne garde que les nouvelles catégories réellement utilisées
  const used = new Set(subscriptions.map((s) => s.categoryId));
  return { categories: newCategories.filter((c) => used.has(c.id)), subscriptions, issues };
}
