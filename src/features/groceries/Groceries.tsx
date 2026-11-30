import type { CSSProperties } from 'react';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import type { Receipt } from '../../receipts/model';
import { groceryStats } from '../../receipts/stats';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon, type IconName } from '../../ui/Icon';
import { monthName, plural, shortDate } from '../format';

interface Props {
  receipts: Receipt[];
  today: ISODate;
  onScan: () => void;
  onManual: () => void;
  onOpen: (r: Receipt) => void;
}

function Tile({ icon, from, to, value, label, badge }: { icon: IconName; from: string; to: string; value: string; label: string; badge?: React.ReactNode }) {
  return (
    <div className="kpi glass" style={{ '--c': from } as CSSProperties}>
      <span className="sq lg" style={{ background: `linear-gradient(140deg, ${from}, ${to})`, boxShadow: `0 10px 24px -12px ${to}` }}>
        <Icon name={icon} size={24} />
      </span>
      <div className="kpi-text">
        <b className="kpi-value num">{value}</b>
        <small className="kpi-foot">
          <span className="kpi-label">{label}</span>
          {badge}
        </small>
      </div>
    </div>
  );
}

const MONTH_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export function Groceries({ receipts, today, onScan, onManual, onOpen }: Props) {
  const head = (
    <header className="page-head">
      <div>
        <h1 className="page-title">Courses</h1>
        <p className="page-sub">Tes dépenses alimentaires, ticket par ticket.</p>
      </div>
      <div className="page-actions">
        <button type="button" className="btn ghost" onClick={onManual}>
          <Icon name="edit" size={17} /> <span className="hide-narrow">Saisir</span>
          <span className="sr-only"> un ticket à la main</span>
        </button>
        {/* Sur téléphone, le bouton central de la barre du bas scanne déjà */}
        <button type="button" className="btn primary scan-head-btn" onClick={onScan}>
          <Icon name="camera" size={18} /> Scanner un ticket
        </button>
      </div>
    </header>
  );

  if (!receipts.length) {
    return (
      <div className="view groceries">
        {head}
        <EmptyState
          title="Scanne ton premier ticket"
          text="Prends en photo un ticket de caisse : les articles, le total et le magasin sont lus sur ton appareil, puis classés par rayon. Tu vérifies avant d’enregistrer."
        >
          <button type="button" className="btn primary" onClick={onScan}>
            <Icon name="camera" size={18} /> Scanner un ticket
          </button>
          <button type="button" className="btn ghost" onClick={onManual}>
            Saisir à la main
          </button>
        </EmptyState>
      </div>
    );
  }

  const s = groceryStats(receipts, today);
  const max = Math.max(...s.months.map((m) => m.food), 1);
  const catTotal = s.byCategory.reduce((a, c) => a + c.cents, 0);

  // Tickets groupés par mois, du plus récent au plus ancien
  const groups = new Map<string, Receipt[]>();
  for (const r of [...receipts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))) {
    const k = r.date.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }

  return (
    <div className="view groceries">
      {head}

      <div className="kpis">
        <Tile
          icon="cart"
          from="#34d399"
          to="#059669"
          value={formatEuros(s.foodThisMonth)}
          label={`Alimentaire en ${monthName(today)}`}
          badge={
            s.deltaPct !== null && s.deltaPct !== 0 ? (
              <span className={`trend ${s.deltaPct > 0 ? 'up' : 'down'} num`}>
                {s.deltaPct > 0 ? '↑' : '↓'} {Math.abs(s.deltaPct)} %<span className="sr-only"> par rapport au mois dernier</span>
              </span>
            ) : undefined
          }
        />
        <Tile icon="receipt" from="#60a5fa" to="#2563eb" value={s.averageBasket !== null ? formatEuros(s.averageBasket) : '—'} label="Panier moyen" badge={<span className="trend num">3 mois</span>} />
        <Tile icon="list" from="#a78bfa" to="#7c3aed" value={String(s.receiptsThisMonth)} label={s.receiptsThisMonth > 1 ? 'Tickets ce mois-ci' : 'Ticket ce mois-ci'} />
        <Tile icon="tag" from="#f472b6" to="#db2777" value={formatEuros(s.nonFoodThisMonth)} label="Hygiène & maison" />
      </div>

      <div className="groceries-grid">
        <section className="panel glass" aria-labelledby="g-months">
          <div className="panel-head">
            <Icon name="chart" size={18} className="panel-icon" />
            <h2 id="g-months">Alimentaire sur 6 mois</h2>
          </div>
          <ul className="g-bars" aria-label="Dépenses alimentaires par mois">
            {s.months.map((m) => {
              const mi = Number(m.month.slice(5, 7)) - 1;
              return (
                <li key={m.month} aria-label={`${monthName(m.month)} : ${formatEuros(m.food)}`}>
                  <span className="g-bar-value num" aria-hidden="true">{m.food ? formatEuros(m.food, { compact: true }) : ''}</span>
                  <span className="g-bar" style={{ height: `${Math.max(3, (m.food / max) * 100)}%` }} aria-hidden="true" data-current={m.month === s.months[5]!.month || undefined} />
                  <span className="g-bar-label" aria-hidden="true">{MONTH_SHORT[mi]}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="panel glass" aria-labelledby="g-cats">
          <div className="panel-head">
            <Icon name="tag" size={18} className="panel-icon" />
            <h2 id="g-cats">Rayons en {monthName(today)}</h2>
          </div>
          {catTotal === 0 ? (
            <p className="muted-card">Aucun ticket ce mois-ci.</p>
          ) : (
            <>
              <div className="g-stack" role="img" aria-label="Répartition par rayon, détail ci-dessous">
                {s.byCategory.map((c) => (
                  <i key={c.id} style={{ width: `${(c.cents / catTotal) * 100}%`, background: c.color }} />
                ))}
              </div>
              <ul className="g-legend">
                {s.byCategory.map((c) => (
                  <li key={c.id}>
                    <i className="swatch" style={{ background: c.color }} />
                    <span>{c.name}</span>
                    <span className="num">{formatEuros(c.cents)}</span>
                    <span className="num g-pct">{Math.round((c.cents / catTotal) * 100)} %</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {s.byStore.length > 0 && (
            <>
              <h3 className="g-sub">Magasins</h3>
              <ul className="g-legend">
                {s.byStore.slice(0, 4).map((st) => (
                  <li key={st.store}>
                    <Icon name="cart" size={15} className="g-store-icon" />
                    <span>{st.store}</span>
                    <span className="num">{formatEuros(st.cents)}</span>
                    <span className="num g-pct">{plural(st.count, 'ticket', 'tickets')}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="panel glass" aria-labelledby="g-list">
        <div className="panel-head">
          <Icon name="receipt" size={18} className="panel-icon" />
          <h2 id="g-list">Tickets</h2>
        </div>
        {[...groups.entries()].map(([month, rs]) => (
          <div key={month} className="g-month">
            <h3 className="g-sub">
              {monthName(`${month}-01`)} {month.slice(0, 4)}
              <span className="num"> · {formatEuros(rs.reduce((a, r) => a + r.totalCents, 0))}</span>
            </h3>
            <ul className="rows" aria-label={`Tickets de ${monthName(`${month}-01`)}`}>
              {rs.map((r) => (
                <li key={r.id}>
                  <button type="button" className="row" onClick={() => onOpen(r)}>
                    <Avatar name={r.store || '?'} color="#34c690" size={44} />
                    <span className="row-main">
                      <span className="row-name">{r.store || 'Magasin inconnu'}</span>
                      <span className="row-meta">
                        {shortDate(r.date)} · {r.items.length ? plural(r.items.length, 'article', 'articles') : 'sans détail'}
                        {r.source === 'ai' ? ' · lu par IA' : r.source === 'scan' ? ' · scanné' : ''}
                      </span>
                    </span>
                    <span className="row-price num">{formatEuros(r.totalCents)}</span>
                    <span className="row-go" aria-hidden="true">
                      <Icon name="chev" size={16} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
