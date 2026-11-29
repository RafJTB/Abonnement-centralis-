import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { monthlyCents } from '../../domain/costs';
import type { ISODate } from '../../domain/dates';
import { formatEuros, parseEuros } from '../../domain/money';
import type { Category, Subscription } from '../../domain/model';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import {
  emptyValues,
  inputFromValues,
  periodFromValues,
  valuesFromSubscription,
  type FormErrors,
  type FormValues,
  type PeriodPreset,
} from './formLogic';
import type { SubscriptionInput } from '../../db/repository';

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: 'weekly', label: 'Semaine' },
  { key: 'monthly', label: 'Mois' },
  { key: 'quarterly', label: 'Trimestre' },
  { key: 'yearly', label: 'An' },
  { key: 'custom', label: 'Autre' },
];

interface Props {
  open: boolean;
  editing?: Subscription;
  categories: Category[];
  paymentLabels: string[];
  today: ISODate;
  onClose: () => void;
  onSubmit: (input: SubscriptionInput) => Promise<void>;
}

export function SubscriptionForm({ open, editing, categories, paymentLabels, today, onClose, onSubmit }: Props) {
  const [values, setValues] = useState<FormValues>(() => emptyValues());
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();

  useEffect(() => {
    if (!open) return;
    setValues(editing ? valuesFromSubscription(editing, today) : emptyValues());
    setErrors({});
    setBusy(false);
  }, [open, editing, today]);

  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => {
    setValues((cur) => {
      const next = { ...cur, [k]: v };
      // Un essai gratuit : le premier prélèvement tombe en général à la fin de l'essai
      if (k === 'trialEndDate' && v && (!cur.nextDate || cur.nextDate === cur.trialEndDate || cur.nextDate < (v as string))) {
        next.nextDate = v as ISODate;
      }
      return next;
    });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const preview = useMemo(() => {
    const cents = parseEuros(values.price);
    const period = periodFromValues(values);
    if (cents === null || !period || values.preset === 'monthly') return null;
    return monthlyCents(cents, period);
  }, [values]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = inputFromValues(values, editing, today);
    if (res.errors) {
      setErrors(res.errors);
      // Amène le premier champ en erreur à l'écran
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      await onSubmit(res.input);
    } catch {
      setBusy(false);
      setErrors({ name: 'Enregistrement impossible. Réessaie.' });
    }
  };

  const fid = (k: string) => `${uid}-${k}`;
  const err = (k: keyof FormValues) =>
    errors[k] ? (
      <span className="field-error" id={fid(`${k}-err`)}>
        {errors[k]}
      </span>
    ) : null;
  const aria = (k: keyof FormValues) => ({
    'aria-invalid': errors[k] ? (true as const) : undefined,
    'aria-describedby': errors[k] ? fid(`${k}-err`) : undefined,
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier l’abonnement' : 'Nouvel abonnement'}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" form={fid('form')} className="btn primary" disabled={busy}>
            {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
        </>
      }
    >
      <form id={fid('form')} ref={formRef} className="form" onSubmit={submit} noValidate>
        <div className="field">
          <label className="field-label" htmlFor={fid('name')}>Nom</label>
          <input
            id={fid('name')}
            className="input"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Netflix, forfait mobile…"
            autoComplete="off"
            maxLength={80}
            {...aria('name')}
          />
          {err('name')}
        </div>

        <div className="field-row">
          <div className="field">
            <label className="field-label" htmlFor={fid('price')}>Prix</label>
            <div className="input-affix">
              <input
                id={fid('price')}
                className="input num"
                inputMode="decimal"
                value={values.price}
                onChange={(e) => set('price', e.target.value)}
                placeholder="9,99"
                autoComplete="off"
                {...aria('price')}
              />
              <span className="affix">€</span>
            </div>
            {err('price')}
          </div>
          <div className="field">
            <label className="field-label" htmlFor={fid('next')}>
              {values.hasTrial ? 'Premier prélèvement' : 'Prochain prélèvement'}
            </label>
            <input
              id={fid('next')}
              className="input"
              type="date"
              value={values.nextDate}
              onChange={(e) => set('nextDate', e.target.value)}
              {...aria('nextDate')}
            />
            {err('nextDate')}
          </div>
        </div>

        <fieldset className="field">
          <legend className="field-label">Tous les…</legend>
          <div className="segmented" role="radiogroup">
            {PRESETS.map((p) => (
              <label key={p.key} className="seg">
                <input type="radio" name={fid('preset')} checked={values.preset === p.key} onChange={() => set('preset', p.key)} />
                <span>{p.label}</span>
              </label>
            ))}
          </div>
          {values.preset === 'custom' && (
            <div className="custom-period">
              <label className="sr-only" htmlFor={fid('every')}>Nombre</label>
              <input
                id={fid('every')}
                className="input num"
                inputMode="numeric"
                value={values.customEvery}
                onChange={(e) => set('customEvery', e.target.value.replace(/\D/g, ''))}
                {...aria('customEvery')}
              />
              <label className="sr-only" htmlFor={fid('unit')}>Unité</label>
              <select
                id={fid('unit')}
                className="input"
                value={values.customUnit}
                onChange={(e) => set('customUnit', e.target.value as FormValues['customUnit'])}
              >
                <option value="week">semaines</option>
                <option value="month">mois</option>
                <option value="year">ans</option>
              </select>
            </div>
          )}
          {err('customEvery')}
          {preview !== null && <span className="field-hint num">Soit {formatEuros(preview)} par mois en moyenne</span>}
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Catégorie</legend>
          <div className="cat-grid">
            {categories.map((c) => (
              <label key={c.id} className="cat-option" style={{ '--c': c.color } as CSSProperties}>
                <input type="radio" name={fid('cat')} checked={values.categoryId === c.id} onChange={() => set('categoryId', c.id)} />
                <i style={{ background: c.color }} />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field switch-field">
          <label className="switch">
            <input type="checkbox" checked={values.hasTrial} onChange={(e) => set('hasTrial', e.target.checked)} />
            <span className="switch-track" aria-hidden="true" />
            <span>
              <span className="switch-title">Essai gratuit en cours</span>
              <span className="field-hint">Tu seras prévenu avant la fin.</span>
            </span>
          </label>
          {values.hasTrial && (
            <div className="field nested">
              <label className="field-label" htmlFor={fid('trial')}>Fin de l’essai</label>
              <input
                id={fid('trial')}
                className="input"
                type="date"
                value={values.trialEndDate}
                onChange={(e) => set('trialEndDate', e.target.value)}
                {...aria('trialEndDate')}
              />
              {err('trialEndDate')}
            </div>
          )}
        </div>

        <details className="more" open={!!(editing && (editing.paymentLabel || editing.cancelUrl || editing.note))}>
          <summary>
            Plus de détails <Icon name="chevDown" size={16} />
          </summary>
          <div className="field">
            <label className="field-label" htmlFor={fid('pay')}>Moyen de paiement</label>
            <input
              id={fid('pay')}
              className="input"
              value={values.paymentLabel}
              onChange={(e) => set('paymentLabel', e.target.value)}
              placeholder="CB perso, PayPal…"
              list={fid('pay-list')}
              maxLength={40}
              autoComplete="off"
              {...aria('paymentLabel')}
            />
            <datalist id={fid('pay-list')}>
              {paymentLabels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
            {err('paymentLabel') ?? <span className="field-hint">Un simple libellé, jamais de numéro.</span>}
          </div>
          <div className="field">
            <label className="field-label" htmlFor={fid('url')}>Lien de résiliation</label>
            <input
              id={fid('url')}
              className="input"
              type="url"
              inputMode="url"
              value={values.cancelUrl}
              onChange={(e) => set('cancelUrl', e.target.value)}
              placeholder="netflix.com/cancelplan"
              autoComplete="off"
              {...aria('cancelUrl')}
            />
            {err('cancelUrl')}
          </div>
          <div className="field">
            <label className="field-label" htmlFor={fid('note')}>Note</label>
            <textarea
              id={fid('note')}
              className="input"
              rows={3}
              value={values.note}
              onChange={(e) => set('note', e.target.value)}
              maxLength={1000}
              placeholder="Compte partagé avec…"
            />
          </div>
        </details>
      </form>
    </Sheet>
  );
}
