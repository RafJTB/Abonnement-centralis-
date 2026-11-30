import { describe, expect, it } from 'vitest';
import { answer, findSubscriptions } from '../src/assistant/localEngine';
import { DEFAULT_CATEGORIES } from '../src/domain/model';
import { sub } from './fixtures';

const today = '2026-11-30';
const subs = [
  sub({ id: 'n', name: 'Netflix', priceCents: 1349, anchorDate: '2026-12-05', categoryId: 'cat-streaming', cancelUrl: 'https://www.netflix.com/cancelplan' }),
  sub({ id: 'd', name: 'Disney+', priceCents: 999, anchorDate: '2026-12-02', trialEndDate: '2026-12-02', categoryId: 'cat-streaming' }),
  sub({ id: 'p', name: 'Amazon Prime', priceCents: 6990, period: { unit: 'year', every: 1 }, anchorDate: '2025-12-08', categoryId: 'cat-streaming' }),
  sub({ id: 's', name: 'Spotify', priceCents: 1112, anchorDate: '2026-12-01', categoryId: 'cat-musique' }),
  sub({ id: 'g', name: 'Salle de sport', priceCents: 2990, anchorDate: '2026-12-10', categoryId: 'cat-sport', status: 'paused', pausedAt: '2026-11-15' }),
];
const ctx = { subs, categories: DEFAULT_CATEGORIES, today };
const ask = (q: string, extra = {}) => answer(q, { ...ctx, ...extra });
const plain = (s: string) => s.replace(/[  ]/g, ' ').replace(/\*\*/g, '');

describe('assistant local', () => {
  it('coût total, mensuel et annuel', () => {
    const r = ask('Combien je paie par mois ?');
    expect(r.intent).toBe('totals');
    // 13,49 + 9,99 + 69,90/12 + 11,12 = 40,43 €/mois ; 485,10 €/an
    expect(plain(r.text)).toContain('40,43 € par mois');
    expect(plain(r.text)).toContain('485,10 € par an');
    expect(plain(r.text)).toContain('4 abonnements actifs');
    expect(plain(r.text)).toContain('9,99 € d’essais');
  });

  it('respecte la portée choisie (une catégorie)', () => {
    const r = ask('combien au total', { scopeCategoryId: 'cat-musique' });
    expect(plain(r.text)).toContain('11,12 € par mois en moyenne en Musique');
  });

  it('prochains prélèvements, avec une période', () => {
    expect(ask('prochains prélèvements').items?.map((i) => i.title)).toEqual(['Spotify', 'Disney+', 'Netflix', 'Amazon Prime']);
    const tomorrow = ask('qu’est-ce qui est prélevé demain ?');
    expect(tomorrow.items?.map((i) => i.title)).toEqual(['Spotify']);
    expect(ask('cette semaine').items?.map((i) => i.title)).toEqual(['Spotify', 'Disney+', 'Netflix']);
    expect(plain(ask('mois prochain').text)).toMatch(/en décembre/);
  });

  it('un abonnement précis, par son nom ou @mention', () => {
    const r = ask('Et Netflix ?');
    expect(r.intent).toBe('subscription');
    expect(plain(r.text)).toContain('13,49 €/mois');
    expect(plain(r.text)).toContain('5 décembre 2026');
    expect(ask('@Amazon Prime').intent).toBe('subscription');
    expect(plain(ask('prime').text)).toContain('5,83 € par mois en moyenne');
  });

  it('le plus cher et le moins cher (coût mensuel lissé)', () => {
    expect(ask('quel est mon abonnement le plus cher').items?.[0]?.title).toBe('Netflix');
    expect(ask('le moins cher').items?.[0]?.title).toBe('Amazon Prime');
  });

  it('essais gratuits', () => {
    const r = ask('mes essais gratuits');
    expect(r.items?.map((i) => i.title)).toEqual(['Disney+']);
    expect(plain(r.text)).toContain('dans 2 j');
  });

  it('pistes d’économies : essai à décider et doublons par catégorie', () => {
    const r = ask('Où économiser ?');
    expect(r.intent).toBe('savings');
    const titles = r.items?.map((i) => i.title) ?? [];
    expect(titles).toContain('Disney+');
    expect(titles).toContain('3 abonnements Streaming');
    expect(plain(r.text)).toContain('29,90 €'); // la pause fait déjà économiser
  });

  it('résilier : lien direct si connu', () => {
    const r = ask('comment résilier netflix');
    expect(r.actions?.find((a) => a.kind === 'link')).toMatchObject({ url: 'https://www.netflix.com/cancelplan' });
    expect(ask('comment résilier spotify').text).toMatch(/pas de lien/);
  });

  it('catégories : répartition et coût d’une catégorie', () => {
    expect(ask('répartition par catégorie').items?.[0]?.title).toBe('Streaming');
    expect(plain(ask('combien pour le streaming ?').text)).toContain('Streaming : 29,31 € par mois');
  });

  it('abonnements en pause', () => {
    const r = ask('lesquels sont en pause ?');
    expect(r.items?.map((i) => i.title)).toEqual(['Salle de sport']);
  });

  it('question non comprise : le dit, et propose des pistes', () => {
    const r = ask('quelle est la capitale du Pérou');
    expect(r.understood).toBe(false);
    expect(r.actions?.length).toBeGreaterThan(0);
  });

  it('repérage des noms : mot distinctif, accents, pas de faux positif', () => {
    expect(findSubscriptions('salle', subs).map((s) => s.id)).toEqual(['g']);
    expect(findSubscriptions('netflix et spotify', subs).map((s) => s.id).sort()).toEqual(['n', 's']);
    expect(findSubscriptions('combien je paie', subs)).toEqual([]);
  });
});
