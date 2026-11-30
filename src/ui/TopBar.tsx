import { useEffect, useMemo, useRef, useState } from 'react';
import { formatEuros } from '../domain/money';
import { periodSuffix, type Category, type Subscription } from '../domain/model';
import { normalizeText } from '../features/format';
import { repo } from '../hooks/useData';
import { useResolvedTheme } from '../hooks/useTheme';
import { useSyncState } from '../sync/controller';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  subs: Subscription[];
  categories: Category[];
  alertCount: number;
  /** Le panneau assistant est-il déjà affiché à droite ? Sinon, un bouton l'ouvre. */
  assistantDocked: boolean;
  onOpenSub: (id: string) => void;
  onOpenAlerts: () => void;
  onOpenAssistant: () => void;
  onSettings: () => void;
}

/** Barre du haut (tablette et ordinateur) : recherche, état des données, alertes, thème. */
export function TopBar({ subs, categories, alertCount, assistantDocked, onOpenSub, onOpenAlerts, onOpenAssistant, onSettings }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const theme = useResolvedTheme();
  const sync = useSyncState();
  const [online, setOnline] = useState(navigator.onLine);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        // Sur la page Abonnements, le raccourci revient à la recherche de la liste
        if (document.querySelector('.main .search input')) return;
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
      window.removeEventListener('keydown', key);
    };
  }, []);

  const results = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return [];
    const cats = new Map(categories.map((c) => [c.id, c]));
    return subs
      .filter((s) => normalizeText([s.name, cats.get(s.categoryId)?.name, s.paymentLabel, s.note].filter(Boolean).join(' ')).includes(q))
      .slice(0, 6)
      .map((s) => ({ s, cat: cats.get(s.categoryId) }));
  }, [query, subs, categories]);

  const choose = (id: string) => {
    onOpenSub(id);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  const synced = sync.phase !== 'off' && sync.phase !== 'unavailable';
  const status = !online
    ? { label: 'Hors ligne', tone: 'warn' }
    : synced
      ? sync.phase === 'error' || sync.phase === 'needs-auth'
        ? { label: 'Synchro à revoir', tone: 'warn' }
        : { label: 'Synchronisé', tone: 'ok' }
      : { label: 'Données locales', tone: 'ok' };

  return (
    <div className="topbar">
      <span className="topbar-logo" aria-hidden="true">
        <svg viewBox="-150 -150 300 300" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-110.9 -40.4 A118 118 0 0 1 87.7 -79" strokeWidth="30" />
          <path d="M110.9 40.4 A118 118 0 0 1 -87.7 79" strokeWidth="30" />
          <path d="M66 -103 L114 -76 L88 -30Z" fill="#fff" strokeWidth="10" />
          <path d="M-66 103 L-114 76 L-88 30Z" fill="#fff" strokeWidth="10" />
          <path d="M39 -37 A50 50 0 1 0 39 37" strokeWidth="22" />
          <path d="M-62 -13 H8 M-62 15 H2" strokeWidth="18" />
        </svg>
      </span>
      <div className="topsearch glass">
        <Icon name="search" size={18} />
        <label htmlFor="topsearch" className="sr-only">Rechercher un abonnement</label>
        <input
          id="topsearch"
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Rechercher un abonnement, une catégorie…"
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && results.length > 0}
          aria-controls={open && results.length > 0 ? 'topsearch-results' : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && results[index]) {
              choose(results[index]!.s.id);
            } else if (e.key === 'Escape') {
              setQuery('');
              setOpen(false);
            }
          }}
        />
        <kbd className="kbd">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
        {open && query.trim() && (
          <ul id="topsearch-results" className="topsearch-results glass" role="listbox" aria-label="Résultats">
            {results.length === 0 ? (
              <li className="topsearch-empty">Aucun abonnement ne correspond.</li>
            ) : (
              results.map(({ s, cat }, i) => (
                <li key={s.id} role="option" aria-selected={i === index}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(s.id)}>
                    <Avatar name={s.name} color={cat?.color ?? '#8a8fa3'} size={30} />
                    <span className="topsearch-main">
                      <span>{s.name}</span>
                      <small>{cat?.name ?? 'Sans catégorie'}</small>
                    </span>
                    <span className="num">
                      {formatEuros(s.priceCents)}
                      <small>{periodSuffix(s.period)}</small>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <div className="topbar-actions">
        <button type="button" className={`status-pill ${status.tone}`} onClick={onSettings} aria-label={`${status.label} : ouvrir les réglages`}>
          <i aria-hidden="true" />
          {status.label}
          <Icon name="shield" size={14} />
        </button>
        <button
          type="button"
          className={`icon-btn ghost ${alertCount ? 'has-alert' : ''}`}
          onClick={onOpenAlerts}
          aria-label={alertCount ? `Alertes : ${alertCount}` : 'Alertes'}
        >
          <Icon name="bell" size={20} />
        </button>
        {!assistantDocked && (
          <button type="button" className="icon-btn ghost assistant-btn" onClick={onOpenAssistant} aria-label="Ouvrir l’assistant">
            <Icon name="sparkles" size={20} />
          </button>
        )}
        <div className="theme-switch glass" role="group" aria-label="Thème">
          <button type="button" aria-pressed={theme === 'light'} aria-label="Thème clair" onClick={() => void repo.updateSettings({ theme: 'light' })}>
            <Icon name="sun" size={17} />
          </button>
          <button type="button" aria-pressed={theme === 'dark'} aria-label="Thème sombre" onClick={() => void repo.updateSettings({ theme: 'dark' })}>
            <Icon name="moon" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
