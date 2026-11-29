import { useState, type CSSProperties } from 'react';
import { categoryBreakdown, type CategoryShare } from '../../domain/costs';
import { formatEuros } from '../../domain/money';
import { FALLBACK_CATEGORY_ID, type Category, type Subscription } from '../../domain/model';
import { markColor, NEUTRAL } from '../../domain/palette';
import { useResolvedTheme } from '../../hooks/useTheme';

const MAX_SLICES = 5;
const SIZE = 168;
const STROKE = 20;
const GAP_PX = 2; // espace de surface entre segments

interface Slice extends CategoryShare {
  ids: string[];
}

/** Au-delà de 5 catégories, le reste (et « Autre ») est regroupé dans « Autres », en gris. */
export function foldSlices(shares: CategoryShare[]): Slice[] {
  const head: Slice[] = [];
  const rest: CategoryShare[] = [];
  for (const s of shares) {
    if (s.categoryId !== FALLBACK_CATEGORY_ID && s.categoryId !== '__unknown__' && head.length < MAX_SLICES) head.push({ ...s, ids: [s.categoryId] });
    else rest.push(s);
  }
  if (rest.length) {
    const monthly = rest.reduce((a, s) => a + s.monthlyCents, 0);
    head.push({
      categoryId: '__others__',
      name: rest.length === 1 ? rest[0]!.name : 'Autres',
      color: NEUTRAL.light,
      monthlyCents: monthly,
      share: rest.reduce((a, s) => a + s.share, 0),
      count: rest.reduce((a, s) => a + s.count, 0),
      ids: rest.map((s) => s.categoryId),
    });
  }
  return head;
}

const pct = (share: number) => `${Math.round(share * 100)} %`;

interface Props {
  subs: Subscription[];
  categories: Category[];
  onPick: (categoryId: string) => void;
}

export function CategoryDonut({ subs, categories, onPick }: Props) {
  const theme = useResolvedTheme();
  const [hover, setHover] = useState<number | null>(null);
  const slices = foldSlices(categoryBreakdown(subs, categories));
  if (slices.length === 0) return null;

  const total = slices.reduce((a, s) => a + s.monthlyCents, 0);
  const r = (SIZE - STROKE) / 2;
  const C = 2 * Math.PI * r;
  const gap = slices.length > 1 ? GAP_PX : 0;
  let offset = 0;
  const focus = hover !== null ? slices[hover] : undefined;

  return (
    <section className="donut-card glass" aria-labelledby="donut-title">
      <div className="sec-head inside">
        <h2 id="donut-title">Répartition par catégorie</h2>
        <span className="muted small">par mois, lissé</span>
      </div>
      <div className="donut">
        <div className="donut-chart">
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Graphique en anneau de la répartition par catégorie ; détail dans la légende">
            <circle cx={SIZE / 2} cy={SIZE / 2} r={r} fill="none" stroke="rgb(var(--ov) / 0.06)" strokeWidth={STROKE} />
            {slices.map((s, i) => {
              const len = (s.monthlyCents / total) * C;
              const dash = Math.max(len - gap, 0.5);
              const el = (
                <circle
                  key={s.categoryId}
                  className={`donut-seg ${hover !== null && hover !== i ? 'is-dim' : ''}`}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={r}
                  fill="none"
                  stroke={markColor(s.color, theme)}
                  strokeWidth={STROKE}
                  strokeDasharray={`${dash} ${C - dash}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                  style={{ '--i': i } as CSSProperties}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                />
              );
              offset += len;
              return el;
            })}
          </svg>
          <div className="donut-center" aria-hidden="true">
            <b className="num">{formatEuros(focus ? focus.monthlyCents : total)}</b>
            <span>{focus ? `${focus.name} · ${pct(focus.share)}` : 'par mois'}</span>
          </div>
        </div>
        <ul className="legend">
          {slices.map((s, i) => (
            <li key={s.categoryId}>
              <button
                type="button"
                className={`legend-item ${hover === i ? 'is-hot' : ''}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => s.ids.length === 1 && onPick(s.ids[0]!)}
                aria-label={`${s.name} : ${formatEuros(s.monthlyCents)} par mois, ${pct(s.share)}, ${s.count} abonnement${s.count > 1 ? 's' : ''}`}
              >
                <i className="swatch" style={{ background: markColor(s.color, theme) }} />
                <span className="legend-name">{s.name}</span>
                <span className="legend-val num">{formatEuros(s.monthlyCents)}</span>
                <span className="legend-pct num">{pct(s.share)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
