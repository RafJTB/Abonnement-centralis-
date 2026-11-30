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
