/**
 * Conversation de l'assistant : messages, envoi d'une question, aiguillage local / IA externe.
 * Gardée en mémoire de session (elle survit aux changements d'écran, pas à la fermeture).
 */
import { useSyncExternalStore } from 'react';
import { buildDataContext } from './aiContext';
import { isAiReady, loadAiSettings, type AiProvider } from './aiSettings';
import { askExternalAi, type ChatTurn } from './externalAi';
import { answer, type AssistantContext, type Reply } from './localEngine';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reply?: Reply;
  source?: 'local' | Exclude<AiProvider, 'none'>;
  pending?: boolean;
  error?: string;
}

const KEY = 'abonnements.chat';
let messages: ChatMessage[] = load();
const listeners = new Set<() => void>();
let counter = 0;

function load(): ChatMessage[] {
  try {
    return (JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as ChatMessage[]).filter((m) => !m.pending);
  } catch {
    return [];
  }
}

function commit(next: ChatMessage[]) {
  messages = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-60)));
  } catch {
    /* ignoré */
  }
  listeners.forEach((l) => l());
}

const update = (id: string, patch: Partial<ChatMessage>) => commit(messages.map((m) => (m.id === id ? { ...m, ...patch } : m)));
const nextId = () => `m${Date.now().toString(36)}${++counter}`;

export function useConversation(): ChatMessage[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => messages,
  );
}

export function clearConversation() {
  commit([]);
}

export const isBusy = () => messages.some((m) => m.pending);

/** Envoie une question. Le local répond tout de suite ; l'IA externe prend le relais si configurée. */
export async function ask(question: string, ctx: AssistantContext): Promise<void> {
  const q = question.trim();
  if (!q || isBusy()) return;
  const local = answer(q, ctx);
  const settings = loadAiSettings();
  const useAi = isAiReady(settings) && (settings.mode === 'always' || !local.understood);

  const userMsg: ChatMessage = { id: nextId(), role: 'user', text: q };
  if (!useAi) {
    commit([...messages, userMsg, { id: nextId(), role: 'assistant', text: local.text, reply: local, source: 'local' }]);
    return;
  }

  const provider = settings.provider as Exclude<AiProvider, 'none'>;
  const pendingId = nextId();
  const history: ChatTurn[] = [...messages, userMsg]
    .filter((m) => !m.error && m.text)
    .map((m) => ({ role: m.role, text: m.text }));
  commit([...messages, userMsg, { id: pendingId, role: 'assistant', text: '', source: provider, pending: true }]);

  try {
    const data = buildDataContext(ctx.subs, ctx.categories, ctx.today);
    const text = await askExternalAi(settings, history, data, (partial) => update(pendingId, { text: partial }));
    update(pendingId, { text, pending: false });
  } catch (e) {
    // En cas d'échec, la réponse locale reste disponible
    update(pendingId, {
      pending: false,
      source: 'local',
      text: local.text,
      reply: local,
      error: (e as Error).message || 'L’IA n’a pas pu répondre.',
    });
  }
}
