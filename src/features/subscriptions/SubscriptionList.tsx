import { useEffect, useMemo, useRef, useState } from 'react';
import { recurringTotals } from '../../domain/costs';
import type { ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { plural } from '../format';
import {
  buildList,
  DEFAULT_LIST_OPTIONS,
  SORT_LABELS,
  statusCounts,
  type ListOptions,
  type SortKey,
  type StatusFilter,
} from './listLogic';
import { SubscriptionRow } from './SubscriptionRow';

const STORAGE_KEY = 'abonnements.list';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'active', label: 'Actifs' },
  { key: 'trial', label: 'Essais' },
  { key: 'paused', label: 'En pause' },
  { key: 'cancelled', label: 'Résiliés' },
];

/** Ouvre la liste filtrée sur une catégorie (utilisé depuis le graphique de l'accueil). */
export function presetListCategory(categoryId: string) {
  try {
    const cur = loadOptions();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cur, query: undefined, status: 'all', categoryId }));
  } catch {
    /* ignoré */
  }
}

function loadOptions(): ListOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_LIST_OPTIONS, ...JSON.parse(raw), query: '' };
  } catch {
    /* préférence perdue : on repart des valeurs par défaut */
  }
  return DEFAULT_LIST_OPTIONS;
}

interface Props {
  subs: Subscription[];
  categories: Category[];
  today: ISODate;
  onOpen: (id: string) => void;
  onAdd: () => void;
}

export function SubscriptionList({ subs, categories, today, onOpen, onAdd }: Props) {
  const [opts, setOpts] = useState<ListOptions>(loadOptions);
  const [sheet, setSheet] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const { query: _q, ...rest } = opts;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    } catch {
      /* ignoré */
    }
  }, [opts]);

  // Ctrl/⌘ K : focus sur la recherche
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const counts = useMemo(() => statusCounts(subs, today), [subs, today]);
  const items = useMemo(() => buildList(subs, categories, opts, today), [subs, categories, opts, today]);
  const totals = recurringTotals(subs, today);
  const set = (patch: Partial<ListOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const activeCat = categories.find((c) => c.id === opts.categoryId);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  if (subs.length === 0) {
    return (
      <div className="view">
        <header className="page-head">
          <div>
            <h1 className="page-title">Abonnements</h1>
          </div>
        </header>
        <EmptyState title="Ta liste est vide" text="Ajoute tes abonnements un par un, ou importe un fichier depuis les réglages.">
          <button type="button" className="btn primary" onClick={onAdd}>
            <Icon name="plus" size={18} stroke={2.4} /> Ajouter un abonnement
          </button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <h1 className="page-title">Abonnements</h1>
          <p className="page-sub num">
            {formatEuros(totals.monthlyCents)} par mois · {plural(subs.length, 'au total', 'au total')}
          </p>
        </div>
        <button
          type="button"
          className={`icon-btn glass ${opts.categoryId || opts.sort !== 'next' ? 'has-dot' : ''}`}
          aria-label="Trier et filtrer par catégorie"
          onClick={() => setSheet(true)}
        >
          <Icon name="sliders" size={20} />
        </button>
      </header>

      <label className="search glass">
        <Icon name="search" size={19} />
        <span className="sr-only">Rechercher</span>
        <input
          ref={searchRef}
          type="search"
          placeholder="Rechercher"
          value={opts.query}
          onChange={(e) => set({ query: e.target.value })}
          enterKeyHint="search"
          autoComplete="off"
        />
        {opts.query ? (
          <button type="button" className="search-clear" aria-label="Effacer la recherche" onClick={() => set({ query: '' })}>
            <Icon name="x" size={16} />
          </button>
        ) : (
          <kbd className="kbd">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
        )}
      </label>

      <div className="filters" role="group" aria-label="Filtrer par statut">
        {FILTERS.filter((f) => f.key === 'all' || f.key === 'active' || counts[f.key] > 0).map((f) => (
          <button
            key={f.key}
            type="button"
            className="filter"
            aria-pressed={opts.status === f.key}
            onClick={() => set({ status: f.key })}
          >
            {f.label}
            <em className="num">{counts[f.key]}</em>
          </button>
        ))}
      </div>

      <div className="sortline">
        <span>
          {activeCat ? (
            <button type="button" className="cat-chip" onClick={() => set({ categoryId: null })}>
              <i style={{ background: activeCat.color }} />
              {activeCat.name}
              <Icon name="x" size={14} />
              <span className="sr-only">Retirer le filtre</span>
            </button>
          ) : (
            plural(items.length, 'résultat', 'résultats')
          )}
        </span>
        <button type="button" className="sort-btn" onClick={() => setSheet(true)}>
          {SORT_LABELS[opts.sort]} <Icon name="sort" size={15} />
        </button>
      </div>

      {items.length === 0 ? (
        <div className="glass muted-card">
          Aucun abonnement ne correspond.{' '}
          <button type="button" className="link" onClick={() => setOpts({ ...DEFAULT_LIST_OPTIONS, sort: opts.sort })}>
            Tout afficher
          </button>
        </div>
      ) : (
        <ul className="rows glass" aria-label="Liste des abonnements">
          {items.map((item) => (
            <SubscriptionRow key={item.sub.id} item={item} today={today} onOpen={onOpen} />
          ))}
        </ul>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Trier et filtrer">
        <fieldset className="field">
          <legend className="field-label">Trier par</legend>
          <div className="option-list">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <label key={k} className="option">
                <input type="radio" name="sort" checked={opts.sort === k} onChange={() => set({ sort: k })} />
                <span>{SORT_LABELS[k]}</span>
                <Icon name="check" size={18} className="option-check" />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend className="field-label">Catégorie</legend>
          <div className="cat-grid">
            <button type="button" className="cat-option" aria-pressed={!opts.categoryId} onClick={() => set({ categoryId: null })}>
              Toutes
            </button>
            {categories
              .filter((c) => subs.some((s) => s.categoryId === c.id))
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="cat-option"
                  aria-pressed={opts.categoryId === c.id}
                  onClick={() => set({ categoryId: c.id })}
                >
                  <i style={{ background: c.color }} />
                  {c.name}
                </button>
              ))}
          </div>
        </fieldset>
      </Sheet>
    </div>
  );
}
