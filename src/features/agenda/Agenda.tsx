import { upcomingCharges } from '../../domain/costs';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { relativeDay } from '../format';

interface Props {
  subs: Subscription[];
  categories: Category[];
  today: ISODate;
  onOpen: (id: string) => void;
}

/** Prélèvements des 60 prochains jours, groupés par jour. (Le calendrier mensuel arrive au lot 3.) */
export function Agenda({ subs, categories, today, onOpen }: Props) {
  const charges = upcomingCharges(subs, today, 60);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const colors = new Map(categories.map((c) => [c.id, c.color]));
  const days = new Map<string, typeof charges>();
  for (const c of charges) days.set(c.date, [...(days.get(c.date) ?? []), c]);
  const total = charges.reduce((a, c) => a + c.amountCents, 0);

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <h1 className="page-title">Agenda</h1>
          <p className="page-sub num">
            {charges.length ? `${formatEuros(total)} sur les 60 prochains jours` : 'Les 60 prochains jours'}
          </p>
        </div>
      </header>
      {charges.length === 0 ? (
        <EmptyState title="Aucun prélèvement prévu" text="Les prochains prélèvements de tes abonnements actifs s’afficheront ici." />
      ) : (
        [...days.entries()].map(([date, list]) => (
          <section key={date} className="day-group" aria-label={relativeDay(date, today)}>
            <div className="sec-head small">
              <h2>{relativeDay(date, today)}</h2>
              <span className="num muted">{formatEuros(list.reduce((a, c) => a + c.amountCents, 0))}</span>
            </div>
            <ul className="rows glass">
              {list.map((c) => {
                const s = byId.get(c.subscriptionId)!;
                return (
                  <li key={s.id}>
                    <button type="button" className="row" onClick={() => onOpen(s.id)}>
                      <Avatar name={s.name} color={colors.get(s.categoryId) ?? '#64748b'} size={38} />
                      <span className="row-main">
                        <span className="row-name">{s.name}</span>
                        {s.trialEndDate === c.date && <span className="row-meta">Fin de l’essai gratuit</span>}
                      </span>
                      <span className="row-price num">{formatEuros(c.amountCents)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
