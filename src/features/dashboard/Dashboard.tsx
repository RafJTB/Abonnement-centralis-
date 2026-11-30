import type { CSSProperties, ReactNode } from 'react';
import { answer } from '../../assistant/localEngine';
import { computeAlerts } from '../../domain/alerts';
import { chargesBetween, monthCharges, monthlyCents, recurringTotals, upcomingCharges } from '../../domain/costs';
import { addMonthsClamped, endOfMonth, startOfMonth, type ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import { periodSuffix, type Category, type Subscription } from '../../domain/model';
import type { Settings } from '../../db/db';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon, type IconName } from '../../ui/Icon';
import { QuickAnalysis } from '../assistant/QuickAnalysis';
import { greeting, monthName, plural, relativeDay, shortDate, whenPhrase } from '../format';

interface Props {
  subs: Subscription[];
  categories: Category[];
  settings: Settings;
  today: ISODate;
  firstName: string;
  /** Le panneau de droite (analyse + assistant) est-il affiché ? Sinon, l'analyse rapide vient ici. */
  sidePanel: boolean;
  onAdd: () => void;
  onImport: () => void;
  onOpen: (id: string) => void;
  onSeeAgenda: () => void;
  onSeeList: () => void;
  onLoadSample: () => void;
  onOpenAlerts: () => void;
  onOpenAssistant: (question?: string) => void;
  onPickCategory: (id: string) => void;
}

function Kpi({ icon, from, to, value, label, children }: { icon: IconName; from: string; to: string; value: string; label: string; children?: ReactNode }) {
  return (
    <div className="kpi glass" style={{ '--c': from } as CSSProperties}>
      <span className="sq lg" style={{ background: `linear-gradient(145deg, ${from}, ${to})` }}>
        <Icon name={icon} size={22} />
      </span>
      <div className="kpi-text">
        <div className="kpi-value num">{value}</div>
        <div className="kpi-label">{label}</div>
        {children}
      </div>
    </div>
  );
}

/** Tuile 3D décorative (même dessin que l'icône de l'appli). */
function HeroMark() {
  return (
    <div className="hero-mark" aria-hidden="true">
      <div className="hero-mark-tile">
        <svg viewBox="-150 -150 300 300" width="64%" height="64%" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-110.9 -40.4 A118 118 0 0 1 87.7 -79" strokeWidth="30" />
          <path d="M110.9 40.4 A118 118 0 0 1 -87.7 79" strokeWidth="30" />
          <path d="M66 -103 L114 -76 L88 -30Z" fill="#fff" strokeWidth="10" />
          <path d="M-66 103 L-114 76 L-88 30Z" fill="#fff" strokeWidth="10" />
          <path d="M39 -37 A50 50 0 1 0 39 37" strokeWidth="22" />
          <path d="M-62 -13 H8 M-62 15 H2" strokeWidth="18" />
        </svg>
      </div>
    </div>
  );
}

export function Dashboard(props: Props) {
  const { subs, categories, settings, today, firstName, sidePanel, onAdd, onImport, onOpen, onSeeAgenda, onSeeList, onLoadSample, onOpenAlerts, onOpenAssistant, onPickCategory } = props;
  const totals = recurringTotals(subs, today);
  const month = monthCharges(subs, today);
  const upcoming = upcomingCharges(subs, today, 30);
  const upcomingTotal = upcoming.reduce((a, c) => a + c.amountCents, 0);
  const alerts = computeAlerts(subs, today, settings.alerts);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const cats = new Map(categories.map((c) => [c.id, c]));
  const hello = firstName ? `${greeting().replace(' !', '')} ${firstName} !` : greeting();

  const phoneHeader = (
    <div className="page-tools phone-only">
      <button type="button" className={`icon-btn glass ${alerts.length ? 'has-alert' : ''}`} onClick={onOpenAlerts} aria-label={alerts.length ? `Alertes : ${alerts.length}` : 'Alertes'}>
        <Icon name="bell" size={21} />
      </button>
      <button type="button" className="icon-btn glass" onClick={() => onOpenAssistant()} aria-label="Ouvrir l’assistant">
        <Icon name="sparkles" size={20} />
      </button>
    </div>
  );

  if (subs.length === 0) {
    return (
      <div className="view">
        <header className="page-head">
          <div>
            <h1 className="page-title">{hello}</h1>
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

  // Mois en cours comparé au mois précédent (calendrier réel des prélèvements)
  const prevMonth = addMonthsClamped(startOfMonth(today), -1);
  const prevTotal = chargesBetween(subs, prevMonth, endOfMonth(prevMonth)).reduce((a, c) => a + c.amountCents, 0);
  const delta = prevTotal ? Math.round(((month.totalCents - prevTotal) / prevTotal) * 100) : null;
  const top = subs
    .filter((s) => s.status === 'active')
    .map((s) => ({ s, m: monthlyCents(s.priceCents, s.period) }))
    .sort((a, b) => b.m - a.m)
    .slice(0, 3);
  const savings = answer('où économiser', { subs, categories, today });
  const savingsMatch = /jusqu’à \*\*([^*]+) par mois\*\*/.exec(savings.text);
  const paidShare = month.totalCents ? (month.paidCents / month.totalCents) * 100 : 0;
  const firstAlert = alerts[0];

  return (
    <div className="view dashboard">
      <section className="hero-card glass" aria-label="Coût de tes abonnements">
        <div className="hero-content">
          <div className="hero-top">
            <h1 className="page-title">{hello}</h1>
            {phoneHeader}
          </div>
          <p className="hero-lead">
            Tes abonnements te coûtent <strong className="num">{formatEuros(totals.monthlyCents)} par mois</strong>, soit{' '}
            <span className="num">{formatEuros(totals.annualCents)}</span> par an.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary" onClick={onAdd}>
              <Icon name="plus" size={18} stroke={2.4} /> Ajouter un abonnement <Icon name="chev" size={16} />
            </button>
            <button type="button" className="btn glass-btn" onClick={onImport}>
              <Icon name="upload" size={18} /> Importer un fichier
            </button>
          </div>
        </div>
        <HeroMark />
      </section>

      <div className="kpis">
        <Kpi icon="wallet" from="#f472b6" to="#db2777" value={formatEuros(totals.monthlyCents)} label="Par mois, lissé" />
        <Kpi icon="cal" from="#60a5fa" to="#2563eb" value={formatEuros(month.totalCents)} label={`Prélevé en ${monthName(today)}`}>
          <div className="bar" role="img" aria-label={`${formatEuros(month.paidCents)} déjà prélevés, ${formatEuros(month.upcomingCents)} à venir`}>
            <i style={{ width: `${paidShare}%` }} />
          </div>
        </Kpi>
        <Kpi icon="clock" from="#a78bfa" to="#7c3aed" value={formatEuros(upcomingTotal)} label="Sur 30 jours" />
        <Kpi icon="list" from="#fbbf24" to="#d97706" value={String(totals.activeCount)} label={plural(totals.activeCount, 'abonnement actif', 'abonnements actifs').replace(/^\d+ /, '')} />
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

      <section className="panel glass" aria-labelledby="up-title">
        <div className="panel-head">
          <Icon name="clock" size={18} className="panel-icon" />
          <h2 id="up-title">Prochains prélèvements</h2>
          <button type="button" className="link" onClick={onSeeAgenda}>
            Tout voir <Icon name="chev" size={14} />
          </button>
        </div>
        {upcoming.length === 0 ? (
          <p className="muted-card">Rien de prévu dans les 30 prochains jours.</p>
        ) : (
          <ul className="rows">
            {upcoming.slice(0, 6).map((c) => {
              const s = byId.get(c.subscriptionId)!;
              const cat = cats.get(s.categoryId);
              const trialEnd = s.trialEndDate === c.date;
              return (
                <li key={`${c.subscriptionId}-${c.date}`}>
                  <button type="button" className="row" onClick={() => onOpen(s.id)}>
                    <Avatar name={s.name} color={cat?.color ?? '#64748b'} size={38} />
                    <span className="row-main">
                      <span className="row-name">{s.name}</span>
                      <span className="row-meta">
                        {relativeDay(c.date, today)} · {cat?.name ?? 'Sans catégorie'}
                        {trialEnd ? ' · Fin d’essai' : ''}
                      </span>
                    </span>
                    <span className={`pill ${trialEnd ? 'warn' : 'ok'} hide-narrow`}>
                      {trialEnd ? 'Fin d’essai' : `${formatEuros(s.priceCents)}${periodSuffix(s.period)}`}
                    </span>
                    <span className="row-price num">{formatEuros(c.amountCents)}</span>
                    <span className="row-go" aria-hidden="true">
                      <Icon name="chev" size={16} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel glass" aria-labelledby="insights-title">
        <div className="panel-head">
          <Icon name="sparkles" size={18} className="panel-icon" />
          <h2 id="insights-title">Tes insights</h2>
          <button type="button" className="link" onClick={onSeeList}>
            Voir plus <Icon name="chev" size={14} />
          </button>
        </div>
        <div className="insights">
          <div className="insight">
            <h3>Ce mois-ci</h3>
            <div className="insight-big num">
              {formatEuros(month.totalCents)}
              {delta !== null && delta !== 0 && (
                <span className={`delta ${delta > 0 ? 'up' : 'down'}`}>
                  {delta > 0 ? '↑' : '↓'} {Math.abs(delta)} %
                </span>
              )}
            </div>
            <p className="insight-sub num">
              {prevTotal ? `vs ${formatEuros(prevTotal)} en ${monthName(prevMonth)}` : 'Premier mois suivi'}
            </p>
          </div>
          <div className="insight">
            <h3>Les plus chers</h3>
            <ul className="insight-list">
              {top.map(({ s, m }) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpen(s.id)}>
                    <i className="swatch" style={{ background: cats.get(s.categoryId)?.color ?? '#8a8fa3' }} />
                    <span>{s.name}</span>
                    <span className="num">{formatEuros(m)}/mois</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="insight">
            <h3>Économies possibles</h3>
            <div className="insight-big num">{savingsMatch ? savingsMatch[1] : '0 €'}</div>
            <p className="insight-sub">{savingsMatch ? 'par mois, selon tes essais et doublons' : 'Rien d’évident à couper'}</p>
            <button type="button" className="link small" onClick={() => onOpenAssistant('Où économiser ?')}>
              Demander à l’assistant <Icon name="chev" size={14} />
            </button>
          </div>
        </div>
      </section>

      {!sidePanel && <QuickAnalysis subs={subs} categories={categories} onPick={onPickCategory} />}
    </div>
  );
}
