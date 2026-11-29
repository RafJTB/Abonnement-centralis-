import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import { periodSuffix } from '../../domain/model';
import { Avatar } from '../../ui/Avatar';
import { relativeDay } from '../format';
import { isTrial, type ListItem } from './listLogic';

export function StatusPill({ item, today }: { item: ListItem; today: ISODate }) {
  const { sub } = item;
  if (sub.status === 'paused') return <span className="pill neutral">En pause</span>;
  if (sub.status === 'cancelled') return <span className="pill neutral">Résilié</span>;
  if (isTrial(sub, today)) return <span className="pill ok">Essai</span>;
  if (sub.period.unit === 'year' || (sub.period.unit === 'month' && sub.period.every >= 12))
    return <span className="pill warn">Annuel</span>;
  return null;
}

export function SubscriptionRow({ item, today, onOpen }: { item: ListItem; today: ISODate; onOpen: (id: string) => void }) {
  const { sub, next, category } = item;
  const stopped = sub.status !== 'active';
  const when = sub.status === 'paused' ? 'En pause' : sub.status === 'cancelled' ? 'Résilié' : next ? relativeDay(next, today) : '—';
  return (
    <li>
      <button type="button" className={`row ${stopped ? 'is-stopped' : ''}`} onClick={() => onOpen(sub.id)}>
        <Avatar name={sub.name} color={category?.color ?? '#64748b'} size={40} />
        <span className="row-main">
          <span className="row-name">
            <span className="row-name-text">{sub.name}</span>
            <StatusPill item={item} today={today} />
          </span>
          <span className="row-meta">
            {category?.name ?? 'Sans catégorie'} · {when}
          </span>
        </span>
        <span className="row-price num">
          {formatEuros(sub.priceCents)}
          <small>{periodSuffix(sub.period)}</small>
        </span>
      </button>
    </li>
  );
}
