/**
 * Lecture d'un ticket par une IA (Claude ou Gemini), avec la clé de l'utilisateur.
 * Plus fiable que la lecture sur l'appareil pour les tickets froissés ou mal éclairés,
 * mais la photo du ticket est envoyée au fournisseur choisi.
 */
import { DEFAULT_MODELS, type AiSettings } from '../assistant/aiSettings';
import { AiError } from '../assistant/externalAi';
import { isValidISODate, type ISODate } from '../domain/dates';
import { categorize } from './categorize';
import { FOOD_CATEGORIES, isFoodCategory } from './model';
import type { ParsedReceipt } from './parse';

const PROMPT = `Tu lis la photo d'un ticket de caisse français. Réponds UNIQUEMENT par un objet JSON, sans texte autour :
{"store": "nom du magasin", "date": "AAAA-MM-JJ ou null", "total": 12.34, "items": [{"label": "libellé lisible", "price": 1.99, "category": "id"}]}
- "price" : montant payé pour la ligne (quantité ou poids compris), en euros ; une remise est négative.
- N'inclus pas les lignes de paiement, de TVA, de fidélité, ni le total dans "items".
- "label" : libellé du ticket rendu lisible (abréviations développées si évidentes), en français.
- "category" parmi : ${FOOD_CATEGORIES.map((c) => `${c.id} (${c.name})`).join(', ')}.
- Si une information est illisible, mets null.`;

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new AiError('Réponse de l’IA illisible.');
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AiError('Réponse de l’IA illisible.');
  }
}

const euros = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) && Math.abs(n) < 100_000 ? Math.round(n * 100) : null;
};

/** Valide la réponse de l'IA : rien n'est pris sans vérification. */
export function readAiReceipt(raw: unknown, today: ISODate): ParsedReceipt {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .slice(0, 300)
    .map((x) => {
      const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
      const label = typeof o.label === 'string' ? o.label.trim().slice(0, 120) : '';
      const price = euros(o.price);
      if (!label || price === null || price === 0) return null;
      return { label, priceCents: price, category: isFoodCategory(o.category) ? o.category : categorize(label) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const date = typeof r.date === 'string' && isValidISODate(r.date) && r.date <= today ? r.date : null;
  return {
    store: typeof r.store === 'string' ? r.store.trim().slice(0, 80) : '',
    date,
    totalCents: euros(r.total) ?? (items.length ? items.reduce((a, i) => a + i.priceCents, 0) : null),
    items,
  };
}

async function claude(settings: AiSettings, jpeg: string): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // Clé de l'utilisateur, gardée sur son appareil : appel direct depuis le navigateur voulu
  const client = new Anthropic({ apiKey: settings.apiKey.trim(), dangerouslyAllowBrowser: true, maxRetries: 1 });
  try {
    const msg = await client.messages.create({
      model: settings.model || DEFAULT_MODELS.claude,
      max_tokens: 4000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.split(',')[1] ?? '' } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    });
    if (msg.stop_reason === 'refusal') throw new AiError('Claude a refusé de lire cette image.');
    return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('Clé API Claude invalide. Vérifie-la dans les réglages.');
    if (e instanceof Anthropic.RateLimitError) throw new AiError('Trop de demandes pour le moment. Réessaie dans un instant.');
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('Impossible de joindre Claude (pas de connexion ?).');
    if (e instanceof Anthropic.APIError) throw new AiError(`Erreur de l’API Claude (${e.status ?? '?'}).`);
    throw new AiError('Erreur inattendue avec Claude.');
  }
}

async function gemini(settings: AiSettings, jpeg: string): Promise<string> {
  const model = settings.model || DEFAULT_MODELS.gemini;
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey.trim() },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: jpeg.split(',')[1] ?? '' } }, { text: PROMPT }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4000 },
      }),
    });
  } catch {
    throw new AiError('Impossible de joindre Gemini (pas de connexion ?).');
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new AiError('Clé API Gemini invalide ou modèle indisponible.');
  if (!res.ok) throw new AiError(`Erreur de l’API Gemini (${res.status}).`);
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
}

export async function readReceiptWithAi(settings: AiSettings, jpeg: string, today: ISODate): Promise<ParsedReceipt> {
  const text = settings.provider === 'gemini' ? await gemini(settings, jpeg) : await claude(settings, jpeg);
  return readAiReceipt(extractJson(text), today);
}
