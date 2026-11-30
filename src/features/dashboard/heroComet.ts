/**
 * Une seule lumière blanche parcourt tous les traits de l'en-tête :
 * la courbe jusqu'à l'anneau du logo, un tour complet de l'anneau, puis la fin de la courbe.
 * Le point de relais (croisement courbe / anneau) est calculé à la taille réelle de l'écran.
 */

const CURVE_DASH = 7; // longueur de la lumière sur la courbe (sur 100)
const ORBIT_DASH = 9; // longueur de la lumière sur l'anneau (sur 100)
const TRAVEL_MS = 6000; // durée du trajet complet
const PAUSE_MS = 1200; // pause avant de recommencer

type Pt = { x: number; y: number };

/** Points de la courbe ou de l'anneau, en coordonnées écran. */
function sample(path: SVGPathElement, n: number): Pt[] | null {
  const ctm = path.getScreenCTM();
  if (!ctm) return null;
  const len = path.getTotalLength();
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const p = path.getPointAtLength((len * i) / n).matrixTransform(ctm);
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

function lengthOf(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return l;
}

export function startHeroComet(art: HTMLElement): () => void {
  const curve = art.querySelector<SVGPathElement>('.hero-comet');
  const orbits = [...art.querySelectorAll<SVGPathElement>('.hero-orbit-comet path')];
  if (!curve || typeof curve.animate !== 'function') return () => {};
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  const N = 240;
  const c = sample(curve, N);
  if (!c) return () => {};
  const curveLen = lengthOf(c);

  // Premier croisement de la courbe avec l'anneau (si l'anneau est affiché)
  const o = orbits[0] && orbits[0].getBoundingClientRect().width > 0 ? sample(orbits[0], N) : null;
  let fa = 1; // part de la courbe avant le relais
  let fb = 0; // position de départ sur l'anneau
  let orbitLen = 0;
  if (o) {
    // Distance de chaque point de la courbe à l'anneau, puis premier minimum proche de zéro
    const near = c.map((pc) => {
      let dmin = Infinity;
      let jmin = 0;
      o.forEach((po, j) => {
        const dd = Math.hypot(pc.x - po.x, pc.y - po.y);
        if (dd < dmin) {
          dmin = dd;
          jmin = j;
        }
      });
      return { dmin, jmin };
    });
    for (let i = 0; i <= N; i++) {
      const cur = near[i]!;
      const next = near[i + 1];
      if (cur.dmin < 6 && (!next || cur.dmin <= next.dmin)) {
        fa = i / N;
        fb = cur.jmin / N;
        break;
      }
    }
    if (fa < 1) orbitLen = lengthOf(o);
  }

  const speed = (curveLen + orbitLen) / TRAVEL_MS;
  const tA = (curveLen * fa) / speed;
  const tB = orbitLen / speed;
  const tC = (curveLen * (1 - fa)) / speed + (CURVE_DASH / 100) * curveLen / speed;
  const total = tA + tB + tC + PAUSE_MS;
  const a = tA / total;
  const b = (tA + tB) / total;
  const e = (tA + tB + tC) / total;
  const pA = fa * 100;

  const opts: KeyframeAnimationOptions = { duration: total, iterations: Infinity, delay: 1200, easing: 'linear' };
  const anims: Animation[] = [];

  // Lumière sur la courbe : tête en p → décalage = longueur − p
  curve.style.strokeDasharray = `${CURVE_DASH} 200`;
  anims.push(
    curve.animate(
      [
        { offset: 0, strokeDashoffset: CURVE_DASH, opacity: 1 },
        { offset: a, strokeDashoffset: CURVE_DASH - pA, opacity: 1 },
        { offset: a, strokeDashoffset: CURVE_DASH - pA, opacity: 0 },
        { offset: b, strokeDashoffset: CURVE_DASH - pA, opacity: 0 },
        { offset: b, strokeDashoffset: CURVE_DASH - pA, opacity: 1 },
        { offset: e, strokeDashoffset: CURVE_DASH - 100 - CURVE_DASH, opacity: 1 },
        { offset: 1, strokeDashoffset: CURVE_DASH - 100 - CURVE_DASH, opacity: 0 },
      ],
      opts,
    ),
  );

  // Lumière sur l'anneau : un tour complet à partir du point de relais (motif de période 100 → il boucle)
  if (orbitLen) {
    const q0 = fb * 100;
    for (const p of orbits) {
      p.style.strokeDasharray = `${ORBIT_DASH} ${100 - ORBIT_DASH}`;
      anims.push(
        p.animate(
          [
            { offset: 0, strokeDashoffset: ORBIT_DASH - q0, opacity: 0 },
            { offset: a, strokeDashoffset: ORBIT_DASH - q0, opacity: 0 },
            { offset: a, strokeDashoffset: ORBIT_DASH - q0, opacity: 1 },
            { offset: b, strokeDashoffset: ORBIT_DASH - q0 - 100, opacity: 1 },
            { offset: b, strokeDashoffset: ORBIT_DASH - q0 - 100, opacity: 0 },
            { offset: 1, strokeDashoffset: ORBIT_DASH - q0 - 100, opacity: 0 },
          ],
          opts,
        ),
      );
    }
  }

  return () => anims.forEach((x) => x.cancel());
}
