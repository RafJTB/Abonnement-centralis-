/**
 * Pilote de la synchronisation : état affiché, déclencheurs (ouverture, retour sur l'appli,
 * retour du réseau, modifications locales) et une seule passe à la fois.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { db } from '../db/db';
import { AuthExpiredError, DriveError, googleDriveStore, type SyncStore } from './drive';
import { syncOnce } from './engine';
import { getValidToken, isSyncAvailable, isSyncEnabled, signOut as googleSignOut, clearToken } from './googleAuth';
import { readLocalDoc } from './engine';
import { contentKey } from './merge';
import { firstNameFromGoogle, getFirstName } from '../hooks/usePrefs';

export type SyncPhase = 'unavailable' | 'off' | 'idle' | 'syncing' | 'needs-auth' | 'error';

export interface SyncState {
  phase: SyncPhase;
  lastSyncAt: string | null;
  email: string | null;
  error: string | null;
}

const META_KEY = 'abonnements.sync.meta';
interface Meta {
  lastSyncAt: string | null;
  email: string | null;
  fileId: string | null;
  lastKey: string | null;
  /** Le nom du compte Google a-t-il déjà été lu ? (une seule fois) */
  nameChecked?: boolean;
}

function loadMeta(): Meta {
  try {
    return { lastSyncAt: null, email: null, fileId: null, lastKey: null, ...JSON.parse(localStorage.getItem(META_KEY) ?? '{}') };
  } catch {
    return { lastSyncAt: null, email: null, fileId: null, lastKey: null };
  }
}

function saveMeta(m: Meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* ignoré */
  }
}

let meta = loadMeta();
let state: SyncState = computeIdleState();
const listeners = new Set<() => void>();
let running: Promise<void> | null = null;
let again = false;
let store: SyncStore = googleDriveStore(() => getValidToken());

function computeIdleState(): SyncState {
  const base = { lastSyncAt: meta.lastSyncAt, email: meta.email, error: null };
  if (!isSyncAvailable()) return { ...base, phase: 'unavailable' };
  if (!isSyncEnabled()) return { ...base, phase: 'off' };
  if (!getValidToken()) return { ...base, phase: 'needs-auth' };
  return { ...base, phase: 'idle' };
}

function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const getSyncState = () => state;

export function subscribeSync(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Pour les tests : remplace Google Drive par un faux stockage. */
export function __setStoreForTests(s: SyncStore) {
  store = s;
}

/**
 * Lance une synchronisation. Si une passe est déjà en cours, une seconde est enchaînée
 * à la fin (pour ne pas perdre une modification faite pendant la première).
 */
export function syncNow(): Promise<void> {
  if (!isSyncAvailable() || !isSyncEnabled()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (!getValidToken()) {
        set({ phase: 'needs-auth' });
        break;
      }
      if (!navigator.onLine) {
        set({ phase: 'idle', error: null });
        break;
      }
      set({ phase: 'syncing', error: null });
      try {
        if (!meta.email || (!meta.nameChecked && !getFirstName())) {
          const me = await store.whoAmI();
          meta.email = me?.email ?? meta.email;
          // Prénom de l'accueil rempli automatiquement depuis le compte Google, s'il est vide
          firstNameFromGoogle(me?.name);
          meta.nameChecked = true;
        }
        const out = await syncOnce(db, store, meta.fileId);
        const localKey = contentKey(await readLocalDoc(db));
        meta = { ...meta, fileId: out.fileId, lastSyncAt: new Date().toISOString(), lastKey: localKey };
        saveMeta(meta);
        set({ phase: 'idle', lastSyncAt: meta.lastSyncAt, email: meta.email, error: null });
      } catch (e) {
        if (e instanceof AuthExpiredError) {
          clearToken();
          set({ phase: 'needs-auth', error: null });
        } else {
          const msg = e instanceof DriveError ? e.message : (e as Error).message || 'Synchronisation impossible';
          set({ phase: 'error', error: msg });
        }
        break;
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Synchronise seulement si les données locales ont changé depuis la dernière passe. */
export async function syncIfChanged(): Promise<void> {
  if (!isSyncEnabled() || !getValidToken()) return;
  const key = contentKey(await readLocalDoc(db));
  if (key !== meta.lastKey) await syncNow();
}

export async function disconnect(): Promise<void> {
  await googleSignOut();
  meta = { lastSyncAt: null, email: null, fileId: null, lastKey: null };
  saveMeta(meta);
  set(computeIdleState());
}

/** À appeler après une connexion réussie (retour de Google). */
export function onSignedIn() {
  set(computeIdleState());
  void syncNow();
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(subscribeSync, getSyncState);
}

const DEBOUNCE_MS = 2500;
const PERIOD_MS = 5 * 60_000;

/**
 * Déclencheurs automatiques : au démarrage, au retour sur l'appli, au retour du réseau,
 * toutes les 5 minutes, et 2,5 s après une modification locale (`changeKey`).
 */
export function useAutoSync(changeKey: unknown) {
  useEffect(() => {
    if (!isSyncAvailable()) return;
    void syncNow();
    const onVisible = () => document.visibilityState === 'visible' && void syncNow();
    const onOnline = () => void syncNow();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void syncNow(), PERIOD_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!isSyncAvailable()) return;
    const t = window.setTimeout(() => void syncIfChanged(), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [changeKey]);
}
