import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Route } from '../hooks/useRoute';
import { Icon, type IconName } from './Icon';

const TABS: { route: Route; label: string; icon: IconName }[] = [
  { route: 'accueil', label: 'Accueil', icon: 'home' },
  { route: 'abonnements', label: 'Abonnements', icon: 'list' },
  { route: 'agenda', label: 'Agenda', icon: 'cal' },
  { route: 'reglages', label: 'Réglages', icon: 'gear' },
];

interface Props {
  route: Route;
  onNavigate: (r: Route) => void;
  onAdd: () => void;
}

/**
 * Barre de navigation. Mobile : en bas, avec le bouton « + » au centre.
 * Grand écran : barre latérale. Une pastille de verre glisse vers l'onglet actif ;
 * on peut la faire glisser au doigt, elle s'aimante à l'onglet le plus proche.
 */
export function TabBar({ route, onNavigate, onAdd }: Props) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ startX: number; startY: number; base: DOMRect; moved: boolean } | null>(null);
  const [vertical, setVertical] = useState(false);

  const tabEls = () => [...(navRef.current?.querySelectorAll<HTMLElement>('[data-tab]') ?? [])];

  const placePill = useCallback((target?: HTMLElement | null, animate = true) => {
    const nav = navRef.current;
    const pill = pillRef.current;
    const el = target ?? nav?.querySelector<HTMLElement>('[data-tab][aria-current="page"]');
    if (!nav || !pill || !el) return;
    const n = nav.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    pill.style.transition = animate ? '' : 'none';
    pill.style.transform = `translate(${r.left - n.left - nav.clientLeft}px, ${r.top - n.top - nav.clientTop}px)`;
    pill.style.width = `${r.width}px`;
    pill.style.height = `${r.height}px`;
    pill.style.opacity = '1';
  }, []);

  useLayoutEffect(() => {
    placePill(null, true);
  }, [route, placePill]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const ro = new ResizeObserver(() => {
      setVertical(getComputedStyle(nav).flexDirection === 'column');
      placePill(null, false);
    });
    ro.observe(nav);
    return () => ro.disconnect();
  }, [placePill]);

  const onPointerDown = (e: RPointerEvent) => {
    const pill = pillRef.current;
    if (!pill || e.button !== 0) return;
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
    pill.style.transition = 'none';
    pill.style.transform = vertical
      ? `translate(${d.base.left - n.left - nav.clientLeft}px, ${d.base.top - n.top - nav.clientTop + dy}px)`
      : `translate(${d.base.left - n.left - nav.clientLeft + dx}px, ${d.base.top - n.top - nav.clientTop}px)`;
  };

  const onPointerUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    // Aimantation vers l'onglet le plus proche du doigt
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

  const tab = (t: (typeof TABS)[number]) => (
    <a
      key={t.route}
      href={`#/${t.route}`}
      data-tab={t.route}
      className="tab"
      aria-current={route === t.route ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault();
        onNavigate(t.route);
      }}
    >
      <Icon name={t.icon} size={22} />
      <span className="tab-label">{t.label}</span>
    </a>
  );

  return (
    <nav
      ref={navRef}
      className="tabbar glass"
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
      <div className="brand" aria-hidden="true">
        <span className="brand-mark">
          <Icon name="repeat" size={18} stroke={2.2} />
        </span>
        Abonnements
      </div>
      {tab(TABS[0]!)}
      {tab(TABS[1]!)}
      <button type="button" className="fab" onClick={onAdd} aria-label="Ajouter un abonnement">
        <Icon name="plus" size={26} stroke={2.4} />
        <span className="fab-label">Ajouter</span>
      </button>
      {tab(TABS[2]!)}
      {tab(TABS[3]!)}
    </nav>
  );
}
