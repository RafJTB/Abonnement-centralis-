import { annualCents, monthlyCents } from '../../domain/costs';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import { periodLabel, periodSuffix, type Category, type Subscription } from '../../domain/model';
import { nextChargeDate } from '../../domain/recurrence';
import { Avatar } from '../../ui/Avatar';
import { Icon, type IconName } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { inDays, longDate } from '../format';
import { isTrial } from './listLogic';

interface Props {
  sub: Subscription | undefined;
  category: Category | undefined;
  today: ISODate;
  onClose: () => void;
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onDelete: () => void;
}

function Fact({ icon, label, children }: { icon: IconName; label: string; children: React.ReactNode }) {
  return (
    <div className="fact">
      <Icon name={icon} size={18} className="fact-icon" />
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function SubscriptionDetail({ sub, category, today, onClose, onEdit, onPause, onResume, onCancel, onDelete }: Props) {
  const next = sub ? nextChargeDate(sub, today) : undefined;
  return (
    <Sheet open={!!sub} onClose={onClose} title={sub?.name ?? 'Abonnement'} hideTitle>
      {sub && (
        <div className="detail">
          <div className="detail-head">
            <Avatar name={sub.name} color={category?.color ?? '#64748b'} size={56} />
            <div>
              <div className="detail-name">{sub.name}</div>
              <div className="detail-price num">
                {formatEuros(sub.priceCents)}
                <small>{periodSuffix(sub.period)}</small>
              </div>
            </div>
          </div>

          {sub.status !== 'active' && (
            <p className="notice">
              <Icon name={sub.status === 'paused' ? 'pause' : 'ban'} size={17} />
              {sub.status === 'paused'
                ? `En pause depuis le ${longDate(sub.pausedAt ?? today)}. Il n’est plus compté.`
                : `Résilié le ${longDate(sub.cancelledAt ?? today)}. Il n’est plus compté.`}
            </p>
          )}

          <dl className="facts glass">
            {sub.status === 'active' && (
              <Fact icon="cal" label="Prochain prélèvement">
                {next ? (
                  <>
                    {longDate(next)} <span className="muted">· {inDays(next, today)}</span>
                  </>
                ) : (
                  '—'
                )}
              </Fact>
            )}
            {isTrial(sub, today) && sub.trialEndDate && (
              <Fact icon="gift" label="Fin de l’essai">
                {longDate(sub.trialEndDate)} <span className="muted">· {inDays(sub.trialEndDate, today)}</span>
              </Fact>
            )}
            <Fact icon="repeat" label="Périodicité">
              {periodLabel(sub.period)}
            </Fact>
            <Fact icon="trend" label="Coût lissé">
              <span className="num">
                {formatEuros(monthlyCents(sub.priceCents, sub.period))}/mois · {formatEuros(annualCents(sub.priceCents, sub.period))}/an
              </span>
            </Fact>
            <Fact icon="tag" label="Catégorie">
              {category?.name ?? 'Sans catégorie'}
            </Fact>
            {sub.paymentLabel && (
              <Fact icon="card" label="Paiement">
                {sub.paymentLabel}
              </Fact>
            )}
            {sub.note && (
              <Fact icon="note" label="Note">
                <span className="pre">{sub.note}</span>
              </Fact>
            )}
          </dl>

          {sub.cancelUrl && (
            <a className="btn glass block" href={sub.cancelUrl} target="_blank" rel="noopener noreferrer">
              <Icon name="link" size={18} /> Ouvrir la page de résiliation
            </a>
          )}

          <div className="detail-actions">
            <button type="button" className="action" onClick={onEdit}>
              <Icon name="edit" size={20} /> Modifier
            </button>
            {sub.status === 'active' ? (
              <button type="button" className="action" onClick={onPause}>
                <Icon name="pause" size={20} /> Mettre en pause
              </button>
            ) : (
              <button type="button" className="action" onClick={onResume}>
                <Icon name="play" size={20} /> Réactiver
              </button>
            )}
            {sub.status !== 'cancelled' && (
              <button type="button" className="action" onClick={onCancel}>
                <Icon name="ban" size={20} /> Marquer résilié
              </button>
            )}
            <button type="button" className="action danger" onClick={onDelete}>
              <Icon name="trash" size={20} /> Supprimer
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
