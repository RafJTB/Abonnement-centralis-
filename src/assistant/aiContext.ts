/**
 * Contexte envoyé à l'IA externe : un résumé compact et factuel des abonnements.
 * Pas de numéro de carte (l'appli n'en stocke jamais), seulement ce qui sert à répondre.
 */
import { monthCharges, monthlyCents, recurringTotals, upcomingCharges } from '../domain/costs';
import type { ISODate } from '../domain/dates';
import { formatEuros } from '../domain/money';
import { periodLabel, type Category, type Subscription } from '../domain/model';
import { nextChargeDate } from '../domain/recurrence';

export const SYSTEM_PROMPT = `Tu es l'assistant de l'application « Abonnements », qui aide une personne à suivre ses abonnements et ce qu'elle paie chaque mois.

Réponds en français, en tutoyant, de façon directe et concise (quelques phrases ou une courte liste). Appuie-toi uniquement sur les données fournies : si une information manque, dis-le simplement plutôt que de l'inventer. Les montants sont en euros ; le « coût mensuel lissé » ramène chaque abonnement à un mois moyen (un annuel est divisé par 12). Quand tu proposes des économies, distingue ce qui est certain (calculé depuis les données) de ce qui est une hypothèse (par exemple un tarif annuel supposé moins cher). Tu peux utiliser **gras** pour les chiffres clés ; pas de tableaux.`;

const eur = (c: number) => formatEuros(c).replace(/ | /g, ' ');

export function buildDataContext(subs: Subscription[], categories: Category[], today: ISODate): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const totals = recurringTotals(subs, today);
  const month = monthCharges(subs, today);
  const upcoming = upcomingCharges(subs, today, 30);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const lines = subs.map((s) => {
    const next = nextChargeDate(s, today);
    return [
      `- ${s.name}`,
      `${eur(s.priceCents)} (${periodLabel(s.period).toLowerCase()})`,
      `coût mensuel lissé ${eur(monthlyCents(s.priceCents, s.period))}`,
      `catégorie ${cat.get(s.categoryId) ?? 'inconnue'}`,
      `statut ${s.status === 'active' ? 'actif' : s.status === 'paused' ? 'en pause' : 'résilié'}`,
      next ? `prochain prélèvement ${next}` : null,
      s.trialEndDate && s.trialEndDate >= today ? `essai gratuit jusqu'au ${s.trialEndDate}` : null,
      s.paymentLabel ? `paiement ${s.paymentLabel}` : null,
      s.cancelUrl ? `résiliation ${s.cancelUrl}` : null,
      s.note ? `note « ${s.note.slice(0, 200)} »` : null,
    ]
      .filter(Boolean)
      .join(' ; ');
  });
  return [
    `Date du jour : ${today}.`,
    `Totaux (abonnements actifs) : ${eur(totals.monthlyCents)} par mois lissé, ${eur(totals.annualCents)} par an, ${totals.activeCount} actifs, dont ${eur(totals.trialMonthlyCents)} par mois en essai gratuit.`,
    `Mois en cours : ${eur(month.totalCents)} prélevés au total, ${eur(month.paidCents)} déjà passés, ${eur(month.upcomingCents)} à venir.`,
    `30 prochains jours : ${upcoming.map((c) => `${c.date} ${byId.get(c.subscriptionId)?.name} ${eur(c.amountCents)}`).join(' ; ') || 'aucun prélèvement'}.`,
    `Abonnements (${subs.length}) :`,
    ...lines,
  ].join('\n');
}
