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
  onOpen: (id: string) => void;
  onSeeAgenda: () => void;
  onSeeList: () => void;
  onLoadSample: () => void;
  onOpenAlerts: () => void;
  onOpenAssistant: (question?: string) => void;
  onPickCategory: (id: string) => void;
}

function Kpi({ icon, from, to, value, label, badge }: { icon: IconName; from: string; to: string; value: string; label: string; badge?: ReactNode }) {
  return (
    <div className="kpi glass" style={{ '--c': from } as CSSProperties}>
      <div className="kpi-in">
        <span className="sq lg" style={{ background: `linear-gradient(145deg, ${from}, ${to})` }}>
          <Icon name={icon} size={22} />
        </span>
        <div className="kpi-text">
          <div className="kpi-value num">{value}</div>
          <div className="kpi-foot">
            <span className="kpi-label">{label}</span>
            {badge}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Petit badge de tendance sous un chiffre. */
function Trend({ tone = 'neutral', children }: { tone?: 'up' | 'down' | 'neutral'; children: ReactNode }) {
  return <span className={`trend ${tone} num`}>{children}</span>;
}

/** Forme d'onde décorative de l'en-tête : 56 barres animées, puis une trace et un point lumineux. */
const WAVE = Array.from({ length: 56 }, (_, i) => {
  const env = Math.sin((i / 55) * Math.PI) * 0.75 + 0.25;
  const n = (Math.sin(i * 12.9898) * 43758.5453) % 1;
  return {
    h: Math.round(Math.max(8, Math.min(46, 46 * env * (0.55 + Math.abs(n) * 0.45)))),
    d: 0.7 + ((i * 37) % 10) / 10.9,
    o: -(((i * 53) % 17) / 10),
  };
});

function Waveform() {
  return (
    <div className="wave" aria-hidden="true">
      <div className="wave-bars">
        {WAVE.map((b, i) => (
          <i key={i} style={{ height: b.h, animationDuration: `${b.d.toFixed(2)}s`, animationDelay: `${b.o.toFixed(2)}s` }} />
        ))}
      </div>
      <span className="wave-trace" />
      <span className="wave-dot" />
    </div>
  );
}

/** Courbe des 6 derniers mois (prélèvements réels). */
function Sparkline({ values }: { values: number[] }) {
  const W = 200;
  const H = 46;
  const max = Math.max(...values, 1);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 10)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W} ${H} L0 ${H}Z`} fill="url(#spark-fill)" />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="var(--accent)" />
    </svg>
  );
}

/** Mini-anneau : part des 3 plus chers dans le total mensuel. */
function MiniRing({ parts }: { parts: { color: string; share: number }[] }) {
  const S = 76;
  const R = 30;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} aria-hidden="true" className="mini-ring">
      <circle cx={S / 2} cy={S / 2} r={R} fill="none" stroke="rgb(var(--ov) / 0.08)" strokeWidth="10" />
      {parts.map((p, i) => {
        const len = Math.max(p.share * C - 2, 0.5);
        const el = (
          <circle key={i} cx={S / 2} cy={S / 2} r={R} fill="none" stroke={p.color} strokeWidth="10" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform={`rotate(-90 ${S / 2} ${S / 2})`} />
        );
        off += p.share * C;
        return el;
      })}
    </svg>
  );
}

/** Tuile 3D décorative (même dessin que l'icône de l'appli). */
function HeroMark() {
  return (
    <div className="hero-mark" aria-hidden="true">
      <span className="hero-orbit" />
      <span className="hero-spark s1" />
      <span className="hero-spark s2" />
      <span className="hero-spark s3" />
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
  const { subs, categories, settings, today, firstName, sidePanel, onAdd, onOpen, onSeeAgenda, onSeeList, onLoadSample, onOpenAlerts, onOpenAssistant, onPickCategory } = props;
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
  const firstAlert = alerts[0];
  const history = [-5, -4, -3, -2, -1, 0].map((k) => {
    const m0 = addMonthsClamped(startOfMonth(today), k);
    return chargesBetween(subs, m0, endOfMonth(m0)).reduce((a, c) => a + c.amountCents, 0);
  });
  const sixMonths = history.reduce((a, b) => a + b, 0);
  const topShare = totals.monthlyCents ? top.reduce((a, t) => a + t.m, 0) / totals.monthlyCents : 0;
  const trials = subs.filter((x) => x.status === 'active' && !!x.trialEndDate && x.trialEndDate >= today).length;
  const paused = subs.filter((x) => x.status === 'paused').length;
  const shown = sidePanel ? upcoming : upcoming.slice(0, 6);

  return (
    <div className="view dashboard">
      <section className="hero-card glass" aria-label="Coût de tes abonnements">
        <div className="hero-content">
          <div className="hero-top">
            <h1 className="page-title">{hello}</h1>
            {phoneHeader}
          </div>
          <p className="hero-lead">
            Tes abonnements : <strong className="num">{formatEuros(totals.monthlyCents)} par mois</strong>, soit{' '}
            <span className="num">{formatEuros(totals.annualCents)}</span> par an.
          </p>
          <Waveform />
        </div>
        <HeroMark />
      </section>

      <div className="kpis">
        <Kpi icon="wallet" from="#f472b6" to="#db2777" value={formatEuros(totals.monthlyCents)} label="Par mois, lissé" badge={<Trend>{formatEuros(Math.round(totals.annualCents / 100) * 100, { compact: true })}/an</Trend>} />
        <Kpi
          icon="cal"
          from="#60a5fa"
          to="#2563eb"
          value={formatEuros(month.totalCents)}
          label={`Prélevé en ${monthName(today)}`}
          badge={
            delta !== null && delta !== 0 ? (
              <Trend tone={delta > 0 ? 'up' : 'down'}>
                {delta > 0 ? '↑' : '↓'} {Math.abs(delta)} %<span className="sr-only"> par rapport à {monthName(prevMonth)}</span>
              </Trend>
            ) : undefined
          }
        />
        <Kpi icon="clock" from="#a78bfa" to="#7c3aed" value={formatEuros(upcomingTotal)} label="Sur 30 jours" badge={<Trend>{upcoming.length} à venir</Trend>} />
        <Kpi
          icon="list"
          from="#fbbf24"
          to="#d97706"
          value={String(totals.activeCount)}
          label={plural(totals.activeCount, 'abonnement actif', 'abonnements actifs').replace(/^\d+ /, '')}
          badge={trials ? <Trend>{plural(trials, 'essai', 'essais')}</Trend> : paused ? <Trend>{paused} en pause</Trend> : undefined}
        />
      </div>

      {firstAlert && !sidePanel && (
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

      <section className="panel glass panel-up" aria-labelledby="up-title">
        <div className="panel-head">
          <Icon name="clock" size={18} className="panel-icon" />
          <h2 id="up-title">Prochains prélèvements</h2>
          <button type="button" className="link" onClick={onSeeAgenda}>
            Tout voir <Icon name="chev" size={14} />
          </button>
        </div>
        <div className="panel-scroll">
        {upcoming.length === 0 ? (
          <p className="muted-card">Rien de prévu dans les 30 prochains jours.</p>
        ) : (
          <ul className="rows">
            {shown.map((c) => {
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
        </div>
      </section>

      <section className="panel glass panel-insights" aria-labelledby="insights-title">
        <div className="panel-head">
          <Icon name="sparkles" size={18} className="panel-icon" />
          <h2 id="insights-title">Tes insights</h2>
          <button type="button" className="link" onClick={onSeeList}>
            Voir plus <Icon name="chev" size={14} />
          </button>
        </div>
        <div className="insights">
          <div className="insight">
            <h3>Sur 6 mois</h3>
            <div className="insight-row">
              <div>
                <div className="insight-big num">{formatEuros(sixMonths)}</div>
                <p className="insight-sub num">
                  {delta !== null && delta !== 0
                    ? `${delta > 0 ? '+' : '−'}${Math.abs(delta)} % ce mois-ci vs ${monthName(prevMonth)}`
                    : `${formatEuros(month.totalCents)} en ${monthName(today)}`}
                </p>
              </div>
            </div>
            <Sparkline values={history} />
          </div>
          <div className="insight">
            <h3>Les plus chers</h3>
            <div className="insight-row">
              <div className="mini-ring-wrap">
                <MiniRing parts={top.map(({ s: x, m }) => ({ color: cats.get(x.categoryId)?.color ?? '#8a8fa3', share: totals.monthlyCents ? m / totals.monthlyCents : 0 }))} />
                <span className="num">{Math.round(topShare * 100)} %</span>
              </div>
              <ul className="insight-list">
                {top.map(({ s: x, m }) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => onOpen(x.id)}>
                      <i className="swatch" style={{ background: cats.get(x.categoryId)?.color ?? '#8a8fa3' }} />
                      <span>{x.name}</span>
                      <span className="num">{formatEuros(m)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="insight">
            <h3>Économies possibles</h3>
            <div className="insight-big num">
              {savingsMatch ? savingsMatch[1] : '0 €'}
              <small> /mois</small>
            </div>
            <p className="insight-sub">{savingsMatch ? 'Essais, doublons et formules annuelles' : 'Rien d’évident à couper'}</p>
            <div className="insight-actions">
              <button type="button" className="chat-chip" onClick={() => onOpenAssistant('Où économiser ?')}>
                <Icon name="sparkles" size={14} /> Demander à l’assistant
              </button>
            </div>
          </div>
        </div>
      </section>

      {!sidePanel && <QuickAnalysis subs={subs} categories={categories} onPick={onPickCategory} />}
    </div>
  );
}
