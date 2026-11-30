import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { startHeroComet } from './heroComet';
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
  /** Accueil calé sur la hauteur de l'écran (grand écran) : la liste défile seule. */
  fit: boolean;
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

/** Petit badge de tendance sous un chiffre. */
function Trend({ tone = 'neutral', children }: { tone?: 'up' | 'down' | 'neutral'; children: ReactNode }) {
  return <span className={`trend ${tone} num`}>{children}</span>;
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
  const S = 86;
  const R = 36;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} aria-hidden="true" className="mini-ring">
      <circle cx={S / 2} cy={S / 2} r={R} fill="none" stroke="rgb(var(--ov) / 0.08)" strokeWidth="12" />
      {parts.map((p, i) => {
        const len = Math.max(p.share * C - 2, 0.5);
        const el = (
          <circle key={i} cx={S / 2} cy={S / 2} r={R} fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform={`rotate(-90 ${S / 2} ${S / 2})`} />
        );
        off += p.share * C;
        return el;
      })}
    </svg>
  );
}

/* Décor de l'en-tête : courbe lumineuse à points, barres en fond, tuile « € » en orbite.
   Coordonnées en % de la carte (x, y), relevées sur la maquette. */
const CURVE: [number, number][] = [
  [0, 92], [13, 72], [25, 88], [34, 78], [40, 81], [55, 41], [62, 49], [73, 21], [80, 30], [88, 16], [100, 8],
];
const NODES = [1, 2, 3, 4, 5, 6, 7, 8];
const BARS = Array.from({ length: 18 }, (_, i) => {
  const t = i / 17;
  const wobble = [0.55, 0.8, 0.62, 1, 0.7, 0.9, 0.58, 0.95][i % 8]!;
  return { x: 46 + t * 29, h: 12 + (18 + t * 34) * wobble };
});

/** Courbe lisse (Catmull-Rom → Bézier) passant par les points. */
function smoothPath(raw: [number, number][], w = 100, h = 100): string {
  const pts = raw.map(([x, y]) => [(x / 100) * w, (y / 100) * h] as [number, number]);
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function HeroArt() {
  // La courbe est tracée à la taille réelle de la zone : traits nets et lumière animée le long du tracé
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 190 });
  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      if (r.width && r.height) setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const d = smoothPath(CURVE, size.w, size.h);
  // Une seule lumière pour tous les traits (courbe → anneau → courbe), recalculée si la taille change
  const artRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = artRef.current;
    if (!el) return;
    let stop = () => {};
    const raf = requestAnimationFrame(() => (stop = startHeroComet(el)));
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, [d]);
  return (
    <div className="hero-art" aria-hidden="true" ref={artRef}>
      <span className="hero-glow" />
      <div className="hero-plot" ref={plotRef}>
      <div className="hero-bars">
        {BARS.map((b, i) => (
          <i key={i} style={{ left: `${b.x}%`, height: `${b.h}%`, '--d': `${1.6 + ((i * 7) % 9) / 6}s`, '--dl': `${-((i * 5) % 11) / 4}s` } as CSSProperties} />
        ))}
      </div>
      <svg className="hero-curve" viewBox={`0 0 ${size.w} ${size.h}`}>
        <defs>
          <linearGradient id="hero-curve-g" x1="0" x2="1">
            <stop offset="0" stopColor="#6366f1" stopOpacity="0.5" />
            <stop offset="0.45" stopColor="#818cf8" />
            <stop offset="1" stopColor="#a5b4fc" />
          </linearGradient>
        </defs>
        <path className="hero-line" d={d} pathLength={100} fill="none" stroke="url(#hero-curve-g)" strokeWidth="2.5" strokeLinecap="round" />
        <path className="hero-comet" d={d} pathLength={100} fill="none" stroke="#e0e7ff" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      {NODES.map((n, i) => (
        <span key={n} className="hero-node" style={{ left: `${CURVE[n]![0]}%`, top: `${CURVE[n]![1]}%`, animationDelay: `${(i * 0.37).toFixed(2)}s` }} />
      ))}
      </div>
      <div className="hero-emblem">
        <span className="hero-orbit" />
        <OrbitComet className="back" />
        <span className="hero-tile">
          <span className="hero-tile-side" />
          <span className="hero-tile-face">
            <span className="hero-tile-shine" />
            <b>€</b>
          </span>
        </span>
        <span className="hero-orbit front" />
        <OrbitComet className="front" />
        <span className="hero-node o1" />
        <span className="hero-node o2" />
        <span className="hero-node o3" />
        <span className="hero-node o4" />
      </div>
    </div>
  );
}

/** Lumière qui parcourt l'anneau (ellipse 250 × 92 inclinée de −20°).
    Deux couches : derrière la tuile (moitié haute) et devant (moitié basse, découpée). */
function OrbitComet({ className }: { className: 'back' | 'front' }) {
  const clip = `orbit-clip-${className}`;
  return (
    <svg className={`hero-orbit-comet ${className}`} viewBox="0 0 260 150" aria-hidden="true">
      <g transform="rotate(-20 130 75)">
        {className === 'front' && (
          <clipPath id={clip}>
            <rect x="0" y="75" width="260" height="80" />
          </clipPath>
        )}
        <path
          d="M254 75 A124 45 0 1 1 6 75 A124 45 0 1 1 254 75"
          pathLength={100}
          fill="none"
          stroke="#eef2ff"
          strokeWidth="3"
          strokeLinecap="round"
          clipPath={className === 'front' ? `url(#${clip})` : undefined}
        />
      </g>
    </svg>
  );
}

/** Petite icône « courbe en hausse » à côté du titre. */
function TrendIcon() {
  return (
    <svg className="hero-title-icon" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="hero-icon-g" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#818cf8" />
          <stop offset="1" stopColor="#60a5fa" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#hero-icon-g)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 24 L11 15 L17 20 L28 8" />
        <path d="M21 8 H28 V15" />
        <path d="M4 29 H28" opacity="0.5" />
      </g>
    </svg>
  );
}

export function Dashboard(props: Props) {
  const { subs, categories, settings, today, firstName, sidePanel, fit, onAdd, onOpen, onSeeAgenda, onSeeList, onLoadSample, onOpenAlerts, onOpenAssistant, onPickCategory } = props;
  const totals = recurringTotals(subs, today);
  const month = monthCharges(subs, today);
  const upcoming = upcomingCharges(subs, today, 30);
  const upcomingTotal = upcoming.reduce((a, c) => a + c.amountCents, 0);
  const alerts = computeAlerts(subs, today, settings.alerts);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const cats = new Map(categories.map((c) => [c.id, c]));
  const hello = firstName ? `${greeting().replace(' !', '')} ${firstName} !` : greeting();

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
  const shown = fit ? upcoming : upcoming.slice(0, 6);

  return (
    <div className="view dashboard">
      <section className="hero-card glass" aria-label="Coût de tes abonnements">
        <div className="hero-content">
          <h1 className="page-title">
            {hello} <TrendIcon />
          </h1>
          <p className="hero-lead">
            Tes abonnements : <strong className="num">{formatEuros(totals.monthlyCents)} par mois</strong>, soit{' '}
            <span className="num">{formatEuros(totals.annualCents)}</span> par an.
          </p>
        </div>
        <HeroArt />
      </section>

      <div className="kpis">
        <Kpi icon="wallet" from="#f472b6" to="#db2777" value={formatEuros(totals.monthlyCents)} label="Par mois" badge={<Trend>{formatEuros(Math.round(totals.annualCents / 100) * 100, { compact: true })}/an</Trend>} />
        <Kpi
          icon="cal"
          from="#60a5fa"
          to="#2563eb"
          value={formatEuros(month.totalCents)}
          label={`En ${monthName(today)}`}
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
          label={totals.activeCount > 1 ? 'Actifs' : 'Actif'}
          badge={trials ? <Trend>{plural(trials, 'essai', 'essais')}</Trend> : paused ? <Trend>{paused} en pause</Trend> : undefined}
        />
      </div>

      {firstAlert && !fit && (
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
                    <Avatar name={s.name} color={cat?.color ?? '#64748b'} size={44} />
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
            <p className="insight-sub">{savingsMatch ? 'Essais et doublons' : 'Rien d’évident à couper'}</p>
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
