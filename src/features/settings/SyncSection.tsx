import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { disconnect, syncNow, useSyncState } from '../../sync/controller';
import { startSignIn } from '../../sync/googleAuth';

function ago(iso: string | null, now: number): string {
  if (!iso) return 'jamais';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'à l’instant';
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

/** Logo Google officiel en couleurs (marque d'identification du bouton de connexion). */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.4 0 24 0 14.6 0 6.6 5.4 2.6 13.3l8 6.2C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.5 5.8c4.4-4 6.8-10 6.8-17.2z" />
      <path fill="#FBBC05" d="M10.6 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-8-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l8-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.8l-8 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function SyncSection() {
  const sync = useSyncState();
  const toast = useToast();
  const [now, setNow] = useState(Date.now());
  const [confirmOff, setConfirmOff] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  if (sync.phase === 'unavailable') return null;

  const connect = () => {
    try {
      startSignIn();
    } catch (e) {
      toast({ message: (e as Error).message, tone: 'error' });
    }
  };

  const status =
    sync.phase === 'syncing'
      ? 'Synchronisation…'
      : sync.phase === 'needs-auth'
        ? 'Reconnexion nécessaire'
        : sync.phase === 'error'
          ? sync.error ?? 'Erreur'
          : `Synchronisé ${ago(sync.lastSyncAt, now)}`;

  return (
    <section className="settings-group" aria-labelledby="s-sync">
      <h2 id="s-sync" className="group-title">Synchronisation</h2>
      <div className="glass settings-card list">
        {sync.phase === 'off' ? (
          <div className="sync-off">
            <p className="setting-sub">
              Retrouve tes abonnements sur tous tes appareils. Ils sont rangés dans un dossier caché de ton Google Drive,
              que seule cette appli peut lire.
            </p>
            <button type="button" className="btn google" onClick={connect}>
              <GoogleMark /> Se connecter avec Google
            </button>
          </div>
        ) : (
          <>
            <div className="setting static" aria-live="polite">
              <span
                className={`sync-dot ${sync.phase}`}
                aria-hidden="true"
              />
              <span className="setting-main">
                <span className="setting-title">{sync.email ?? 'Compte Google'}</span>
                <span className={`setting-sub ${sync.phase === 'error' ? 'danger-text' : ''}`}>{status}</span>
              </span>
              {sync.phase === 'needs-auth' ? (
                <button type="button" className="btn small" onClick={connect}>
                  Se reconnecter
                </button>
              ) : (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => void syncNow()}
                  disabled={sync.phase === 'syncing'}
                  aria-label="Synchroniser maintenant"
                >
                  <Icon name="repeat" size={16} className={sync.phase === 'syncing' ? 'spin' : ''} />
                  Synchroniser
                </button>
              )}
            </div>
            <button type="button" className="setting" onClick={() => setConfirmOff(true)}>
              <span className="sq sm" style={{ background: 'linear-gradient(145deg,#94a3b8,#64748b)' }}>
                <Icon name="x" size={17} />
              </span>
              <span className="setting-main">
                <span className="setting-title">Arrêter la synchronisation</span>
                <span className="setting-sub">Tes données restent sur cet appareil</span>
              </span>
            </button>
          </>
        )}
      </div>

      <Sheet
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title="Arrêter la synchronisation ?"
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setConfirmOff(false)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={async () => {
                await disconnect();
                setConfirmOff(false);
                toast({ message: 'Synchronisation arrêtée sur cet appareil' });
              }}
            >
              Arrêter
            </button>
          </>
        }
      >
        <p className="sheet-text">
          Cet appareil ne se synchronisera plus. Tes abonnements restent ici, et la copie sur Google Drive reste disponible
          pour tes autres appareils.
        </p>
      </Sheet>
    </section>
  );
}
