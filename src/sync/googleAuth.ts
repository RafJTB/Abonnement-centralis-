/**
 * Connexion Google côté navigateur, sans serveur (OAuth 2.0 « client-side », flux par redirection).
 *
 * - On n'obtient qu'un jeton d'accès valable environ 1 h (pas de jeton de rafraîchissement
 *   sans serveur). À l'expiration, un aller-retour silencieux (prompt=none) en renouvelle un.
 * - La redirection (et non une fenêtre surgissante) fonctionne aussi dans une appli
 *   installée sur iPhone/iPad, où les fenêtres surgissantes posent problème.
 * - Seule autorisation demandée : le dossier caché de l'appli dans Google Drive.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const TOKEN_KEY = 'abonnements.google.token';
const PENDING_KEY = 'abonnements.google.pending';
const ENABLED_KEY = 'abonnements.google.enabled';
const SILENT_KEY = 'abonnements.google.silentAt';
/** Marge avant expiration : on considère le jeton périmé 2 min avant. */
const EXPIRY_MARGIN_MS = 120_000;

export const GOOGLE_CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
export const isSyncAvailable = () => !!GOOGLE_CLIENT_ID;

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

interface Pending {
  state: string;
  /** Écran à rouvrir après le retour de Google (ex. "#/reglages"). */
  returnHash: string;
  silent: boolean;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible */
  }
}

export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}

/** La synchro a-t-elle été activée sur cet appareil (même si le jeton a expiré) ? */
export const isSyncEnabled = () => read<boolean>(ENABLED_KEY) === true;

export function getValidToken(now = Date.now()): string | null {
  const t = read<StoredToken>(TOKEN_KEY);
  return t && t.expiresAt - EXPIRY_MARGIN_MS > now ? t.accessToken : null;
}

export function clearToken() {
  write(TOKEN_KEY, null);
}

function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Part vers Google. `silent` : sans aucun écran si la session Google est ouverte
 * et l'accès déjà accordé ; sinon Google renvoie une erreur et on proposera le bouton.
 */
export function startSignIn({ silent = false } = {}): void {
  if (!GOOGLE_CLIENT_ID) throw new Error('Synchronisation non configurée');
  const state = randomState();
  const pending: Pending = { state, returnHash: window.location.hash || '#/reglages', silent };
  write(PENDING_KEY, pending);
  if (silent) write(SILENT_KEY, Date.now());
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state,
  });
  if (silent) params.set('prompt', 'none');
  window.location.assign(`${AUTH_URL}?${params}`);
}

export type RedirectResult =
  | { kind: 'none' }
  | { kind: 'signed-in'; silent: boolean }
  | { kind: 'needs-consent' }
  | { kind: 'error'; message: string };

/**
 * À appeler au démarrage, avant l'appli : lit la réponse de Google dans l'URL
 * (#access_token=… ou #error=…), la mémorise, puis remet l'écran d'origine.
 */
export function handleRedirect(): RedirectResult {
  const hash = window.location.hash.replace(/^#/, '');
  if (!/(^|&)(access_token|error)=/.test(hash)) return { kind: 'none' };
  const params = new URLSearchParams(hash);
  const pending = read<Pending>(PENDING_KEY);
  write(PENDING_KEY, null);
  const restore = (h: string) => window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${h}`);

  if (!pending || params.get('state') !== pending.state) {
    restore('#/reglages');
    return { kind: 'error', message: 'Réponse de Google inattendue. Réessaie.' };
  }
  restore(pending.returnHash);

  const error = params.get('error');
  if (error) {
    if (['interaction_required', 'login_required', 'consent_required', 'account_selection_required'].includes(error)) {
      return { kind: 'needs-consent' };
    }
    if (error === 'access_denied') return { kind: 'error', message: 'Connexion annulée.' };
    return { kind: 'error', message: `Google a refusé la connexion (${error}).` };
  }

  const accessToken = params.get('access_token');
  const expiresIn = Number(params.get('expires_in') ?? '3600');
  const scopes = (params.get('scope') ?? '').split(' ');
  if (!accessToken) return { kind: 'error', message: 'Jeton manquant.' };
  if (!scopes.includes(DRIVE_SCOPE)) {
    return { kind: 'error', message: 'Autorise l’accès à Google Drive (case à cocher) pour activer la synchronisation.' };
  }
  write(TOKEN_KEY, { accessToken, expiresAt: Date.now() + expiresIn * 1000 } satisfies StoredToken);
  write(ENABLED_KEY, true);
  return { kind: 'signed-in', silent: pending.silent };
}

/**
 * Renouvellement silencieux au démarrage si la synchro est activée et le jeton périmé.
 * Limité à une tentative toutes les 10 minutes pour ne jamais boucler.
 */
export function shouldTrySilentRenewal(now = Date.now()): boolean {
  if (!GOOGLE_CLIENT_ID || !isSyncEnabled() || getValidToken(now) || !navigator.onLine) return false;
  const last = read<number>(SILENT_KEY) ?? 0;
  return now - last > 10 * 60_000;
}

/** Déconnexion : révoque l'accès chez Google et oublie le jeton. Les données locales restent. */
export async function signOut(): Promise<void> {
  const t = read<StoredToken>(TOKEN_KEY);
  write(TOKEN_KEY, null);
  write(ENABLED_KEY, null);
  write(SILENT_KEY, null);
  if (t) {
    try {
      await fetch(`${REVOKE_URL}?token=${encodeURIComponent(t.accessToken)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
    } catch {
      /* hors ligne : le jeton expirera de lui-même */
    }
  }
}
