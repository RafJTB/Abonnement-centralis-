import { handleRedirect, shouldTrySilentRenewal, startSignIn, type RedirectResult } from './googleAuth';

/**
 * Démarrage : traite le retour de Google (#access_token…), ou relance silencieusement
 * la connexion si le jeton a expiré. Renvoie false si la page part chez Google.
 */
export let bootRedirect: RedirectResult = { kind: 'none' };

export function bootSync(): boolean {
  try {
    bootRedirect = handleRedirect();
    if (bootRedirect.kind === 'none' && shouldTrySilentRenewal()) {
      startSignIn({ silent: true });
      return false;
    }
  } catch {
    bootRedirect = { kind: 'none' };
  }
  return true;
}
