import type { Alert } from '../../domain/alerts';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { inDays, longDate } from '../format';

interface Props {
  open: boolean;
  alerts: Alert[];
  today: ISODate;
  delays: { trialDays: number; renewalDays: number };
  onClose: () => void;
  onOpenSub: (id: string) => void;
  onExportCalendar: () => void;
  onSettings: () => void;
}

export function AlertsSheet({ open, alerts, today, delays, onClose, onOpenSub, onExportCalendar, onSettings }: Props) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Alertes"
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onSettings}>
            Réglages
          </button>
          <button type="button" className="btn primary" onClick={onExportCalendar}>
            <Icon name="cal" size={18} /> Ajouter au calendrier
          </button>
        </>
      }
    >
      <p className="sheet-text small-gap">
        Fins d’essai {delays.trialDays} jours avant, renouvellements annuels {delays.renewalDays} jours avant.
      </p>
      {alerts.length === 0 ? (
        <EmptyState title="Rien à signaler" text="Aucun essai ne se termine et aucun renouvellement annuel n’approche." />
      ) : (
        <ul className="alert-list">
          {alerts.map((a) => (
            <li key={`${a.kind}-${a.subscriptionId}`}>
              <button type="button" className="alert-item" onClick={() => onOpenSub(a.subscriptionId)}>
                <span
                  className="sq"
                  style={{ background: a.kind === 'trial-end' ? 'linear-gradient(145deg,#fbbf24,#d97706)' : 'linear-gradient(145deg,#818cf8,#6366f1)' }}
                >
                  <Icon name={a.kind === 'trial-end' ? 'gift' : 'repeat'} size={18} />
                </span>
                <span className="row-main">
                  <span className="row-name">{a.kind === 'trial-end' ? `Fin de l’essai ${a.name}` : `Renouvellement ${a.name}`}</span>
                  <span className="row-meta">
                    {longDate(a.date)} · {inDays(a.date, today)}
                  </span>
                </span>
                <span className="row-price num">{formatEuros(a.amountCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="field-hint center">
        Ici, les alertes s’affichent quand tu ouvres l’appli. Ajoute-les à ton calendrier pour recevoir de vrais rappels sur ton téléphone.
      </p>
    </Sheet>
  );
}
