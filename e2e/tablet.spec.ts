import { expect, test } from '@playwright/test';
import { loadSamples } from './helpers';

// Formats d'iPad, portrait et paysage : aucun texte ne doit sortir de son bloc ni de l'écran
for (const [w, h] of [[768, 1024], [820, 1180], [1024, 768], [1180, 820], [1366, 1024]] as const) {
  test(`iPad ${w}×${h} : rien ne déborde`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'formats tablette');
    await page.setViewportSize({ width: w, height: h });
    await loadSamples(page);
    for (const route of ['accueil', 'abonnements', 'agenda', 'courses', 'reglages']) {
      await page.goto(`/#/${route}`);
      await page.waitForTimeout(400);
      const issues = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const out: string[] = [];
        const name = (e: Element) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} « ${(e.textContent ?? '').trim().slice(0, 25)} »`;
        if (document.documentElement.scrollWidth > vw + 1) out.push('la page défile sur le côté');
        for (const e of document.querySelectorAll('.workspace *')) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || e.closest('.hero-art, .topsearch-results')) continue;
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (r.right > vw + 1) out.push(`hors écran : ${name(e)}`);
          const card = e.parentElement?.closest('.glass');
          if (card) {
            const c = card.getBoundingClientRect();
            if (r.right > c.right + 1 || r.left < c.left - 1) out.push(`sort de son bloc : ${name(e)}`);
          }
        }
        return [...new Set(out)].slice(0, 10);
      });
      expect(issues, `${route} : ${issues.join(' | ')}`).toEqual([]);
    }
  });
}

// La lumière doit passer exactement sur l'anneau du logo, même réduit (tablette, portable)
for (const w of [1920, 1180, 820]) {
  test(`en-tête ${w} px : la lumière suit l'anneau du logo`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'logo masqué sur téléphone');
    await page.setViewportSize({ width: w, height: 900 });
    await loadSamples(page);
    await expect(page.locator('.hero-trail')).toHaveCount(2);
    const worst = await page.evaluate(() => {
      const art = document.querySelector('.hero-art')!.getBoundingClientRect();
      const trail = document.querySelector<SVGPathElement>('.hero-trail path')!;
      const em = document.querySelector('.hero-emblem')!.getBoundingClientRect();
      const s = em.width / 260;
      const L = trail.getTotalLength();
      const pts = Array.from({ length: 1501 }, (_, i) => {
        const p = trail.getPointAtLength((L * i) / 1500);
        return { x: art.left + p.x, y: art.top + p.y };
      });
      // Anneau affiché : ellipse 124 × 45 (repère 260 × 150) tournée de −20°, à l'échelle du logo
      const a = (-20 * Math.PI) / 180;
      let max = 0;
      for (let k = 0; k < 72; k++) {
        const t = (k / 72) * Math.PI * 2;
        const dx = 124 * Math.cos(t);
        const dy = 45 * Math.sin(t);
        const x = em.left + (130 + dx * Math.cos(a) - dy * Math.sin(a)) * s;
        const y = em.top + (75 + dx * Math.sin(a) + dy * Math.cos(a)) * s;
        max = Math.max(max, Math.min(...pts.map((p) => Math.hypot(p.x - x, p.y - y))));
      }
      return { n: 72, max };
    });
    expect(worst.max).toBeLessThan(3); // tout l'anneau est parcouru, à moins de 3 px de son trait
  });
}
