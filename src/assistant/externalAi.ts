/**
 * Appel à une IA externe avec la clé de l'utilisateur, directement depuis le navigateur.
 * - Claude : SDK officiel @anthropic-ai/sdk (chargé à la demande, pour ne pas alourdir l'appli).
 * - Gemini : API REST de Google AI Studio.
 * Les questions et un résumé des abonnements sont envoyés au fournisseur choisi.
 */
import type { AiSettings } from './aiSettings';
import { DEFAULT_MODELS } from './aiSettings';
import { SYSTEM_PROMPT } from './aiContext';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiError';
  }
}

/** Dernières questions/réponses gardées pour le fil de la conversation. */
const HISTORY_TURNS = 8;

function withData(history: ChatTurn[], data: string): ChatTurn[] {
  const recent = history.slice(-HISTORY_TURNS);
  // L'historique doit commencer par une question de l'utilisateur
  while (recent.length && recent[0]!.role !== 'user') recent.shift();
  if (!recent.length) return recent;
  const last = recent[recent.length - 1]!;
  return [...recent.slice(0, -1), { role: 'user', text: `Données à jour :\n${data}\n\nQuestion : ${last.text}` }];
}

async function askClaude(settings: AiSettings, history: ChatTurn[], data: string, onText: (t: string) => void): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // La clé appartient à l'utilisateur et reste sur son appareil : l'appel direct depuis le navigateur est voulu.
  const client = new Anthropic({ apiKey: settings.apiKey.trim(), dangerouslyAllowBrowser: true, maxRetries: 1 });
  const messages = withData(history, data).map((t) => ({ role: t.role, content: t.text }));

  try {
    const stream = client.beta.messages.stream({
      model: settings.model || DEFAULT_MODELS.claude,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages,
      // Questions courtes de discussion : effort bas, réponses rapides et peu coûteuses
      output_config: { effort: 'low' },
      // Si un filtre de sécurité refuse à tort, un autre modèle reprend la même demande
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    let text = '';
    stream.on('text', (delta) => {
      text += delta;
      onText(text);
    });
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') {
      throw new AiError('Claude a refusé de répondre à cette question.');
    }
    return text.trim() || final.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('Clé API Claude invalide. Vérifie-la dans les réglages.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError('Cette clé n’a pas accès à ce modèle.');
    if (e instanceof Anthropic.NotFoundError) throw new AiError('Modèle Claude introuvable. Choisis-en un autre dans les réglages.');
    if (e instanceof Anthropic.RateLimitError) throw new AiError('Trop de demandes pour le moment. Réessaie dans un instant.');
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('Impossible de joindre Claude (pas de connexion ?).');
    if (e instanceof Anthropic.APIError) throw new AiError(`Erreur de l’API Claude (${e.status ?? '?'}).`);
    throw new AiError('Erreur inattendue avec Claude.');
  }
}

async function askGemini(settings: AiSettings, history: ChatTurn[], data: string): Promise<string> {
  const model = settings.model || DEFAULT_MODELS.gemini;
  const contents = withData(history, data).map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] }));
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey.trim() },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }, contents }),
    });
  } catch {
    throw new AiError('Impossible de joindre Gemini (pas de connexion ?).');
  }
  if (res.status === 400 || res.status === 403) throw new AiError('Clé API Gemini refusée. Vérifie-la dans les réglages.');
  if (res.status === 404) throw new AiError('Modèle Gemini introuvable. Change-le dans les réglages.');
  if (res.status === 429) throw new AiError('Quota Gemini atteint. Réessaie plus tard.');
  if (!res.ok) throw new AiError(`Erreur de l’API Gemini (${res.status}).`);
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
  if (!text) throw new AiError('Gemini n’a pas donné de réponse.');
  return text;
}

export function askExternalAi(settings: AiSettings, history: ChatTurn[], data: string, onText: (t: string) => void): Promise<string> {
  if (settings.provider === 'claude') return askClaude(settings, history, data, onText);
  if (settings.provider === 'gemini') return askGemini(settings, history, data);
  return Promise.reject(new AiError('Aucune IA configurée.'));
}
