import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const HOUR = 60 * 60 * 1000;
/** Fenêtre de démarrage pendant laquelle une mise à jour s'applique toute seule. */
const STARTUP_WINDOW_MS = 20_000;

// L'utilisateur a-t-il commencé à interagir ? (après, on ne recharge plus sans son accord)
let interacted = false;
if (typeof window !== 'undefined') {
  const mark = () => {
    interacted = true;
  };
  window.addEventListener('pointerdown', mark, { once: true, capture: true });
  window.addEventListener('keydown', mark, { once: true, capture: true });
}

/**
 * Service worker : précharge l'appli pour le hors-ligne et vérifie les mises à jour
 * au démarrage, au retour sur l'appli et toutes les heures.
 * - Trouvée au démarrage (avant toute interaction) : appliquée tout de suite,
 *   il n'y a encore rien à perdre.
 * - Trouvée en cours d'utilisation : message « Mettre à jour », l'utilisateur décide.
 */
export function usePwaUpdate() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => {});
      };
      check(); // dès le démarrage : une version publiée depuis la dernière visite est trouvée tout de suite
      document.addEventListener('visibilitychange', check);
      window.setInterval(check, HOUR);
    },
  });

  const startup = needRefresh && !interacted && performance.now() < STARTUP_WINDOW_MS;
  useEffect(() => {
    if (startup) void updateServiceWorker(true);
  }, [startup, updateServiceWorker]);

  return {
    needRefresh: needRefresh && !startup,
    offlineReady,
    apply: () => void updateServiceWorker(true),
    dismiss: () => {
      setNeedRefresh(false);
      setOfflineReady(false);
    },
  };
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Installation : invite native (Android, Chrome, Edge) ou instructions (iPhone, iPad, Safari). */
export function useInstall() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return {
    installed,
    canPrompt: !!event,
    needsManualSteps: !installed && !event && isIOS(),
    prompt: async () => {
      if (!event) return false;
      await event.prompt();
      const { outcome } = await event.userChoice;
      setEvent(null);
      return outcome === 'accepted';
    },
  };
}
