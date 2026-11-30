/**
 * Assistant local : comprend les questions courantes sur les abonnements et y répond
 * avec les vrais calculs de l'appli. Aucun réseau, aucune donnée envoyée.
 *
 * Ce n'est pas un modèle de langage : il repère des intentions par mots-clés
 * (« combien », « prochain », « économiser »…) et des entités (nom d'abonnement,
 * catégorie, période). Quand il ne comprend pas, il le dit (`understood: false`),
 * et l'IA externe, si elle est configurée, prend le relais.
 */
import { computeAlerts } from '../domain/alerts';
import { annualCents, categoryBreakdown, chargesBetween, isInTrial, monthCharges, monthlyCents, recurringTotals } from '../domain/costs';
import { addDays, addMonthsClamped, diffDays, endOfMonth, startOfMonth, type ISODate } from '../domain/dates';
import { formatEuros, type Cents } from '../domain/money';
import { periodLabel, periodSuffix, type Category, type Subscription } from '../domain/model';
import { nextChargeDate } from '../domain/recurrence';
import { inDays, longDate, monthName, normalizeText, plural, relativeDay } from '../features/format';

export interface ReplyItem {
  subscriptionId?: string;
  title: string;
  subtitle?: string;
  amount?: string;
  color?: string;
}

export type ReplyAction =
  | { kind: 'open'; label: string; subscriptionId: string }
  | { kind: 'route'; label: string; route: 'abonnements' | 'agenda' | 'reglages' }
  | { kind: 'link'; label: string; url: string }
  | { kind: 'ask'; label: string; question: string };

export interface Reply {
  /** Texte court ; **gras** autorisé. */
  text: string;
  items?: ReplyItem[];
  actions?: ReplyAction[];
  understood: boolean;
  intent: string;
}

export interface AssistantContext {
  subs: Subscription[];
  categories: Category[];
  today: ISODate;
  /** Limiter les réponses à une catégorie (sélecteur « Sur … »). */
  scopeCategoryId?: string | null;
}

export const SUGGESTIONS = [
  'Combien je paie par mois ?',
  'Prochains prélèvements',
  'Où économiser ?',
  'Mes essais gratuits',
  'Le plus cher',
];

/* ------------------------------------------------------------------ */
/* Compréhension                                                       */
/* ------------------------------------------------------------------ */

const has = (q: string, ...patterns: RegExp[]) => patterns.some((p) => p.test(q));

/** Synonymes courants pour retrouver une catégorie dans une question. */
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  'cat-streaming': ['streaming', 'video', 'videos', 'series', 'serie', 'films', 'film', 'television', 'tele', 'tv'],
  'cat-musique': ['musique', 'music', 'audio', 'podcast'],
  'cat-logiciels': ['logiciel', 'logiciels', 'ia', 'appli', 'applis', 'application', 'applications', 'outils'],
  'cat-cloud': ['cloud', 'stockage', 'sauvegarde'],
  'cat-telecom': ['telephone', 'mobile', 'forfait', 'box', 'internet', 'fibre', 'telecom'],
  'cat-sport': ['sport', 'salle', 'sante', 'fitness', 'gym'],
  'cat-presse': ['presse', 'journal', 'journaux', 'lecture', 'livres', 'magazine'],
  'cat-jeux': ['jeux', 'jeu', 'gaming', 'console'],
  'cat-maison': ['maison', 'assurance', 'assurances', 'logement', 'energie'],
  'cat-alimentation': ['alimentation', 'courses', 'repas', 'nourriture', 'livraison'],
};

function words(q: string): string[] {
  return q.split(/[^a-z0-9+]+/).filter(Boolean);
}

/** Abonnements cités dans la question (nom complet, ou mot distinctif de 4 lettres et plus, ou @mention). */
export function findSubscriptions(q: string, subs: Subscription[]): Subscription[] {
  const qw = new Set(words(q));
  const scored = subs
    .map((s) => {
      const name = normalizeText(s.name).replace(/[^a-z0-9+ ]+/g, ' ').trim();
      if (!name) return { s, score: 0 };
      if (` ${q} `.includes(` ${name} `) || q.includes(`@${name.replace(/\s+/g, '')}`)) return { s, score: 3 };
      const nameWords = words(name).filter((w) => w.length >= 4);
      const hits = nameWords.filter((w) => qw.has(w)).length;
      return { s, score: hits ? 1 + hits / Math.max(nameWords.length, 1) : 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  const best = scored[0]!.score;
  return scored.filter((x) => x.score === best).map((x) => x.s);
}

export function findCategory(q: string, categories: Category[]): Category | undefined {
  const qw = new Set(words(q));
  for (const c of categories) {
    const name = normalizeText(c.name);
    if (q.includes(name)) return c;
    const syn = CATEGORY_SYNONYMS[c.id] ?? words(name).filter((w) => w.length >= 4);
    if (syn.some((w) => qw.has(w))) return c;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Briques de réponse                                                  */
/* ------------------------------------------------------------------ */

const eur = (c: Cents) => formatEuros(c);

function itemFor(s: Subscription, ctx: AssistantContext, subtitle?: string, amount?: string): ReplyItem {
  const cat = ctx.categories.find((c) => c.id === s.categoryId);
  return {
    subscriptionId: s.id,
    title: s.name,
    subtitle: subtitle ?? cat?.name,
    amount: amount ?? `${eur(s.priceCents)}${periodSuffix(s.period)}`,
    color: cat?.color,
  };
}

function scoped(ctx: AssistantContext): { subs: Subscription[]; label: string } {
  if (!ctx.scopeCategoryId) return { subs: ctx.subs, label: '' };
  const cat = ctx.categories.find((c) => c.id === ctx.scopeCategoryId);
  return { subs: ctx.subs.filter((s) => s.categoryId === ctx.scopeCategoryId), label: cat ? ` en ${cat.name}` : '' };
}

const active = (subs: Subscription[]) => subs.filter((s) => s.status === 'active');

/* ------------------------------------------------------------------ */
/* Intentions                                                          */
/* ------------------------------------------------------------------ */

function help(): Reply {
  return {
    intent: 'help',
    understood: true,
    text:
      'Je réponds à partir de tes abonnements, directement sur cet appareil. Par exemple : **combien tu paies**, **tes prochains prélèvements**, **où économiser**, **tes essais gratuits**, ou une question sur un abonnement précis (tape **@** pour le choisir).',
    actions: SUGGESTIONS.slice(0, 4).map((s) => ({ kind: 'ask' as const, label: s, question: s })),
  };
}

function totals(ctx: AssistantContext): Reply {
  const { subs, label } = scoped(ctx);
  const t = recurringTotals(subs, ctx.today);
  if (t.activeCount === 0) {
    return { intent: 'totals', understood: true, text: `Aucun abonnement actif${label} pour l’instant.` };
  }
  const trial = t.trialMonthlyCents ? `, dont **${eur(t.trialMonthlyCents)}** d’essais gratuits encore en cours` : '';
  return {
    intent: 'totals',
    understood: true,
    text: `Tu paies **${eur(t.monthlyCents)} par mois** en moyenne${label}, soit **${eur(t.annualCents)} par an**, pour ${plural(t.activeCount, 'abonnement actif', 'abonnements actifs')}${trial}.`,
    actions: [{ kind: 'ask', label: 'Répartition par catégorie', question: 'Répartition par catégorie' }],
  };
}

function thisMonth(ctx: AssistantContext): Reply {
  const { subs, label } = scoped(ctx);
  const m = monthCharges(subs, ctx.today);
  return {
    intent: 'month',
    understood: true,
    text: `En ${monthName(ctx.today)}${label} : **${eur(m.totalCents)}** au total, dont **${eur(m.paidCents)}** déjà prélevés et **${eur(m.upcomingCents)}** encore à venir.`,
    items: m.charges
      .filter((c) => c.date >= ctx.today)
      .slice(0, 5)
      .map((c) => itemFor(subs.find((s) => s.id === c.subscriptionId)!, ctx, relativeDay(c.date, ctx.today), eur(c.amountCents))),
  };
}

function upcoming(ctx: AssistantContext, q: string): Reply {
  const { subs, label } = scoped(ctx);
  let start = ctx.today;
  let end = addDays(ctx.today, 30);
  let when = 'sur les 30 prochains jours';
  if (has(q, /\baujourd ?hui\b/)) [end, when] = [ctx.today, 'aujourd’hui'];
  else if (has(q, /\bdemain\b/)) [start, end, when] = [addDays(ctx.today, 1), addDays(ctx.today, 1), 'demain'];
  else if (has(q, /semaine prochaine/)) [start, end, when] = [addDays(ctx.today, 7), addDays(ctx.today, 14), 'la semaine prochaine'];
  else if (has(q, /\bsemaine\b/)) [end, when] = [addDays(ctx.today, 7), 'dans les 7 prochains jours'];
  else if (has(q, /mois prochain/)) {
    const next = addMonthsClamped(startOfMonth(ctx.today), 1);
    [start, end, when] = [next, endOfMonth(next), `en ${monthName(next)}`];
  } else {
    const n = /dans (\d{1,3}) jours?/.exec(q) ?? /(\d{1,3}) (?:prochains? )?jours?/.exec(q);
    if (n) [end, when] = [addDays(ctx.today, Number(n[1])), `sur les ${n[1]} prochains jours`];
  }
  const charges = chargesBetween(subs, start, end);
  const total = charges.reduce((a, c) => a + c.amountCents, 0);
  if (!charges.length) {
    return { intent: 'upcoming', understood: true, text: `Aucun prélèvement prévu ${when}${label}.` };
  }
  return {
    intent: 'upcoming',
    understood: true,
    text: `${plural(charges.length, 'prélèvement', 'prélèvements')} ${when}${label}, pour **${eur(total)}** au total.`,
    items: charges
      .slice(0, 8)
      .map((c) => itemFor(subs.find((s) => s.id === c.subscriptionId)!, ctx, relativeDay(c.date, ctx.today), eur(c.amountCents))),
    actions: charges.length > 8 ? [{ kind: 'route', label: 'Voir l’agenda', route: 'agenda' }] : undefined,
  };
}

function ranking(ctx: AssistantContext, cheapest: boolean): Reply {
  const { subs, label } = scoped(ctx);
  const list = active(subs)
    .map((s) => ({ s, m: monthlyCents(s.priceCents, s.period) }))
    .sort((a, b) => (cheapest ? a.m - b.m : b.m - a.m))
    .slice(0, 3);
  if (!list.length) return { intent: 'ranking', understood: true, text: `Aucun abonnement actif${label}.` };
  const first = list[0]!;
  return {
    intent: 'ranking',
    understood: true,
    text: `${cheapest ? 'Le moins cher' : 'Le plus cher'}${label} : **${first.s.name}**, ${eur(first.m)} par mois en moyenne (${eur(annualCents(first.s.priceCents, first.s.period))} par an).`,
    items: list.map(({ s, m }) => itemFor(s, ctx, `${eur(s.priceCents)}${periodSuffix(s.period)}`, `${eur(m)}/mois`)),
  };
}

function categories(ctx: AssistantContext, cat?: Category): Reply {
  const shares = categoryBreakdown(ctx.subs, ctx.categories);
  if (cat) {
    const share = shares.find((s) => s.categoryId === cat.id);
    const subs = active(ctx.subs).filter((s) => s.categoryId === cat.id);
    if (!share || !subs.length) return { intent: 'category', understood: true, text: `Aucun abonnement actif en **${cat.name}**.` };
    return {
      intent: 'category',
      understood: true,
      text: `**${cat.name}** : ${eur(share.monthlyCents)} par mois (${Math.round(share.share * 100)} % du total), avec ${plural(subs.length, 'abonnement', 'abonnements')}.`,
      items: subs.map((s) => itemFor(s, ctx)),
    };
  }
  if (!shares.length) return { intent: 'category', understood: true, text: 'Aucun abonnement actif pour l’instant.' };
  return {
    intent: 'category',
    understood: true,
    text: `Ta plus grosse dépense est **${shares[0]!.name}** : ${eur(shares[0]!.monthlyCents)} par mois (${Math.round(shares[0]!.share * 100)} %).`,
    items: shares.slice(0, 6).map((s) => ({ title: s.name, subtitle: plural(s.count, 'abonnement', 'abonnements'), amount: `${eur(s.monthlyCents)}/mois`, color: s.color })),
  };
}

function trials(ctx: AssistantContext): Reply {
  const list = active(scoped(ctx).subs)
    .filter((s) => isInTrial(s, ctx.today) || (s.trialEndDate && s.trialEndDate === ctx.today))
    .sort((a, b) => (a.trialEndDate ?? '').localeCompare(b.trialEndDate ?? ''));
  if (!list.length) return { intent: 'trials', understood: true, text: 'Aucun essai gratuit en cours.' };
  const first = list[0]!;
  return {
    intent: 'trials',
    understood: true,
    text: `${plural(list.length, 'essai gratuit en cours', 'essais gratuits en cours')}. Le prochain à se terminer : **${first.name}**, ${inDays(first.trialEndDate!, ctx.today)} (puis ${eur(first.priceCents)}${periodSuffix(first.period)}).`,
    items: list.map((s) => itemFor(s, ctx, `Fin d’essai ${relativeDay(s.trialEndDate!, ctx.today).toLowerCase()}`, `${eur(s.priceCents)}${periodSuffix(s.period)}`)),
    actions: [{ kind: 'open', label: `Ouvrir ${first.name}`, subscriptionId: first.id }],
  };
}

/** Pistes d'économies, chiffrées. Ce sont des suggestions, pas des certitudes. */
function savings(ctx: AssistantContext): Reply {
  const subs = active(scoped(ctx).subs);
  const items: ReplyItem[] = [];
  let potential = 0;

  // 1. Essais qui deviennent payants bientôt
  for (const s of subs.filter((x) => isInTrial(x, ctx.today) && diffDays(ctx.today, x.trialEndDate!) <= 30)) {
    const m = monthlyCents(s.priceCents, s.period);
    potential += m;
    items.push(itemFor(s, ctx, `Essai : décide avant ${relativeDay(s.trialEndDate!, ctx.today).toLowerCase()}`, `${eur(m)}/mois`));
  }

  // 2. Plusieurs abonnements dans la même catégorie (ex. 3 plateformes de streaming)
  const byCat = new Map<string, Subscription[]>();
  for (const s of subs) byCat.set(s.categoryId, [...(byCat.get(s.categoryId) ?? []), s]);
  for (const [catId, list] of byCat) {
    if (list.length < 2 || catId === 'cat-autre') continue;
    const cat = ctx.categories.find((c) => c.id === catId);
    const cheapest = list.reduce((a, b) => (monthlyCents(a.priceCents, a.period) <= monthlyCents(b.priceCents, b.period) ? a : b));
    const m = monthlyCents(cheapest.priceCents, cheapest.period);
    items.push({
      title: `${list.length} abonnements ${cat?.name ?? ''}`.trim(),
      subtitle: `${list.map((s) => s.name).join(', ')} : en garder moins ?`,
      amount: `≈ ${eur(m)}/mois`,
      color: cat?.color,
    });
    potential += m;
  }

  // 3. Gros abonnements mensuels : l'annuel est souvent moins cher
  for (const s of subs.filter((x) => x.period.unit === 'month' && x.period.every === 1 && x.priceCents >= 1000 && !isInTrial(x, ctx.today))) {
    items.push(itemFor(s, ctx, 'Formule annuelle souvent ~15 % moins chère (à vérifier)', `${eur(annualCents(s.priceCents, s.period))}/an`));
  }

  const paused = ctx.subs.filter((s) => s.status === 'paused');
  const pausedSaving = paused.reduce((a, s) => a + monthlyCents(s.priceCents, s.period), 0);

  if (!items.length) {
    return {
      intent: 'savings',
      understood: true,
      text: `Rien d’évident à couper : pas d’essai qui se termine, pas de doublon par catégorie.${pausedSaving ? ` Tes pauses te font déjà économiser **${eur(pausedSaving)} par mois**.` : ''}`,
    };
  }
  return {
    intent: 'savings',
    understood: true,
    text: `Voici ${plural(items.length, 'piste', 'pistes')}. En agissant sur les essais et les doublons, tu pourrais économiser jusqu’à **${eur(potential)} par mois** (${eur(potential * 12)} par an).${pausedSaving ? ` Tes pauses t’économisent déjà ${eur(pausedSaving)} par mois.` : ''}`,
    items: items.slice(0, 8),
  };
}

function subscriptionInfo(s: Subscription, ctx: AssistantContext): Reply {
  const cat = ctx.categories.find((c) => c.id === s.categoryId);
  const next = nextChargeDate(s, ctx.today);
  const m = monthlyCents(s.priceCents, s.period);
  const parts = [`**${s.name}** : ${eur(s.priceCents)}${periodSuffix(s.period)} (${periodLabel(s.period).toLowerCase()})`];
  if (s.period.unit !== 'month' || s.period.every !== 1) parts.push(`soit ${eur(m)} par mois en moyenne`);
  parts.push(`${eur(annualCents(s.priceCents, s.period))} par an`);
  let text = parts.join(', ') + '.';
  if (s.status === 'paused') text += ' Il est **en pause** : il ne coûte rien en ce moment.';
  else if (s.status === 'cancelled') text += ' Il est **résilié**.';
  else if (next) text += ` Prochain prélèvement : **${longDate(next)}** (${inDays(next, ctx.today)}).`;
  if (isInTrial(s, ctx.today)) text += ` Essai gratuit jusqu’au ${longDate(s.trialEndDate!)}.`;
  const actions: ReplyAction[] = [{ kind: 'open', label: 'Ouvrir la fiche', subscriptionId: s.id }];
  if (s.cancelUrl) actions.push({ kind: 'link', label: 'Page de résiliation', url: s.cancelUrl });
  return { intent: 'subscription', understood: true, text, items: [itemFor(s, ctx, [cat?.name, s.paymentLabel].filter(Boolean).join(' · '))], actions };
}

function cancelHow(found: Subscription[], ctx: AssistantContext): Reply {
  if (found.length === 1) {
    const s = found[0]!;
    if (s.cancelUrl) {
      return {
        intent: 'cancel',
        understood: true,
        text: `Pour résilier **${s.name}**, passe par sa page de résiliation. Pense ensuite à le marquer « résilié » ici pour arrêter de le compter.`,
        actions: [
          { kind: 'link', label: 'Page de résiliation', url: s.cancelUrl },
          { kind: 'open', label: 'Ouvrir la fiche', subscriptionId: s.id },
        ],
      };
    }
    return {
      intent: 'cancel',
      understood: true,
      text: `Je n’ai pas de lien de résiliation pour **${s.name}**.${s.note ? ` Ta note dit : « ${s.note} ».` : ''} Ajoute-le dans sa fiche pour le retrouver ici la prochaine fois.`,
      actions: [{ kind: 'open', label: 'Ouvrir la fiche', subscriptionId: s.id }],
    };
  }
  const withUrl = active(ctx.subs).filter((s) => s.cancelUrl);
  return {
    intent: 'cancel',
    understood: true,
    text: withUrl.length ? 'Lequel veux-tu résilier ? J’ai un lien de résiliation pour :' : 'Lequel veux-tu résilier ? Cite son nom ou tape **@** pour le choisir.',
    items: withUrl.slice(0, 6).map((s) => itemFor(s, ctx)),
  };
}

function listBy(ctx: AssistantContext, status: 'paused' | 'cancelled' | 'active'): Reply {
  const list = scoped(ctx).subs.filter((s) => s.status === status);
  const label = status === 'paused' ? 'en pause' : status === 'cancelled' ? 'résilié' : 'actif';
  if (!list.length) return { intent: `list-${status}`, understood: true, text: `Aucun abonnement ${label}.` };
  const saving = status !== 'active' ? list.reduce((a, s) => a + monthlyCents(s.priceCents, s.period), 0) : 0;
  return {
    intent: `list-${status}`,
    understood: true,
    text: `${plural(list.length, `abonnement ${label}`, `abonnements ${label}s`)}${saving ? ` : **${eur(saving)} par mois** que tu ne paies plus` : ''}.`,
    items: list.slice(0, 10).map((s) => itemFor(s, ctx)),
    actions: list.length > 10 ? [{ kind: 'route', label: 'Voir la liste', route: 'abonnements' }] : undefined,
  };
}

function alertsReply(ctx: AssistantContext): Reply {
  const alerts = computeAlerts(ctx.subs, ctx.today, { trialDays: 7, renewalDays: 30 });
  if (!alerts.length) return { intent: 'alerts', understood: true, text: 'Rien à surveiller : aucune fin d’essai ni renouvellement annuel dans les semaines qui viennent.' };
  return {
    intent: 'alerts',
    understood: true,
    text: `${plural(alerts.length, 'point à surveiller', 'points à surveiller')} :`,
    items: alerts.map((a) => ({
      subscriptionId: a.subscriptionId,
      title: a.kind === 'trial-end' ? `Fin de l’essai ${a.name}` : `Renouvellement ${a.name}`,
      subtitle: `${longDate(a.date)} · ${inDays(a.date, ctx.today)}`,
      amount: eur(a.amountCents),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Aiguillage                                                          */
/* ------------------------------------------------------------------ */

export function answer(question: string, ctx: AssistantContext): Reply {
  const q = normalizeText(question).replace(/[’']/g, ' ').replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!q) return help();

  const found = findSubscriptions(q, ctx.subs);
  const cat = findCategory(q, ctx.categories);

  if (has(q, /^(aide|help|\?)$/, /que (sais|peux) tu/, /tu sais faire/, /exemples?/)) return help();
  if (has(q, /resili|desabonn|desinscri|comment (annuler|arreter|stopper)/)) return cancelHow(found, ctx);
  if (has(q, /econom|reduire|moins depenser|optimis|trop cher|depense trop|faire baisser|couper/)) return savings(ctx);
  if (has(q, /essai|gratuit|trial/)) return trials(ctx);
  if (has(q, /alerte|surveiller|attention|renouvel/)) return alertsReply(ctx);
  if (has(q, /en pause|mis en pause|pauses?\b/) && !found.length) return listBy(ctx, 'paused');
  if (has(q, /resilies?\b|annules?\b|termines?\b/) && !found.length) return listBy(ctx, 'cancelled');

  if (found.length === 1) return subscriptionInfo(found[0]!, ctx);
  if (found.length > 1) {
    return {
      intent: 'disambiguate',
      understood: true,
      text: 'Tu parles duquel ?',
      items: found.slice(0, 5).map((s) => itemFor(s, ctx)),
      actions: found.slice(0, 4).map((s) => ({ kind: 'ask' as const, label: s.name, question: `@${s.name}` })),
    };
  }

  if (has(q, /prochain|a venir|bientot|semaine|demain|aujourd|mois prochain|quand|agenda|calendrier|dans \d+ jours?/)) return upcoming(ctx, q);
  if (has(q, /plus cher|coute le plus|plus gros|plus grosse|top|classement/)) return ranking(ctx, false);
  if (has(q, /moins cher|coute le moins|plus petit/)) return ranking(ctx, true);
  if (cat && has(q, /combien|cout|depense|total|paie|prix/)) return categories(ctx, cat);
  if (has(q, /categorie|repartition|reparti|par type/) || cat) return categories(ctx, cat);
  if (has(q, /ce mois|deja preleve|preleve|deja paye/)) return thisMonth(ctx);
  if (has(q, /combien d abonnements|liste|tous mes|quels abonnements|mes abonnements/)) return listBy(ctx, 'active');
  if (has(q, /combien|total|cout|depense|budget|par mois|par an|annuel|mensuel|paie|payer|facture/)) return totals(ctx);

  return {
    intent: 'unknown',
    understood: false,
    text: 'Je n’ai pas compris cette question. Je sais répondre sur tes coûts, tes prochains prélèvements, tes essais, tes catégories ou un abonnement précis.',
    actions: SUGGESTIONS.slice(0, 4).map((s) => ({ kind: 'ask' as const, label: s, question: s })),
  };
}
