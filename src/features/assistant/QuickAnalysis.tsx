import { useState, type CSSProperties } from 'react';
import { categoryBreakdown } from '../../domain/costs';
import { formatEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import { markColor } from '../../domain/palette';
import { useResolvedTheme } from '../../hooks/useTheme';
import { Icon } from '../../ui/Icon';
import { foldSlices } from '../dashboard/CategoryDonut';

const SIZE = 138;
const STROKE = 16;

/** Carte compacte « Analyse rapide » : répartition par catégorie, au mois ou à l'année. */
export function QuickAnalysis({ subs, categories, onPick }: { subs: Subscription[]; categories: Category[]; onPick: (id: string) => void }) {
  const theme = useResolvedTheme();
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const slices = foldSlices(categoryBreakdown(subs, categories));
  const total = slices.reduce((a, s) => a + s.monthlyCents, 0);
  const k = period === 'year' ? 12 : 1;
  const r = (SIZE - STROKE) / 2;
  const C = 2 * Math.PI * r;
  let offset = 0;

  return (
    <section className="quick glass" aria-labelledby="quick-title" style={{ '--c': '#818cf8' } as CSSProperties}>
      <header className="quick-head">
        <span className="quick-mark" aria-hidden="true">
          <Icon name="chart" size={16} />
        </span>
        <h2 id="quick-title">Analyse rapide</h2>
        <label className="quick-select">
          <span className="sr-only">Période</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value as 'month' | 'year')}>
            <option value="month">Par mois</option>
            <option value="year">Par an</option>
          </select>
        </label>
      </header>
      {total === 0 ? (
        <p className="quick-empty">Ajoute un abonnement pour voir où part ton argent.</p>
      ) : (
        <div className="quick-body">
          <div className="quick-ring">
            <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Répartition par catégorie, détail à côté">
              <circle cx={SIZE / 2} cy={SIZE / 2} r={r} fill="none" stroke="rgb(var(--ov) / 0.06)" strokeWidth={STROKE} />
              {slices.map((s) => {
                const len = (s.monthlyCents / total) * C;
                const dash = Math.max(len - (slices.length > 1 ? 2 : 0), 0.5);
                const el = (
                  <circle
                    key={s.categoryId}
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={r}
                    fill="none"
                    stroke={markColor(s.color, theme)}
                    strokeWidth={STROKE}
                    strokeDasharray={`${dash} ${C - dash}`}
                    strokeDashoffset={-offset}
                    transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                  />
                );
                offset += len;
                return el;
              })}
            </svg>
            <div className="quick-center" aria-hidden="true">
              <b className="num">{formatEuros(Math.round(total * k), { compact: true })}</b>
              <span>{period === 'year' ? 'par an' : 'par mois'}</span>
            </div>
          </div>
          <ul className="quick-legend">
            {slices.slice(0, 4).map((s) => (
              <li key={s.categoryId}>
                <button type="button" onClick={() => s.ids.length === 1 && onPick(s.ids[0]!)} aria-label={`${s.name} : ${Math.round(s.share * 100)} %`}>
                  <i className="swatch" style={{ background: markColor(s.color, theme) }} />
                  <span className="quick-name">{s.name}</span>
                  <span className="num muted">{Math.round(s.share * 100)} %</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
