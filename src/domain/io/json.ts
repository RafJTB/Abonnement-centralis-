import { categorySchema, subscriptionSchema, type Category, type Subscription } from '../model';
import { readReceipt, type Receipt } from '../../receipts/model';

export const EXPORT_APP_ID = 'abonnements';
export const EXPORT_VERSION = 1;

export interface ExportFile {
  app: typeof EXPORT_APP_ID;
  version: number;
  exportedAt: string;
  categories: Category[];
  subscriptions: Subscription[];
  /** Tickets de caisse (onglet Courses). Absent des fichiers plus anciens. */
  receipts?: Receipt[];
}

export function toExportJSON(
  data: { categories: Category[]; subscriptions: Subscription[]; receipts?: Receipt[] },
  now = new Date(),
): string {
  const file: ExportFile = {
    app: EXPORT_APP_ID,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    categories: data.categories,
    subscriptions: data.subscriptions,
    ...(data.receipts ? { receipts: data.receipts } : {}),
  };
  return JSON.stringify(file, null, 2);
}

export interface ImportIssue {
  /** Position dans le fichier (ligne CSV ou index JSON, à partir de 1). */
  row: number;
  message: string;
}

export interface ParsedImport {
  categories: Category[];
  subscriptions: Subscription[];
  /** null : le fichier ne contient pas de tickets (on ne touche pas à ceux de l'appareil). */
  receipts?: Receipt[] | null;
  issues: ImportIssue[];
}

function readEnvelope(
  raw: unknown,
): { version: number; categories: unknown[]; subscriptions: unknown[]; receipts: unknown[] | null } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== EXPORT_APP_ID || !Number.isInteger(r.version) || !Array.isArray(r.subscriptions)) return null;
  if (r.categories !== undefined && !Array.isArray(r.categories)) return null;
  return {
    version: r.version as number,
    categories: (r.categories as unknown[] | undefined) ?? [],
    subscriptions: r.subscriptions,
    receipts: Array.isArray(r.receipts) ? r.receipts : null,
  };
}

/**
 * Lit un export JSON. Les éléments invalides sont ignorés un par un et signalés,
 * pour qu'une seule ligne abîmée ne bloque pas tout l'import.
 */
export function parseExportJSON(text: string): ParsedImport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.");
  }
  const env = readEnvelope(raw);
  if (!env) throw new Error("Ce fichier JSON ne vient pas de l'appli Abonnements.");
  if (env.version > EXPORT_VERSION) {
    throw new Error("Ce fichier vient d'une version plus récente de l'appli. Mets-la à jour avant d'importer.");
  }

  const issues: ImportIssue[] = [];
  const categories: Category[] = [];
  env.categories.forEach((c, i) => {
    const r = categorySchema.safeParse(c);
    if (r.success) categories.push(r.data);
    else issues.push({ row: i + 1, message: `Catégorie ignorée : ${r.error.issues[0]?.message ?? 'invalide'}` });
  });

  const subscriptions: Subscription[] = [];
  env.subscriptions.forEach((s, i) => {
    const r = subscriptionSchema.safeParse(s);
    if (r.success) subscriptions.push(r.data);
    else {
      const first = r.error.issues[0];
      const where = first?.path.join('.') || 'élément';
      issues.push({ row: i + 1, message: `Abonnement ignoré (${where}) : ${first?.message ?? 'invalide'}` });
    }
  });

  let receipts: Receipt[] | null = null;
  if (env.receipts) {
    receipts = [];
    env.receipts.forEach((x, i) => {
      const r = readReceipt(x);
      if (r) receipts!.push(r);
      else issues.push({ row: i + 1, message: 'Ticket de caisse ignoré : contenu invalide' });
    });
  }

  return { categories, subscriptions, receipts, issues };
}
