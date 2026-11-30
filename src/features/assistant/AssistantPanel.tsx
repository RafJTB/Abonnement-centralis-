import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react';
import { isAiReady, loadAiSettings, providerName, subscribeAiSettings } from '../../assistant/aiSettings';
import { ask, clearConversation, useConversation } from '../../assistant/conversation';
import { SUGGESTIONS, type Reply, type ReplyAction } from '../../assistant/localEngine';
import type { ISODate } from '../../domain/dates';
import type { Category, Subscription } from '../../domain/model';
import { markColor } from '../../domain/palette';
import type { Route } from '../../hooks/useRoute';
import { useResolvedTheme } from '../../hooks/useTheme';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { normalizeText } from '../format';

interface Props {
  subs: Subscription[];
  categories: Category[];
  today: ISODate;
  onOpenSub: (id: string) => void;
  onNavigate: (r: Route) => void;
  /** Ouvre les réglages de l'assistant (IA externe). */
  onSettings: () => void;
}

/** **gras** → <strong>, le reste en texte brut (aucun HTML injecté). */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

/** Texte de l'IA externe : paragraphes et listes simples, sans HTML. */
function AiText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={i} className="ai-list">
              {lines.map((l, j) => (
                <li key={j}>
                  <RichText text={l.replace(/^\s*([-*•]|\d+\.)\s+/, '')} />
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i}>
            <RichText text={b} />
          </p>
        );
      })}
    </>
  );
}

const useAiSettings = () => useSyncExternalStore(subscribeAiSettings, loadAiSettingsCached);
let cache = loadAiSettings();
subscribeAiSettings(() => (cache = loadAiSettings()));
function loadAiSettingsCached() {
  return cache;
}

export function AssistantPanel({ subs, categories, today, onOpenSub, onNavigate, onSettings }: Props) {
  const conversation = useConversation();
  const ai = useAiSettings();
  const theme = useResolvedTheme();
  const [input, setInput] = useState('');
  const [scope, setScope] = useState<string>('all');
  const [mention, setMention] = useState<{ query: string; index: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = conversation.some((m) => m.pending);
  const aiOn = isAiReady(ai);

  const ctx = { subs, categories, today, scopeCategoryId: scope === 'all' ? null : scope };
  const usedCategories = categories.filter((c) => subs.some((s) => s.categoryId === c.id));

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [conversation]);

  const send = (q: string) => {
    if (!q.trim() || busy) return;
    setInput('');
    setMention(null);
    void ask(q, ctx);
  };

  // @mention : choisir un abonnement
  const mentionResults = useMemo(() => {
    if (!mention) return [];
    const q = normalizeText(mention.query);
    return subs.filter((s) => normalizeText(s.name).includes(q)).slice(0, 6);
  }, [mention, subs]);

  const onChange = (value: string) => {
    setInput(value);
    const m = /@([^@]*)$/.exec(value);
    setMention(m ? { query: m[1] ?? '', index: 0 } : null);
  };

  const pickMention = (s: Subscription) => {
    setInput((v) => v.replace(/@([^@]*)$/, `@${s.name} `));
    setMention(null);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (mention && mentionResults.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        setMention({ ...mention, index: (mention.index + d + mentionResults.length) % mentionResults.length });
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pickMention(mentionResults[mention.index]!);
        return;
      }
      if (e.key === 'Escape') {
        setMention(null);
        return;
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      send(input);
    }
  };

  const runAction = (a: ReplyAction) => {
    if (a.kind === 'open') onOpenSub(a.subscriptionId);
    else if (a.kind === 'route') onNavigate(a.route);
    else if (a.kind === 'link') window.open(a.url, '_blank', 'noopener,noreferrer');
    else send(a.question);
  };

  const renderReply = (reply: Reply) => (
    <>
      {reply.items && reply.items.length > 0 && (
        <ul className="chat-items">
          {reply.items.map((it, i) => (
            <li key={`${it.title}-${i}`}>
              {it.subscriptionId ? (
                <button type="button" className="chat-item" onClick={() => onOpenSub(it.subscriptionId!)}>
                  <Avatar name={it.title} color={it.color ?? '#8a8fa3'} size={28} />
                  <span className="chat-item-main">
                    <span className="chat-item-title">{it.title}</span>
                    {it.subtitle && <span className="chat-item-sub">{it.subtitle}</span>}
                  </span>
                  {it.amount && <span className="chat-item-amount num">{it.amount}</span>}
                </button>
              ) : (
                <div className="chat-item">
                  <i className="swatch" style={{ background: markColor(it.color ?? '#8a8fa3', theme) }} />
                  <span className="chat-item-main">
                    <span className="chat-item-title">{it.title}</span>
                    {it.subtitle && <span className="chat-item-sub">{it.subtitle}</span>}
                  </span>
                  {it.amount && <span className="chat-item-amount num">{it.amount}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {reply.actions && reply.actions.length > 0 && (
        <div className="chat-chips">
          {reply.actions.map((a, i) => (
            <button key={i} type="button" className="chat-chip" onClick={() => runAction(a)}>
              {a.kind === 'link' && <Icon name="link" size={13} />} {a.label}
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <section className="assistant glass" aria-labelledby="assistant-title" style={{ '--c': '#ec4899' } as CSSProperties}>
      <header className="assistant-head">
        <span className="assistant-mark" aria-hidden="true">
          <Icon name="sparkles" size={22} />
        </span>
        <h2 id="assistant-title">Assistant</h2>
        <span className={`assistant-badge ${aiOn ? 'ai' : ''}`} title={aiOn ? `IA : ${providerName(ai.provider)}` : 'Répond sur cet appareil, hors ligne'}>
          {aiOn ? (ai.provider === 'claude' ? 'Claude' : 'Gemini') : 'Local'}
        </span>
        {conversation.length > 0 && (
          <button type="button" className="icon-btn ghost small-btn" onClick={clearConversation} aria-label="Effacer la conversation">
            <Icon name="trash" size={16} />
          </button>
        )}
      </header>

      <div className="assistant-body" ref={listRef} aria-live="polite">
        <div className="assistant-intro">
          <div className="chat-row">
            <span className="chat-avatar" aria-hidden="true">
              <Icon name="sparkles" size={18} />
            </span>
            <div className="chat-hello">
              <p>
                Pose une question sur tes abonnements : je calcule à partir de tes données, sans rien envoyer.
                {aiOn ? ` Pour les questions libres, je passe la main à ${providerName(ai.provider)}.` : ''}
              </p>
              <div className="chat-chips" role="group" aria-label="Suggestions">
                {SUGGESTIONS.map((q) => (
                  <button key={q} type="button" className="chat-chip" onClick={() => send(q)} disabled={busy}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        {conversation.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="chat-row user">
                <p className="chat-bubble user">{m.text}</p>
              </div>
            ) : (
              <div key={m.id} className="chat-row">
                <span className="chat-avatar" aria-hidden="true">
                  <Icon name="sparkles" size={16} />
                </span>
                <div className="chat-bubble bot">
                  {m.pending && !m.text ? (
                    <span className="typing" aria-label="L’assistant réfléchit">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : m.source === 'local' || !m.source ? (
                    <p>
                      <RichText text={m.text} />
                    </p>
                  ) : (
                    <AiText text={m.text} />
                  )}
                  {m.reply && renderReply(m.reply)}
                  {m.error && <p className="chat-error">{m.error} Réponse locale ci-dessus.</p>}
                  {m.source && m.source !== 'local' && !m.pending && (
                    <p className="chat-source">Réponse de {providerName(m.source)}</p>
                  )}
                </div>
              </div>
            ),
          )}
      </div>

      <footer className="assistant-foot">
        <div className="assistant-tools">
          <label className="scope">
            <Icon name="cal" size={14} />
            <span className="sr-only">Portée des questions</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="all">Sur tous les abonnements</option>
              {usedCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  Sur {c.name}
                </option>
              ))}
            </select>
          </label>
          {!aiOn && (
            <button type="button" className="link small" onClick={onSettings}>
              Brancher une IA
            </button>
          )}
        </div>
        <div className="ask">
          {mention && mentionResults.length > 0 && (
            <ul id="mention-list" className="mention-list" role="listbox" aria-label="Choisir un abonnement">
              {mentionResults.map((s, i) => (
                <li
                  key={s.id}
                  id={`mention-${s.id}`}
                  role="option"
                  aria-selected={i === mention.index}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickMention(s)}
                >
                  <Avatar name={s.name} color={categories.find((c) => c.id === s.categoryId)?.color ?? '#8a8fa3'} size={24} />
                  {s.name}
                </li>
              ))}
            </ul>
          )}
          <label className="sr-only" htmlFor="assistant-input">Question pour l’assistant</label>
          <input
            id="assistant-input"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={!!mention && mentionResults.length > 0}
            aria-controls={mention && mentionResults.length > 0 ? 'mention-list' : undefined}
            aria-activedescendant={mention && mentionResults[mention.index] ? `mention-${mentionResults[mention.index]!.id}` : undefined}
            ref={inputRef}
            value={input}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Pose ta question, ou tape @"
            autoComplete="off"
            enterKeyHint="send"
          />
          <button type="button" className="ask-send" onClick={() => send(input)} disabled={!input.trim() || busy} aria-label="Envoyer">
            <Icon name="send" size={18} />
          </button>
        </div>
      </footer>
    </section>
  );
}
