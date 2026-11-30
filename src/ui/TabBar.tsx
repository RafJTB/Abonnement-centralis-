import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Route } from '../hooks/useRoute';
import { useSyncState } from '../sync/controller';
import { Icon, type IconName } from './Icon';

interface NavItem {
  route: Route;
  label: string;
  /** Libellé court pour la barre d'icônes et le menu réduit. */
  short: string;
  icon: IconName;
}

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Gestion',
    items: [
      { route: 'accueil', label: 'Accueil', short: 'Accueil', icon: 'home' },
      { route: 'abonnements', label: 'Abonnements', short: 'Abos', icon: 'list' },
      { route: 'agenda', label: 'Agenda', short: 'Agenda', icon: 'cal' },
      { route: 'courses', label: 'Courses', short: 'Courses', icon: 'cart' },
    ],
  },
  {
    title: 'Préférences',
    items: [{ route: 'reglages', label: 'Réglages', short: 'Réglages', icon: 'gear' }],
  },
];

export const NAV_STORAGE_KEY = 'abonnements.nav';

/** Le choix ouvert / réduit est appliqué avant l'affichage par theme-init.js (attribut data-nav). */
function readCollapsed(): boolean {
  return document.documentElement.dataset.nav === 'collapsed';
}

function writeCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.nav = 'collapsed';
  else delete document.documentElement.dataset.nav;
  try {
    localStorage.setItem(NAV_STORAGE_KEY, collapsed ? 'collapsed' : 'open');
  } catch {
    /* préférence non mémorisée */
  }
}

interface Props {
  route: Route;
  onNavigate: (r: Route) => void;
  onAdd: () => void;
}

/**
 * Navigation principale.
 * - Téléphone (≤ 760 px) : barre en bas, bouton « + » au centre.
 * - Tablette (761–1279 px) : barre d'icônes de 84 px au bord gauche.
 * - Ordinateur (≥ 1280 px) : menu flottant de 258 px, réductible à 84 px.
 * Une pastille de verre glisse vers le lien actif ; on peut la faire glisser au doigt
 * ou à la souris, elle s'aimante au lien le plus proche.
 */
export function TabBar({ route, onNavigate, onAdd }: Props) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ startX: number; startY: number; base: DOMRect; moved: boolean } | null>(null);
  const [vertical, setVertical] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const sync = useSyncState();

  const tabEls = () => [...(navRef.current?.querySelectorAll<HTMLElement>('[data-tab]') ?? [])];

  const placePill = useCallback((target?: HTMLElement | null, animate = true) => {
    const nav = navRef.current;
    const pill = pillRef.current;
    const el = target ?? nav?.querySelector<HTMLElement>('[data-tab][aria-current="page"]');
    if (!nav || !pill || !el) return;
    const n = nav.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    pill.style.transition = animate ? '' : 'none';
    pill.style.transform = `translate(${r.left - n.left - nav.clientLeft + nav.scrollLeft}px, ${r.top - n.top - nav.clientTop + nav.scrollTop}px)`;
    pill.style.width = `${r.width}px`;
    pill.style.height = `${r.height}px`;
    pill.style.opacity = '1';
  }, []);

  useLayoutEffect(() => {
    placePill(null, true);
  }, [route, placePill]);

  // Recalage à chaque changement de taille (dont l'animation ouvrir / réduire)
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      setVertical(getComputedStyle(nav).flexDirection === 'column');
      nav.dataset.fits = String(nav.scrollHeight <= nav.clientHeight + 1);
      placePill(null, false);
    };
    const ro = new ResizeObserver(update);
    ro.observe(nav);
    nav.querySelectorAll('[data-tab]').forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [placePill]);

  // Pendant l'animation de largeur, la pastille suit image par image
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let frame = 0;
    const follow = () => {
      placePill(null, false);
      frame = requestAnimationFrame(follow);
    };
    const start = (e: TransitionEvent) => e.target === nav && (cancelAnimationFrame(frame), (frame = requestAnimationFrame(follow)));
    const stop = (e: TransitionEvent) => e.target === nav && (cancelAnimationFrame(frame), placePill(null, false));
    nav.addEventListener('transitionrun', start);
    nav.addEventListener('transitionend', stop);
    nav.addEventListener('transitioncancel', stop);
    return () => {
      cancelAnimationFrame(frame);
      nav.removeEventListener('transitionrun', start);
      nav.removeEventListener('transitionend', stop);
      nav.removeEventListener('transitioncancel', stop);
    };
  }, [placePill]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    writeCollapsed(next);
  };

  const onPointerDown = (e: RPointerEvent) => {
    const pill = pillRef.current;
    if (!pill || e.button !== 0) return;
    // On ne saisit la pastille que depuis un lien (pas depuis le bouton +, l'en-tête ou le compte)
    if (!(e.target as Element).closest('[data-tab]')) return;
    drag.current = { startX: e.clientX, startY: e.clientY, base: pill.getBoundingClientRect(), moved: false };
  };

  const onPointerMove = (e: RPointerEvent) => {
    const d = drag.current;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!d || !nav || !pill) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    const n = nav.getBoundingClientRect();
    const x = d.base.left - n.left - nav.clientLeft + nav.scrollLeft;
    const y = d.base.top - n.top - nav.clientTop + nav.scrollTop;
    pill.style.transition = 'none';
    pill.style.transform = vertical ? `translate(${x}px, ${y + dy}px)` : `translate(${x + dx}px, ${y}px)`;
  };

  const onPointerUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const pos = vertical ? e.clientY : e.clientX;
    let best: HTMLElement | undefined;
    let bestDist = Infinity;
    for (const el of tabEls()) {
      const r = el.getBoundingClientRect();
      const c = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
      if (Math.abs(c - pos) < bestDist) {
        bestDist = Math.abs(c - pos);
        best = el;
      }
    }
    if (best) {
      placePill(best);
      const r = best.dataset.tab as Route;
      if (r !== route) onNavigate(r);
    }
    // Empêche le clic qui suit le glissement
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
  };

  const link = (t: NavItem) => (
    <a
      key={t.route}
      href={`#/${t.route}`}
      data-tab={t.route}
      className="tab"
      aria-label={t.label}
      aria-current={route === t.route ? 'page' : undefined}
      title={collapsed ? t.label : undefined}
      onClick={(e) => {
        e.preventDefault();
        onNavigate(t.route);
      }}
    >
      <Icon name={t.icon} size={22} />
      <span className="tab-label tab-label-long" aria-hidden="true">{t.label}</span>
      <span className="tab-label tab-label-short" aria-hidden="true">{t.short}</span>
    </a>
  );

  const synced = sync.phase !== 'off' && sync.phase !== 'unavailable';
  const accountName = synced ? sync.email ?? 'Compte Google' : 'Cet appareil';
  const accountStatus = !synced
    ? 'Données locales'
    : sync.phase === 'needs-auth'
      ? 'Reconnexion nécessaire'
      : sync.phase === 'error'
        ? 'Erreur de synchro'
        : 'Synchronisé';

  return (
    <nav
      ref={navRef}
      className="nav"
      aria-label="Navigation principale"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null;
        placePill();
      }}
    >
      <span ref={pillRef} className="tab-pill" aria-hidden="true" />

      <div className="nav-head">
        <span className="nav-logo" aria-hidden="true">
          <Icon name="repeat" size={19} stroke={2.2} />
        </span>
        <span className="nav-name">Abonnements</span>
        <button
          type="button"
          className="nav-toggle"
          onClick={toggle}
          aria-label={collapsed ? 'Ouvrir le menu' : 'Réduire le menu'}
          aria-expanded={!collapsed}
        >
          <Icon name="sidebar" size={19} />
        </button>
      </div>

      {/* Sur la page Courses, le bouton principal scanne un ticket */}
      <button
        type="button"
        className="fab"
        onClick={onAdd}
        aria-label={route === 'courses' ? 'Scanner un ticket' : 'Ajouter un abonnement'}
        title={collapsed ? (route === 'courses' ? 'Scanner' : 'Ajouter') : undefined}
      >
        <Icon name={route === 'courses' ? 'camera' : 'plus'} size={route === 'courses' ? 23 : 26} stroke={route === 'courses' ? 2.1 : 2.4} />
        <span className="fab-label" aria-hidden="true">{route === 'courses' ? 'Scanner' : 'Ajouter'}</span>
      </button>

      {SECTIONS.map((s) => (
        <div key={s.title} className="nav-section" role="group" aria-label={s.title}>
          <span className="nav-title" aria-hidden="true">{s.title}</span>
          {s.items.map(link)}
        </div>
      ))}

      <a
        className="nav-account"
        href="#/reglages"
        aria-label={`${accountName} : ${accountStatus}. Ouvrir les réglages`}
        onClick={(e) => {
          e.preventDefault();
          onNavigate('reglages');
        }}
      >
        <span className={`nav-avatar ${synced ? '' : 'local'}`} aria-hidden="true">
          {synced ? (accountName[0] ?? '?').toUpperCase() : <Icon name="monitor" size={18} />}
        </span>
        <span className="nav-account-text" aria-hidden="true">
          <span className="nav-account-name">{accountName}</span>
          <span className="nav-account-status">{accountStatus}</span>
        </span>
      </a>
    </nav>
  );
}
