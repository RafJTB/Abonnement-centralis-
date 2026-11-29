import { useMemo, useState } from 'react';
import { chargesBetween, type Charge } from '../../domain/costs';
import { addMonthsClamped, daysInMonth, endOfMonth, parseISODate, startOfMonth, toISODate, type ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import { markColor } from '../../domain/palette';
import { useResolvedTheme } from '../../hooks/useTheme';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { longDate, monthName, relativeDay } from '../format';

interface Props {
  subs: Subscription[];
  categories: Category[];
  today: ISODate;
  onOpen: (id: string) => void;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WEEKDAYS_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MAX_MONTHS = 12;

/** Index du jour de la semaine, lundi = 0. */
function mondayIndex(date: ISODate): number {
  const { y, m, d } = parseISODate(date);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function Agenda({ subs, categories, today, onOpen }: Props) {
  const theme = useResolvedTheme();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ISODate | null>(null);

  const month = addMonthsClamped(startOfMonth(today), offset);
  const { y, m } = parseISODate(month);
  const end = endOfMonth(month);
  const charges = useMemo(() => chargesBetween(subs, month, end), [subs, month, end]);
  const byId = useMemo(() => new Map(subs.map((s) => [s.id, s])), [subs]);
  const colors = useMemo(() => new Map(categories.map((c) => [c.id, c.color])), [categories]);

  const byDay = new Map<ISODate, Charge[]>();
  for (const c of charges) byDay.set(c.date, [...(byDay.get(c.date) ?? []), c]);
  const total = charges.reduce((a, c) => a + c.amountCents, 0);
  const paid = charges.filter((c) => c.date < today).reduce((a, c) => a + c.amountCents, 0);
  const isCurrent = offset === 0;

  const go = (delta: number) => {
    setOffset((o) => Math.max(-MAX_MONTHS, Math.min(MAX_MONTHS, o + delta)));
    setSelected(null);
  };

  const cells: (ISODate | null)[] = Array.from({ length: mondayIndex(month) }, () => null);
  for (let d = 1; d <= daysInMonth(y, m); d++) cells.push(toISODate({ y, m, d }));

  const visible = selected ? [[selected, byDay.get(selected) ?? []] as const] : [...byDay.entries()];
  const monthLabel = `${monthName(month)} ${y}`;

  if (subs.length === 0) {
    return (
      <div className="view">
        <header className="page-head">
          <h1 className="page-title">Agenda</h1>
        </header>
        <EmptyState title="Aucun prélèvement prévu" text="Les prélèvements de tes abonnements actifs s’afficheront ici, jour par jour." />
      </div>
    );
  }

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <h1 className="page-title">Agenda</h1>
          <p className="page-sub num">
            {formatEuros(total)} en {monthName(month)}
            {isCurrent && total > 0 ? ` · ${formatEuros(paid)} déjà prélevés` : ''}
          </p>
        </div>
      </header>

      <section className="cal glass" aria-label={`Calendrier de ${monthLabel}`}>
        <div className="cal-head">
          <button type="button" className="icon-btn ghost" onClick={() => go(-1)} disabled={offset <= -MAX_MONTHS} aria-label="Mois précédent">
            <Icon name="chev" size={20} className="flip" />
          </button>
          <button type="button" className="cal-title" onClick={() => { setOffset(0); setSelected(null); }} aria-label={`${monthLabel}, revenir au mois en cours`}>
            {monthLabel}
          </button>
          <button type="button" className="icon-btn ghost" onClick={() => go(1)} disabled={offset >= MAX_MONTHS} aria-label="Mois suivant">
            <Icon name="chev" size={20} />
          </button>
        </div>
        <div className="cal-grid" role="grid" aria-readonly="true">
          <div className="cal-row" role="row">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="cal-wd" role="columnheader" aria-label={WEEKDAYS_LONG[i]}>
                {w}
              </span>
            ))}
          </div>
          {Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) => (
            <div className="cal-row" role="row" key={row}>
              {Array.from({ length: 7 }, (_, col) => {
                const date = cells[row * 7 + col];
                if (!date) return <span key={col} className="cal-day empty" role="gridcell" />;
                const list = byDay.get(date) ?? [];
                const sum = list.reduce((a, c) => a + c.amountCents, 0);
                const d = parseISODate(date).d;
                return (
                  <span key={col} role="gridcell">
                    <button
                      type="button"
                      className={`cal-day ${date < today ? 'past' : ''} ${date === today ? 'today' : ''} ${list.length ? 'has' : ''}`}
                      aria-pressed={selected === date}
                      aria-label={`${longDate(date)}${list.length ? `, ${list.length} prélèvement${list.length > 1 ? 's' : ''}, ${formatEuros(sum)}` : ', aucun prélèvement'}`}
                      onClick={() => setSelected(selected === date ? null : date)}
                    >
                      <span className="cal-num">{d}</span>
                      {list.length > 0 && (
                        <span className="cal-dots" aria-hidden="true">
                          {list.slice(0, 3).map((c) => (
                            <i key={c.subscriptionId} style={{ background: markColor(colors.get(byId.get(c.subscriptionId)?.categoryId ?? '') ?? '#8a8fa3', theme) }} />
                          ))}
                          {list.length > 3 && <em>+</em>}
                        </span>
                      )}
                    </button>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {selected && (
        <div className="sortline">
          <span>{longDate(selected)}</span>
          <button type="button" className="sort-btn" onClick={() => setSelected(null)}>
            Tout le mois
          </button>
        </div>
      )}

      {visible.length === 0 || (selected && visible[0]![1].length === 0) ? (
        <p className="glass muted-card">{selected ? 'Aucun prélèvement ce jour-là.' : `Aucun prélèvement en ${monthName(month)}.`}</p>
      ) : (
        visible.map(([date, list]) => (
          <section key={date} className={`day-group ${date < today ? 'is-past' : ''}`} aria-label={longDate(date)}>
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
                      <Avatar name={s.name} color={colors.get(s.categoryId) ?? '#8a8fa3'} size={38} />
                      <span className="row-main">
                        <span className="row-name">{s.name}</span>
                        <span className="row-meta">
                          {s.trialEndDate === c.date ? 'Fin de l’essai gratuit' : date < today ? 'Prélevé' : 'À venir'}
                        </span>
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
