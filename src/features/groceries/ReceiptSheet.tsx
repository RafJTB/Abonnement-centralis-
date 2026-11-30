import { useEffect, useMemo, useRef, useState } from 'react';
import { isAiReady, providerName, useAiSettings } from '../../assistant/aiSettings';
import { isValidISODate, type ISODate } from '../../domain/dates';
import { formatEuros } from '../../domain/money';
import { newId } from '../../domain/model';
import { categorize } from '../../receipts/categorize';
import { FOOD_CATEGORIES, type FoodCategory, type Receipt, type ReceiptInput } from '../../receipts/model';
import type { ParsedReceipt } from '../../receipts/parse';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';

export type ReceiptSheetMode = { kind: 'scan' } | { kind: 'manual' } | { kind: 'edit'; receipt: Receipt };

interface Props {
  mode: ReceiptSheetMode | null;
  today: ISODate;
  /** Magasins déjà saisis, proposés à la frappe. */
  stores: string[];
  onClose: () => void;
  onSave: (input: ReceiptInput, id?: string) => Promise<void>;
  onDelete: (id: string) => void;
}

interface Line {
  id: string;
  label: string;
  price: string;
  category: FoodCategory;
}

interface Draft {
  store: string;
  date: string;
  total: string;
  items: Line[];
  source: Receipt['source'];
  /** Texte brut lu sur la photo (affiché replié, pour comprendre une erreur de lecture). */
  rawText?: string;
}

const ENGINE_KEY = 'abonnements.receiptEngine';

/** « 1,99 » ; les remises sont négatives (« -0,50 »). */
const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');

function parseAmount(s: string): number | null {
  const t = s.replace(/€|\s/g, '').replace(',', '.');
  if (!/^-?\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number.parseFloat(t) * 100);
}

function fromParsed(p: ParsedReceipt, today: ISODate, source: Receipt['source']): Draft {
  return {
    store: p.store,
    date: p.date ?? today,
    total: p.totalCents !== null ? centsToText(p.totalCents) : '',
    items: p.items.map((i) => ({ id: newId(), label: i.label, price: centsToText(i.priceCents), category: i.category })),
    source,
  };
}

const emptyLine = (): Line => ({ id: newId(), label: '', price: '', category: 'autre' });

type Step = { kind: 'pick' } | { kind: 'reading'; progress: number; step: string; preview: string } | { kind: 'review' };

export function ReceiptSheet({ mode, today, stores, onClose, onSave, onDelete }: Props) {
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const ai = useAiSettings();
  const aiOn = isAiReady(ai);
  const [engine, setEngine] = useState<'local' | 'ai'>(() => {
    try {
      return localStorage.getItem(ENGINE_KEY) === 'ai' ? 'ai' : 'local';
    } catch {
      return 'local';
    }
  });
  const useAi = aiOn && engine === 'ai';

  // Réinitialise à chaque ouverture
  useEffect(() => {
    if (!mode) return;
    cancelled.current = false;
    setError('');
    setWarning('');
    if (mode.kind === 'scan') {
      setStep({ kind: 'pick' });
      setDraft(null);
    } else if (mode.kind === 'manual') {
      setStep({ kind: 'review' });
      setDraft({ store: '', date: today, total: '', items: [emptyLine()], source: 'manual' });
    } else {
      const r = mode.receipt;
      setStep({ kind: 'review' });
      setDraft({
        store: r.store,
        date: r.date,
        total: centsToText(r.totalCents),
        items: r.items.map((i) => ({ id: i.id, label: i.label, price: centsToText(i.priceCents), category: i.category })),
        source: r.source,
      });
    }
  }, [mode, today]);

  const chooseEngine = (e: 'local' | 'ai') => {
    setEngine(e);
    try {
      localStorage.setItem(ENGINE_KEY, e);
    } catch {
      /* ignoré */
    }
  };

  const read = async (file: File) => {
    setError('');
    setWarning('');
    try {
      const { prepareImage, readText } = await import('../../receipts/ocr');
      const img = await prepareImage(file);
      setStep({ kind: 'reading', progress: 0.02, step: useAi ? `Envoi à ${providerName(ai.provider)}` : 'Préparation', preview: img.jpeg });
      let parsed: ParsedReceipt;
      let rawText: string | undefined;
      if (useAi) {
        const { readReceiptWithAi } = await import('../../receipts/aiReceipt');
        setStep((s) => (s.kind === 'reading' ? { ...s, progress: 0.4, step: `Lecture par ${providerName(ai.provider)}` } : s));
        parsed = await readReceiptWithAi(ai, img.jpeg, today);
      } else {
        const text = await readText(img.canvas, (progress, label) =>
          setStep((s) => (s.kind === 'reading' ? { ...s, progress, step: label } : s)),
        );
        const { parseReceiptText } = await import('../../receipts/parse');
        parsed = parseReceiptText(text, today);
        rawText = text;
      }
      if (cancelled.current) return;
      setDraft({ ...fromParsed(parsed, today, useAi ? 'ai' : 'scan'), ...(rawText ? { rawText } : {}) });
      if (!parsed.items.length) setWarning('Aucun article n’a pu être lu. Vérifie la photo, ou complète à la main.');
      setStep({ kind: 'review' });
    } catch (e) {
      if (cancelled.current) return;
      setError(e instanceof Error && e.name === 'AiError' ? e.message : 'Lecture impossible. Réessaie avec une photo plus nette, ou saisis le ticket à la main.');
      setStep({ kind: 'pick' });
    }
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setLine = (id: string, patch: Partial<Line>) =>
    setDraft((d) => (d ? { ...d, items: d.items.map((l) => (l.id === id ? { ...l, ...patch } : l)) } : d));

  const sum = useMemo(() => (draft ? draft.items.reduce((a, l) => a + (parseAmount(l.price) ?? 0), 0) : 0), [draft]);
  const total = draft ? parseAmount(draft.total) : null;
  const gap = total !== null && draft?.items.some((l) => l.price) ? total - sum : 0;

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft) return;
    const lines = draft.items.filter((l) => l.label.trim() || l.price.trim());
    if (lines.some((l) => parseAmount(l.price) === null || !l.label.trim())) {
      setError('Chaque ligne doit avoir un libellé et un prix (ex. 1,99 ; une remise : -0,50).');
      return;
    }
    const totalCents = total ?? (lines.length ? sum : null);
    if (totalCents === null || totalCents <= 0) {
      setError('Indique le total payé.');
      return;
    }
    if (!isValidISODate(draft.date) || draft.date > today) {
      setError('Date invalide.');
      return;
    }
    setBusy(true);
    try {
      await onSave(
        {
          store: draft.store.trim(),
          date: draft.date,
          totalCents,
          items: lines.map((l) => ({ id: l.id, label: l.label.trim(), priceCents: parseAmount(l.price)!, category: l.category })),
          source: draft.source,
        },
        mode?.kind === 'edit' ? mode.receipt.id : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    cancelled.current = true;
    onClose();
  };

  const title = mode?.kind === 'edit' ? 'Ticket de caisse' : mode?.kind === 'manual' ? 'Nouveau ticket' : 'Scanner un ticket';
  const reviewing = step.kind === 'review' && draft;

  return (
    <Sheet
      open={!!mode}
      onClose={close}
      title={title}
      footer={
        reviewing ? (
          <>
            {mode?.kind === 'edit' ? (
              <button type="button" className="btn ghost danger" onClick={() => onDelete(mode.receipt.id)}>
                <Icon name="trash" size={17} /> Supprimer
              </button>
            ) : (
              <button type="button" className="btn ghost" onClick={close}>
                Annuler
              </button>
            )}
            <button type="submit" form="receipt-form" className="btn primary" disabled={busy}>
              Enregistrer
            </button>
          </>
        ) : undefined
      }
    >
      {step.kind === 'pick' && (
        <div className="scan-pick">
          {aiOn && (
            <fieldset className="field">
              <legend className="field-label">Lecture du ticket</legend>
              <div className="segmented" role="radiogroup">
                <label className="seg">
                  <input type="radio" name="engine" checked={!useAi} onChange={() => chooseEngine('local')} />
                  <span>Sur l’appareil</span>
                </label>
                <label className="seg">
                  <input type="radio" name="engine" checked={useAi} onChange={() => chooseEngine('ai')} />
                  <span>Avec {ai.provider === 'gemini' ? 'Gemini' : 'Claude'}</span>
                </label>
              </div>
              <span className="field-hint">
                {useAi
                  ? `Plus précis. La photo du ticket est envoyée à ${providerName(ai.provider)}.`
                  : 'Privé : la photo est lue sur cet appareil et n’est pas conservée.'}
              </span>
            </fieldset>
          )}
          <div className="scan-buttons">
            <label className="scan-btn primary">
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])} />
              <Icon name="camera" size={26} />
              <span>Prendre une photo</span>
            </label>
            <label className="scan-btn">
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Choisir une image du ticket"
                onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])}
              />
              <Icon name="image" size={24} />
              <span>Choisir une image</span>
            </label>
          </div>
          <p className="scan-tips">
            <Icon name="info" size={16} /> Ticket à plat, bien éclairé et en entier. Tu pourras tout vérifier avant d’enregistrer.
          </p>
          {!aiOn && <p className="scan-tips subtle">Lecture sur l’appareil : rien n’est envoyé, la photo n’est pas conservée.</p>}
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
      )}

      {step.kind === 'reading' && (
        <div className="scan-reading" aria-live="polite">
          <img src={step.preview} alt="Photo du ticket" className="scan-preview" />
          <div className="scan-progress">
            <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.progress * 100)} aria-label={step.step}>
              <i style={{ width: `${Math.round(step.progress * 100)}%` }} />
            </div>
            <span>
              {step.step}… {Math.round(step.progress * 100)} %
            </span>
          </div>
          <p className="scan-tips subtle">La première lecture télécharge le moteur (≈ 5 Mo), ensuite il fonctionne hors ligne.</p>
          <button type="button" className="btn ghost" onClick={close}>
            Annuler
          </button>
        </div>
      )}

      {reviewing && (
        <form id="receipt-form" className="form receipt-form" onSubmit={submit} noValidate>
          {warning && <p className="notice warn">{warning}</p>}
          <div className="field-row">
            <div className="field">
              <label className="field-label" htmlFor="r-store">Magasin</label>
              <input
                id="r-store"
                className="input"
                list="r-stores"
                value={draft.store}
                onChange={(e) => set({ store: e.target.value })}
                placeholder="Carrefour, Lidl…"
                autoComplete="off"
                maxLength={80}
              />
              <datalist id="r-stores">
                {stores.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="r-date">Date</label>
              <input id="r-date" className="input" type="date" max={today} value={draft.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="r-total">Total payé</label>
            <div className="input-affix">
              <input
                id="r-total"
                className="input num"
                inputMode="decimal"
                value={draft.total}
                onChange={(e) => set({ total: e.target.value })}
                placeholder={sum ? centsToText(sum) : '0,00'}
                autoComplete="off"
              />
              <span className="affix">€</span>
            </div>
          </div>

          <fieldset className="field">
            <legend className="field-label">Articles</legend>
            <ul className="receipt-lines">
              {draft.items.map((l, i) => (
                <li key={l.id} className="receipt-line">
                  <label className="sr-only" htmlFor={`r-l-${l.id}`}>Article {i + 1}</label>
                  <input
                    id={`r-l-${l.id}`}
                    className="input"
                    value={l.label}
                    onChange={(e) =>
                      setLine(l.id, {
                        label: e.target.value,
                        // Rayon proposé tant que l'utilisateur ne l'a pas choisi lui-même
                        ...(l.category === 'autre' || l.category === categorize(l.label) ? { category: categorize(e.target.value) } : {}),
                      })
                    }
                    placeholder="Libellé"
                    autoComplete="off"
                    maxLength={120}
                  />
                  <label className="sr-only" htmlFor={`r-p-${l.id}`}>Prix de l’article {i + 1}</label>
                  <input
                    id={`r-p-${l.id}`}
                    className="input num price"
                    inputMode="decimal"
                    value={l.price}
                    onChange={(e) => setLine(l.id, { price: e.target.value })}
                    placeholder="0,00"
                    autoComplete="off"
                  />
                  <label className="sr-only" htmlFor={`r-c-${l.id}`}>Rayon de l’article {i + 1}</label>
                  <select id={`r-c-${l.id}`} className="input" value={l.category} onChange={(e) => setLine(l.id, { category: e.target.value as FoodCategory })}>
                    {FOOD_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="icon-btn ghost small-btn"
                    aria-label={`Retirer l’article ${i + 1}`}
                    onClick={() => set({ items: draft.items.filter((x) => x.id !== l.id) })}
                  >
                    <Icon name="x" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn ghost small" onClick={() => set({ items: [...draft.items, emptyLine()] })}>
              <Icon name="plus" size={16} /> Ajouter une ligne
            </button>
            {draft.items.length > 0 && (
              <p className={`field-hint num ${gap && Math.abs(gap) > 1 ? 'warn' : ''}`}>
                Somme des lignes : {formatEuros(sum)}
                {gap && Math.abs(gap) > 1 ? ` · écart de ${formatEuros(Math.abs(gap))} avec le total (ligne oubliée ou mal lue ?)` : ''}
              </p>
            )}
          </fieldset>
          {draft.rawText && (
            <details className="raw-text">
              <summary>Texte lu sur la photo</summary>
              <pre>{draft.rawText}</pre>
            </details>
          )}
          {error && <p className="notice error" role="alert">{error}</p>}
        </form>
      )}
    </Sheet>
  );
}
