import type { CSSProperties } from 'react';
import { computeAlerts } from '../../domain/alerts';
import { monthCharges, recurringTotals, upcomingCharges } from '../../domain/costs';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import type { Settings } from '../../db/db';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon, type IconName } from '../../ui/Icon';
import { CategoryDonut } from './CategoryDonut';
import { greeting, monthName, plural, relativeDay, shortDate, whenPhrase } from '../format';

interface Props {
  subs: Subscription[];
  categories: Category[];
  settings: Settings;
  today: ISODate;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onSeeAgenda: () => void;
  onLoadSample: () => void;
  onOpenAlerts: () => void;
  onPickCategory: (id: string) => void;
}

function Tile({ icon, from, to, value, label, children }: {
  icon: IconName; from: string; to: string; value: string; label: string; children?: React.ReactNode;
}) {
  return (
    <div className="tile glass" style={{ '--c': from } as CSSProperties}>
      <span className="sq" style={{ background: `linear-gradient(145deg, ${from}, ${to})` }}>
        <Icon name={icon} size={19} />
      </span>
      <div className="tile-value num">{value}</div>
      <div className="tile-label">{label}</div>
      {children}
    </div>
  );
}

export function Dashboard({ subs, categories, settings, today, onAdd, onOpen, onSeeAgenda, onLoadSample, onOpenAlerts, onPickCategory }: Props) {
  const totals = recurringTotals(subs, today);
  const month = monthCharges(subs, today);
  const upcoming = upcomingCharges(subs, today, 30);
  const upcomingTotal = upcoming.reduce((a, c) => a + c.amountCents, 0);
  const alerts = computeAlerts(subs, today, settings.alerts);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const catColor = new Map(categories.map((c) => [c.id, c.color]));

  const subtitle =
    totals.activeCount === 0
      ? 'Aucun abonnement actif'
      : `${plural(totals.activeCount, 'abonnement actif', 'abonnements actifs')}${alerts.length ? ` · ${plural(alerts.length, 'alerte', 'alertes')}` : ''}`;

  if (subs.length === 0) {
    return (
      <div className="view">
        <header className="page-head">
          <div>
            <h1 className="page-title">{greeting()}</h1>
            <p className="page-sub">Tous tes abonnements, au même endroit.</p>
          </div>
        </header>
        <EmptyState
          title="Ajoute ton premier abonnement"
          text="Netflix, forfait mobile, salle de sport… En quelques secondes, tu sauras ce que tu paies vraiment chaque mois."
        >
          <button type="button" className="btn primary" onClick={onAdd}>
            <Icon name="plus" size={18} stroke={2.4} /> Ajouter un abonnement
          </button>
          <button type="button" className="btn ghost" onClick={onLoadSample}>
            Explorer avec des exemples
          </button>
        </EmptyState>
      </div>
    );
  }

  const paidShare = month.totalCents ? (month.paidCents / month.totalCents) * 100 : 0;
  const firstAlert = alerts[0];

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <h1 className="page-title">{greeting()}</h1>
          <p className="page-sub">{subtitle}</p>
        </div>
        <button
          type="button"
          className={`icon-btn glass ${alerts.length ? 'has-alert' : ''}`}
          onClick={onOpenAlerts}
          aria-label={alerts.length ? `Alertes : ${alerts.length}` : 'Alertes'}
        >
          <Icon name="bell" size={21} />
        </button>
      </header>

      <section className="hero glass" aria-label="Coût de tes abonnements">
        <div className="hero-k">Coût mensuel lissé</div>
        <div className="hero-big num">
          {formatEuros(totals.monthlyCents)}
          <small>/mois</small>
        </div>
        <div className="chips">
          <span className="chip">
            Par an <b className="num">{formatEuros(totals.annualCents)}</b>
          </span>
          {totals.trialMonthlyCents > 0 && (
            <span className="chip">
              dont essai <b className="num">{formatEuros(totals.trialMonthlyCents)}</b>
            </span>
          )}
        </div>
      </section>

      <div className="tiles">
        <Tile icon="wallet" from="#60a5fa" to="#2563eb" value={formatEuros(month.totalCents)} label={`Prélevé en ${monthName(today)}`}>
          <div
            className="bar"
            role="img"
            aria-label={`${formatEuros(month.paidCents)} déjà prélevés, ${formatEuros(month.upcomingCents)} à venir`}
          >
            <i style={{ width: `${paidShare}%` }} />
          </div>
          <div className="tile-foot num">
            {month.upcomingCents > 0 ? `${formatEuros(month.upcomingCents)} encore à venir` : 'Tout est prélevé'}
          </div>
        </Tile>
        <Tile icon="clock" from="#34d399" to="#059669" value={formatEuros(upcomingTotal)} label="Sur les 30 prochains jours">
          <div className="tile-foot spaced">{plural(upcoming.length, 'prélèvement', 'prélèvements')}</div>
        </Tile>
      </div>

      {firstAlert && (
        <button type="button" className="alert glass" onClick={() => (alerts.length > 1 ? onOpenAlerts() : onOpen(firstAlert.subscriptionId))}>
          <span className="sq" style={{ background: 'linear-gradient(145deg, #fbbf24, #d97706)' }}>
            <Icon name={firstAlert.kind === 'trial-end' ? 'gift' : 'repeat'} size={19} />
          </span>
          <span className="alert-text">
            <span className="alert-title">
              {firstAlert.kind === 'trial-end'
                ? `L’essai ${firstAlert.name} se termine ${whenPhrase(firstAlert.date, today)}`
                : `${firstAlert.name} se renouvelle ${whenPhrase(firstAlert.date, today)}`}
            </span>
            <span className="alert-sub num">
              {formatEuros(firstAlert.amountCents)} seront prélevés le {shortDate(firstAlert.date)}
              {alerts.length > 1 ? ` · +${alerts.length - 1} autre${alerts.length > 2 ? 's' : ''}` : ''}
            </span>
          </span>
          <Icon name="chev" size={18} className="alert-chev" />
        </button>
      )}

      <section aria-labelledby="up-title">
        <div className="sec-head">
          <h2 id="up-title">Prochains prélèvements</h2>
          {upcoming.length > 0 && (
            <button type="button" className="link" onClick={onSeeAgenda}>
              Tout voir
            </button>
          )}
        </div>
        {upcoming.length === 0 ? (
          <p className="glass muted-card">Rien de prévu dans les 30 prochains jours.</p>
        ) : (
          <ul className="rows glass">
            {upcoming.slice(0, 5).map((c) => {
              const s = byId.get(c.subscriptionId)!;
              const tags = [];
              if (s.trialEndDate === c.date) tags.push('Fin d’essai');
              return (
                <li key={`${c.subscriptionId}-${c.date}`}>
                  <button type="button" className="row" onClick={() => onOpen(s.id)}>
                    <Avatar name={s.name} color={catColor.get(s.categoryId) ?? '#64748b'} size={38} />
                    <span className="row-main">
                      <span className="row-name">{s.name}</span>
                      <span className="row-meta">
                        {relativeDay(c.date, today)}
                        {tags.length ? ` · ${tags.join(' · ')}` : ''}
                      </span>
                    </span>
                    <span className="row-price num">{formatEuros(c.amountCents)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <CategoryDonut subs={subs} categories={categories} onPick={onPickCategory} />
    </div>
  );
}
