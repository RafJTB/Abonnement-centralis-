import { useState } from 'react';
import {
  CLAUDE_MODELS,
  DEFAULT_MODELS,
  isAiReady,
  loadAiSettings,
  providerName,
  saveAiSettings,
  type AiMode,
  type AiProvider,
  type AiSettings,
} from '../../assistant/aiSettings';
import { askExternalAi } from '../../assistant/externalAi';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';

const PROVIDERS: { key: AiProvider; label: string }[] = [
  { key: 'none', label: 'Local' },
  { key: 'claude', label: 'Claude' },
  { key: 'gemini', label: 'Gemini' },
];

/** Réglages de l'assistant : 100 % local par défaut, IA externe en option avec ta propre clé. */
export function AssistantSettings() {
  const toast = useToast();
  const [s, setS] = useState<AiSettings>(loadAiSettings);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);

  const update = (patch: Partial<AiSettings>) => {
    const next = { ...s, ...patch };
    if (patch.provider && patch.provider !== s.provider) next.model = patch.provider === 'none' ? '' : DEFAULT_MODELS[patch.provider];
    setS(next);
    saveAiSettings(next);
  };

  const test = async () => {
    setTesting(true);
    try {
      await askExternalAi(s, [{ role: 'user', text: 'Réponds seulement « OK ».' }], 'Aucune donnée (test de connexion).', () => {});
      toast({ message: `${providerName(s.provider)} répond : connexion réussie` });
    } catch (e) {
      toast({ message: (e as Error).message, tone: 'error', duration: 7000 });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="settings-group" aria-labelledby="s-ai">
      <h2 id="s-ai" className="group-title">Assistant IA</h2>
      <div className="glass settings-card ai-card">
        <div className="segmented" role="radiogroup" aria-label="Moteur de l’assistant">
          {PROVIDERS.map((p) => (
            <label key={p.key} className="seg">
              <input type="radio" name="ai-provider" checked={s.provider === p.key} onChange={() => update({ provider: p.key })} />
              <span>{p.label}</span>
            </label>
          ))}
        </div>

        {s.provider === 'none' ? (
          <p className="setting-sub ai-note">
            L’assistant répond sur cet appareil, hors ligne, à partir de tes données : coûts, échéances, essais, économies,
            catégories. Rien n’est envoyé. Branche Claude ou Gemini pour les questions libres.
          </p>
        ) : (
          <div className="form ai-form">
            <div className="field">
              <label className="field-label" htmlFor="ai-key">
                Clé API {s.provider === 'claude' ? 'Anthropic' : 'Google AI Studio'}
              </label>
              <div className="input-affix">
                <input
                  id="ai-key"
                  className="input"
                  type={showKey ? 'text' : 'password'}
                  value={s.apiKey}
                  onChange={(e) => update({ apiKey: e.target.value })}
                  placeholder={s.provider === 'claude' ? 'sk-ant-…' : 'AIza…'}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="button" className="affix-btn" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? 'Masquer la clé' : 'Afficher la clé'}>
                  <Icon name={showKey ? 'x' : 'search'} size={16} />
                </button>
              </div>
              <span className="field-hint">
                Gardée uniquement sur cet appareil (jamais synchronisée).{' '}
                {s.provider === 'claude' ? 'Crée-la sur console.anthropic.com.' : 'Crée-la sur aistudio.google.com.'}
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ai-model">Modèle</label>
              {s.provider === 'claude' ? (
                <select id="ai-model" className="input" value={s.model || DEFAULT_MODELS.claude} onChange={(e) => update({ model: e.target.value })}>
                  {CLAUDE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input id="ai-model" className="input" value={s.model} onChange={(e) => update({ model: e.target.value })} placeholder={DEFAULT_MODELS.gemini} />
              )}
            </div>

            <fieldset className="field">
              <legend className="field-label">Quand l’utiliser</legend>
              <div className="option-list">
                {(
                  [
                    ['auto', 'Seulement si l’assistant local ne sait pas', 'Le moins de données envoyées, le moins cher.'],
                    ['always', 'Pour toutes les questions', 'Réponses plus naturelles, chaque question est envoyée.'],
                  ] as [AiMode, string, string][]
                ).map(([key, title, sub]) => (
                  <label key={key} className="option">
                    <input type="radio" name="ai-mode" checked={s.mode === key} onChange={() => update({ mode: key })} />
                    <span>
                      <b>{title}</b>
                      <small>{sub}</small>
                    </span>
                    <Icon name="check" size={18} className="option-check" />
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="notice small">
              <Icon name="info" size={16} />
              Quand {providerName(s.provider)} répond, ta question et un résumé de tes abonnements (noms, prix, dates, notes) lui sont
              envoyés.{s.provider === 'claude' ? ' Facturé à l’usage sur ton compte Anthropic.' : ' L’offre gratuite de Google peut utiliser ces données.'}
            </p>

            <button type="button" className="btn small" onClick={() => void test()} disabled={!isAiReady(s) || testing}>
              {testing ? 'Test en cours…' : 'Tester la connexion'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
