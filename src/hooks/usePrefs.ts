import { useEffect, useState, useSyncExternalStore } from 'react';

/** Préférences propres à cet appareil (non synchronisées). */
const NAME_KEY = 'abonnements.firstName';
const listeners = new Set<() => void>();

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
let name = readName();

export const getFirstName = () => name;

/**
 * Prénom tiré du nom du compte Google (« Rafael Jeantin » → « Rafael »).
 * Seulement si aucun prénom n'a été saisi : un choix de l'utilisateur n'est jamais écrasé.
 */
export function firstNameFromGoogle(displayName: string | null | undefined): boolean {
  if (getFirstName() || !displayName) return false;
  const first = displayName.trim().split(/\s+/)[0] ?? '';
  // Pas une adresse ni un identifiant : au moins une lettre, pas de « @ »
  if (!first || first.includes('@') || !/\p{L}/u.test(first)) return false;
  setFirstName(first.charAt(0).toLocaleUpperCase('fr') + first.slice(1));
  return true;
}

export function setFirstName(v: string) {
  name = v.trim().slice(0, 30);
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignoré */
  }
  listeners.forEach((l) => l());
}

export function useFirstName(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => name,
  );
}

/** Vrai si la requête média correspond (mise à jour au redimensionnement). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Demande d'ouvrir l'import en arrivant sur les réglages. */
export const IMPORT_FLAG = 'abonnements.openImport';

/** État de la connexion réseau. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  return online;
}
