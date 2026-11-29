import { useEffect, useState } from 'react';
import { FALLBACK_CATEGORY_ID, type Category, type Subscription } from '../../domain/model';
import { markColor, NEUTRAL, SWATCHES } from '../../domain/palette';
import { repo } from '../../hooks/useData';
import { useResolvedTheme } from '../../hooks/useTheme';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { plural } from '../format';

interface Props {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  subs: Subscription[];
}

type Mode = { kind: 'list' } | { kind: 'edit'; cat: Category | null };

export function CategoriesSheet({ open, onClose, categories, subs }: Props) {
  const toast = useToast();
  const theme = useResolvedTheme();
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [name, setName] = useState('');
  const [color, setColor] = useState(SWATCHES[0]!.light);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (open) setMode({ kind: 'list' });
  }, [open]);

  const count = (id: string) => subs.filter((s) => s.categoryId === id).length;

  const edit = (cat: Category | null) => {
    setName(cat?.name ?? '');
    setColor(cat?.color ?? SWATCHES[categories.length % SWATCHES.length]!.light);
    setError(null);
    setConfirmDelete(false);
    setMode({ kind: 'edit', cat });
  };

  const save = async () => {
    const n = name.trim();
    if (!n) return setError('Donne un nom à la catégorie.');
    const editing = mode.kind === 'edit' ? mode.cat : null;
    if (categories.some((c) => c.id !== editing?.id && c.name.toLowerCase() === n.toLowerCase())) {
      return setError('Une catégorie porte déjà ce nom.');
    }
    await repo.saveCategory({ ...(editing ?? { icon: 'tag' }), name: n, color });
    toast({ message: editing ? 'Catégorie modifiée' : `Catégorie « ${n} » créée` });
    setMode({ kind: 'list' });
  };

  const remove = async () => {
    if (mode.kind !== 'edit' || !mode.cat) return;
    const n = count(mode.cat.id);
    await repo.deleteCategory(mode.cat.id);
    toast({ message: n ? `Catégorie supprimée, ${plural(n, 'abonnement déplacé', 'abonnements déplacés')} dans « Autre »` : 'Catégorie supprimée' });
    setMode({ kind: 'list' });
  };

  const editingCat = mode.kind === 'edit' ? mode.cat : null;
  const swatches = [...SWATCHES, NEUTRAL];

  return (
    <Sheet
      open={open}
      onClose={mode.kind === 'edit' ? () => setMode({ kind: 'list' }) : onClose}
      title={mode.kind === 'list' ? 'Catégories' : editingCat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
      footer={
        mode.kind === 'list' ? (
          <button type="button" className="btn primary" onClick={() => edit(null)}>
            <Icon name="plus" size={18} stroke={2.4} /> Nouvelle catégorie
          </button>
        ) : (
          <>
            <button type="button" className="btn ghost" onClick={() => setMode({ kind: 'list' })}>
              Retour
            </button>
            <button type="button" className="btn primary" onClick={() => void save()}>
              Enregistrer
            </button>
          </>
        )
      }
    >
      {mode.kind === 'list' ? (
        <ul className="rows glass flat">
          {categories.map((c) => (
            <li key={c.id}>
              <button type="button" className="row" onClick={() => edit(c)}>
                <i className="swatch lg" style={{ background: markColor(c.color, theme) }} />
                <span className="row-main">
                  <span className="row-name">{c.name}</span>
                  <span className="row-meta">{count(c.id) ? plural(count(c.id), 'abonnement', 'abonnements') : 'Aucun abonnement'}</span>
                </span>
                <Icon name="chev" size={18} className="muted" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="cat-name">Nom</label>
            <input
              id="cat-name"
              className="input"
              value={name}
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'cat-name-err' : undefined}
              autoComplete="off"
            />
            {error && <span className="field-error" id="cat-name-err">{error}</span>}
          </div>
          <fieldset className="field">
            <legend className="field-label">Couleur</legend>
            <div className="swatches">
              {swatches.map((s) => (
                <label key={s.light} className="swatch-option" title={s.name}>
                  <input type="radio" name="cat-color" checked={color.toLowerCase() === s.light} onChange={() => setColor(s.light)} aria-label={s.name} />
                  <i style={{ background: markColor(s.light, theme) }} />
                </label>
              ))}
            </div>
            <span className="field-hint">Ces couleurs restent distinctes pour les personnes daltoniennes.</span>
          </fieldset>
          {editingCat && editingCat.id !== FALLBACK_CATEGORY_ID && (
            <div className="danger-zone">
              {confirmDelete ? (
                <>
                  <p className="sheet-text">
                    {count(editingCat.id)
                      ? `${plural(count(editingCat.id), 'abonnement passera', 'abonnements passeront')} dans « Autre ».`
                      : 'Aucun abonnement n’utilise cette catégorie.'}
                  </p>
                  <button type="button" className="btn danger block" onClick={() => void remove()}>
                    Supprimer définitivement
                  </button>
                </>
              ) : (
                <button type="button" className="action danger" onClick={() => setConfirmDelete(true)}>
                  <Icon name="trash" size={20} /> Supprimer la catégorie
                </button>
              )}
            </div>
          )}
        </form>
      )}
    </Sheet>
  );
}
