import { useSyncExternalStore } from 'react';
/**
 * Réglages de l'IA externe, propres à cet appareil (jamais synchronisés : la clé reste ici).
 */
export type AiProvider = 'none' | 'claude' | 'gemini';
/** auto : l'IA ne répond que si l'assistant local ne comprend pas. always : toutes les questions. */
export type AiMode = 'auto' | 'always';

export interface AiSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
  mode: AiMode;
}

export const DEFAULT_MODELS: Record<Exclude<AiProvider, 'none'>, string> = {
  claude: 'claude-opus-5-5',
  gemini: 'gemini-2.5-flash',
};

export const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (le plus capable)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (équilibré)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (le moins cher)' },
];

const KEY = 'abonnements.ai';
const DEFAULT: AiSettings = { provider: 'none', apiKey: '', model: '', mode: 'auto' };

export function loadAiSettings(): AiSettings {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT;
  }
}

export function saveAiSettings(s: AiSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignoré */
  }
  listeners.forEach((l) => l());
}

const listeners = new Set<() => void>();
export function subscribeAiSettings(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const isAiReady = (s: AiSettings) => s.provider !== 'none' && s.apiKey.trim().length > 10;

export const providerName = (p: AiProvider) => (p === 'claude' ? 'Claude (Anthropic)' : p === 'gemini' ? 'Gemini (Google)' : 'aucune');

// Instantané stable pour React (useSyncExternalStore exige le même objet tant que rien ne change)
let snapshot: AiSettings | null = null;
subscribeAiSettings(() => (snapshot = loadAiSettings()));
function getSnapshot(): AiSettings {
  return (snapshot ??= loadAiSettings());
}

/** Réglages de l'IA, mis à jour en direct quand ils changent. */
export function useAiSettings(): AiSettings {
  return useSyncExternalStore(subscribeAiSettings, getSnapshot, getSnapshot);
}
