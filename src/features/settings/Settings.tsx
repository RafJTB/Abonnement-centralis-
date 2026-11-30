import { useEffect, useRef, useState } from 'react';
import type { ISODate } from '../../domain/dates';
import { parseCSV, toCSV } from '../../domain/io/csv';
import { parseExportJSON, type ParsedImport } from '../../domain/io/json';
import type { Category, Subscription } from '../../domain/model';
import { requestPersistentStorage, type Settings as AppSettings, type ThemePreference } from '../../db/db';
import { repo } from '../../hooks/useData';
import { useInstall } from '../../hooks/usePwa';
import { isSample } from '../../demo/sampleData';
import { Icon, type IconName } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { plural } from '../format';
import { CategoriesSheet } from './CategoriesSheet';
import { SyncSection } from './SyncSection';
import { AssistantSettings } from './AssistantSettings';
import { IMPORT_FLAG, setFirstName, useFirstName } from '../../hooks/usePrefs';
import { useSyncState } from '../../sync/controller';
import { saveFile, stampedName } from './download';

interface Props {
  subs: Subscription[];
  categories: Category[];
  settings: AppSettings;
  today: ISODate;
  onExportCalendar: () => void;
}

const THEMES: { key: ThemePreference; label: string; icon: IconName }[] = [
  { key: 'system', label: 'Auto', icon: 'monitor' },
  { key: 'light', label: 'Clair', icon: 'sun' },
  { key: 'dark', label: 'Sombre', icon: 'moon' },
];

/** Prénom affiché dans le message d'accueil (« Bonjour Rafael ! »). */
function FirstNameField() {
  const name = useFirstName();
  return (
    <div className="field name-field">
      <label className="field-label" htmlFor="first-name">Ton prénom (pour l’accueil)</label>
      <input id="first-name" className="input" value={name} maxLength={30} onChange={(e) => setFirstName(e.target.value)} placeholder="Facultatif" autoComplete="given-name" />
      <span className="field-hint">Rempli tout seul depuis ton compte Google à la connexion, s’il est vide.</span>
    </div>
  );
}

const PANEL_K_KEY = 'abonnements.panelK';

/** Opacité des panneaux en verre (variable --panel-k), propre à chaque appareil. */
function PanelOpacity() {
  const [k, setK] = useState(() => {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--panel-k'));
    return Number.isFinite(v) ? v : 1;
  });
  const apply = (v: number) => {
    setK(v);
    document.documentElement.style.setProperty('--panel-k', String(v));
    try {
      localStorage.setItem(PANEL_K_KEY, String(v));
    } catch {
      /* ignoré */
    }
  };
  return (
    <div className="range-field">
      <label htmlFor="panel-k" className="range-label">
        <span>Opacité des panneaux</span>
        <span className="muted num">{Math.round(k * 100)} %</span>
      </label>
      <input
        id="panel-k"
        type="range"
        min={0.4}
        max={1.6}
        step={0.1}
        value={k}
        onChange={(e) => apply(Number(e.target.value))}
        aria-valuetext={`${Math.round(k * 100)} %`}
      />
      <div className="range-scale" aria-hidden="true">
        <span>Plus transparent</span>
        <span>Plus opaque</span>
      </div>
    </div>
  );
}

function backupLabel(iso: string | undefined): string {
  if (!iso) return 'Jamais sauvegardé';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'Dernière sauvegarde aujourd’hui';
  if (days === 1) return 'Dernière sauvegarde hier';
  return `Dernière sauvegarde il y a ${days} jours`;
}

export function Settings({ subs, categories, settings, today, onExportCalendar }: Props) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<(ParsedImport & { filename: string }) | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const install = useInstall();
  const syncPhase = useSyncState().phase;
  const synced = syncPhase !== 'off' && syncPhase !== 'unavailable';
  const [delays, setDelays] = useState(settings.alerts);
  useEffect(() => setDelays(settings.alerts), [settings.alerts]);
  const setDelay = (k: 'trialDays' | 'renewalDays', v: number) => {
    const next = { ...delays, [k]: v };
    setDelays(next);
    void repo.updateSettings({ alerts: next });
  };
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const sampleCount = subs.filter(isSample).length;
  // État local pour un retour immédiat ; la base suit juste après
  const [theme, setTheme] = useState<ThemePreference>(settings.theme);
  useEffect(() => setTheme(settings.theme), [settings.theme]);
  const chooseTheme = (t: ThemePreference) => {
    setTheme(t);
    void repo.updateSettings({ theme: t });
  };

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  // Arrivée depuis « Importer un fichier » (accueil) : on ouvre directement le sélecteur
  useEffect(() => {
    let flag = false;
    try {
      flag = sessionStorage.getItem(IMPORT_FLAG) === '1';
      sessionStorage.removeItem(IMPORT_FLAG);
    } catch {
      /* ignoré */
    }
    if (!flag) return;
    document.getElementById('s-data')?.scrollIntoView({ block: 'center' });
    fileRef.current?.click();
  }, []);

  const exportAs = async (kind: 'json' | 'csv') => {
    try {
      if (kind === 'json') {
        await saveFile(stampedName('abonnements', 'json'), await repo.exportJSON(), 'application/json');
        await repo.markBackupDone();
      } else {
        await saveFile(stampedName('abonnements', 'csv'), toCSV(subs, categories, today), 'text/csv;charset=utf-8');
      }
      toast({ message: kind === 'json' ? 'Sauvegarde exportée' : 'Fichier CSV exporté' });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast({ message: 'Export impossible', tone: 'error' });
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const isJSON = file.name.toLowerCase().endsWith('.json') || text.trimStart().startsWith('{');
      const parsed = isJSON ? parseExportJSON(text) : parseCSV(text, categories);
      setMode('merge');
      setPending({ ...parsed, filename: file.name });
    } catch (e) {
      toast({ message: (e as Error).message || 'Fichier illisible', tone: 'error', duration: 7000 });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const applyImport = async () => {
    if (!pending) return;
    try {
      const r = await repo.applyImport(pending, mode);
      setPending(null);
      const parts = [];
      if (r.added) parts.push(plural(r.added, 'ajouté', 'ajoutés'));
      if (r.updated) parts.push(plural(r.updated, 'mis à jour', 'mis à jour'));
      toast({ message: `Import terminé : ${parts.join(', ') || 'rien de nouveau'}` });
    } catch {
      toast({ message: 'Import impossible, rien n’a été modifié', tone: 'error' });
    }
  };

  const removeSamples = async () => {
    const removed = subs.filter(isSample);
    for (const s of removed) await repo.deleteSubscription(s.id);
    toast({
      message: `${plural(removed.length, 'exemple retiré', 'exemples retirés')}`,
      actionLabel: 'Annuler',
      onAction: () => removed.forEach((s) => void repo.restoreSubscription(s)),
    });
  };

  const wipe = async () => {
    const backup = await repo.listSubscriptions();
    for (const s of backup) await repo.deleteSubscription(s.id);
    setConfirmWipe(false);
    toast({
      message: 'Tous les abonnements ont été effacés',
      actionLabel: 'Annuler',
      duration: 8000,
      onAction: () => void repo.applyImport({ categories: [], subscriptions: backup, issues: [] }, 'merge'),
    });
  };

  const askPersist = async () => {
    const ok = await requestPersistentStorage();
    setPersisted(ok);
    toast({
      message: ok ? 'Stockage protégé' : 'Le navigateur a refusé. Installe l’appli sur l’écran d’accueil puis réessaie.',
      tone: ok ? 'default' : 'error',
      duration: ok ? 4000 : 7000,
    });
  };

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <h1 className="page-title">Réglages</h1>
          <p className="page-sub">{synced ? 'Synchronisées avec ton Google Drive.' : 'Tes données restent sur cet appareil.'}</p>
        </div>
      </header>

      <section className="settings-group" aria-labelledby="s-look">
        <h2 id="s-look" className="group-title">Apparence</h2>
        <div className="glass settings-card">
          <div className="segmented big" role="radiogroup" aria-label="Thème">
            {THEMES.map((t) => (
              <label key={t.key} className="seg">
                <input
                  type="radio"
                  name="theme"
                  checked={theme === t.key}
                  onChange={() => chooseTheme(t.key)}
                />
                <span>
                  <Icon name={t.icon} size={17} /> {t.label}
                </span>
              </label>
            ))}
          </div>
          <PanelOpacity />
          <FirstNameField />
        </div>
      </section>

      <SyncSection />

      <AssistantSettings />

      {!install.installed && (install.canPrompt || install.needsManualSteps) && (
        <section className="settings-group" aria-labelledby="s-app">
          <h2 id="s-app" className="group-title">Application</h2>
          <div className="glass settings-card list">
            <button
              type="button"
              className="setting"
              onClick={async () => {
                if (install.canPrompt) {
                  if (await install.prompt()) toast({ message: 'Appli installée' });
                } else setIosHelp(true);
              }}
            >
              <span className="sq sm" style={{ background: 'linear-gradient(145deg,#8b93ff,#7c3aed)' }}>
                <Icon name="download" size={17} />
              </span>
              <span className="setting-main">
                <span className="setting-title">Installer l’appli</span>
                <span className="setting-sub">Icône sur l’écran d’accueil, plein écran, hors ligne</span>
              </span>
              <Icon name="chev" size={18} className="muted" />
            </button>
          </div>
        </section>
      )}

      <section className="settings-group" aria-labelledby="s-alerts">
        <h2 id="s-alerts" className="group-title">Alertes et calendrier</h2>
        <div className="glass settings-card list">
          <div className="setting static">
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#fbbf24,#d97706)' }}>
              <Icon name="gift" size={17} />
            </span>
            <label className="setting-main" htmlFor="d-trial">
              <span className="setting-title">Fin d’essai gratuit</span>
              <span className="setting-sub">Prévenir à l’avance</span>
            </label>
            <select id="d-trial" className="input compact" value={delays.trialDays} onChange={(e) => setDelay('trialDays', Number(e.target.value))}>
              {[1, 2, 3, 5, 7, 14].map((n) => (
                <option key={n} value={n}>{n === 1 ? '1 jour' : `${n} jours`}</option>
              ))}
            </select>
          </div>
          <div className="setting static">
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#818cf8,#6366f1)' }}>
              <Icon name="repeat" size={17} />
            </span>
            <label className="setting-main" htmlFor="d-renew">
              <span className="setting-title">Renouvellement annuel</span>
              <span className="setting-sub">Prévenir à l’avance</span>
            </label>
            <select id="d-renew" className="input compact" value={delays.renewalDays} onChange={(e) => setDelay('renewalDays', Number(e.target.value))}>
              {[3, 7, 14, 21, 30, 45, 60].map((n) => (
                <option key={n} value={n}>{`${n} jours`}</option>
              ))}
            </select>
          </div>
          <button type="button" className="setting" onClick={onExportCalendar}>
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#34d399,#059669)' }}>
              <Icon name="cal" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">Ajouter à mon calendrier</span>
              <span className="setting-sub">Fichier .ics avec les prélèvements et de vrais rappels</span>
            </span>
            <Icon name="chev" size={18} className="muted" />
          </button>
        </div>
      </section>

      <section className="settings-group" aria-labelledby="s-cats">
        <h2 id="s-cats" className="group-title">Organisation</h2>
        <div className="glass settings-card list">
          <button type="button" className="setting" onClick={() => setCatsOpen(true)}>
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#f472b6,#db2777)' }}>
              <Icon name="tag" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">Catégories</span>
              <span className="setting-sub">{plural(categories.length, 'catégorie', 'catégories')} · noms et couleurs</span>
            </span>
            <Icon name="chev" size={18} className="muted" />
          </button>
        </div>
      </section>

      <section className="settings-group" aria-labelledby="s-data">
        <h2 id="s-data" className="group-title">Sauvegarde et import</h2>
        <div className="glass settings-card list">
          <button type="button" className="setting" onClick={() => void exportAs('json')}>
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#818cf8,#6366f1)' }}>
              <Icon name="download" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">Exporter une sauvegarde</span>
              <span className="setting-sub">{backupLabel(settings.lastBackupAt)} · JSON</span>
            </span>
            <Icon name="chev" size={18} className="muted" />
          </button>
          <button type="button" className="setting" onClick={() => void exportAs('csv')}>
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#34d399,#059669)' }}>
              <Icon name="download" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">Exporter pour Excel</span>
              <span className="setting-sub">CSV, s’ouvre directement dans un tableur</span>
            </span>
            <Icon name="chev" size={18} className="muted" />
          </button>
          <button type="button" className="setting" onClick={() => fileRef.current?.click()}>
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#60a5fa,#2563eb)' }}>
              <Icon name="upload" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">Importer un fichier</span>
              <span className="setting-sub">Sauvegarde JSON ou tableau CSV</span>
            </span>
            <Icon name="chev" size={18} className="muted" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            hidden
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="s-store">
        <h2 id="s-store" className="group-title">Stockage</h2>
        <div className="glass settings-card list">
          <div className="setting static">
            <span className="sq sm" style={{ background: 'linear-gradient(145deg,#fbbf24,#d97706)' }}>
              <Icon name="shield" size={17} />
            </span>
            <span className="setting-main">
              <span className="setting-title">{persisted ? 'Stockage protégé' : 'Stockage non protégé'}</span>
              <span className="setting-sub">
                {persisted
                  ? 'Le navigateur ne supprimera pas tes données.'
                  : 'Le navigateur peut effacer les données d’un site peu visité. Exporte régulièrement.'}
              </span>
            </span>
            {!persisted && persisted !== null && (
              <button type="button" className="btn small" onClick={() => void askPersist()}>
                Protéger
              </button>
            )}
          </div>
          {sampleCount > 0 && (
            <button type="button" className="setting" onClick={() => void removeSamples()}>
              <span className="sq sm" style={{ background: 'linear-gradient(145deg,#a78bfa,#7c3aed)' }}>
                <Icon name="sparkles" size={17} />
              </span>
              <span className="setting-main">
                <span className="setting-title">Retirer les exemples</span>
                <span className="setting-sub">{plural(sampleCount, 'abonnement d’exemple', 'abonnements d’exemple')}</span>
              </span>
            </button>
          )}
          {subs.length > 0 && (
            <button type="button" className="setting" onClick={() => setConfirmWipe(true)}>
              <span className="sq sm" style={{ background: 'linear-gradient(145deg,#fb7185,#e11d48)' }}>
                <Icon name="trash" size={17} />
              </span>
              <span className="setting-main">
                <span className="setting-title danger-text">Tout effacer</span>
                <span className="setting-sub">Supprime tous les abonnements de cet appareil</span>
              </span>
            </button>
          )}
        </div>
      </section>

      <p className="about">Abonnements · aucune donnée ne quitte ton appareil.</p>

      <Sheet open={iosHelp} onClose={() => setIosHelp(false)} title="Installer sur iPhone ou iPad">
        <ol className="steps">
          <li><span className="step-n">1</span><span>Ouvre cette page dans <b>Safari</b>.</span></li>
          <li><span className="step-n">2</span><span>Touche le bouton <b>Partager</b> <Icon name="upload" size={16} /></span></li>
          <li><span className="step-n">3</span><span>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</span></li>
        </ol>
        <p className="field-hint">Installée, l’appli s’ouvre en plein écran, fonctionne hors ligne, et iOS conserve tes données durablement.</p>
      </Sheet>

      <CategoriesSheet open={catsOpen} onClose={() => setCatsOpen(false)} categories={categories} subs={subs} />

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Importer"
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setPending(null)}>Annuler</button>
            <button type="button" className={`btn ${mode === 'replace' ? 'danger' : 'primary'}`} disabled={!pending?.subscriptions.length} onClick={() => void applyImport()}>
              {mode === 'replace' ? 'Remplacer' : 'Importer'}
            </button>
          </>
        }
      >
        {pending && (
          <div className="import">
            <p className="import-file">{pending.filename}</p>
            <ul className="import-stats">
              <li><b className="num">{pending.subscriptions.length}</b> {pending.subscriptions.length > 1 ? 'abonnements prêts' : 'abonnement prêt'}</li>
              {pending.categories.length > 0 && <li><b className="num">{pending.categories.length}</b> catégorie{pending.categories.length > 1 ? 's' : ''}</li>}
              {pending.issues.length > 0 && <li className="warn-text"><b className="num">{pending.issues.length}</b> ligne{pending.issues.length > 1 ? 's' : ''} ignorée{pending.issues.length > 1 ? 's' : ''}</li>}
            </ul>
            {pending.issues.length > 0 && (
              <details className="issues">
                <summary>Voir les lignes ignorées</summary>
                <ul>
                  {pending.issues.slice(0, 20).map((i) => (
                    <li key={`${i.row}-${i.message}`}>Ligne {i.row} : {i.message}</li>
                  ))}
                </ul>
              </details>
            )}
            {subs.length > 0 && (
              <fieldset className="field">
                <legend className="field-label">Que faire de tes {subs.length} abonnements actuels ?</legend>
                <div className="option-list">
                  <label className="option">
                    <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                    <span>
                      <b>Les garder</b>
                      <small>Les nouveaux sont ajoutés, ceux déjà présents mis à jour.</small>
                    </span>
                    <Icon name="check" size={18} className="option-check" />
                  </label>
                  <label className="option">
                    <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                    <span>
                      <b>Tout remplacer</b>
                      <small>Tes abonnements actuels sont effacés.</small>
                    </span>
                    <Icon name="check" size={18} className="option-check" />
                  </label>
                </div>
              </fieldset>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={confirmWipe} onClose={() => setConfirmWipe(false)} title="Tout effacer ?"
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setConfirmWipe(false)}>Annuler</button>
            <button type="button" className="btn danger" onClick={() => void wipe()}>Effacer</button>
          </>
        }
      >
        <p className="sheet-text">
          Tes {subs.length} abonnements seront supprimés de cet appareil. Pense à exporter une sauvegarde avant.
        </p>
      </Sheet>
    </div>
  );
}
