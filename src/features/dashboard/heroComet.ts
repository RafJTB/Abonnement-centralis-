/**
 * Une seule lumière blanche parcourt tous les traits de l'en-tête, en continu :
 * la courbe jusqu'à l'anneau du logo, un tour complet de l'anneau, puis la fin de la courbe.
 *
 * Pour qu'il n'y ait aucune coupure, on construit UN seul tracé (courbe → anneau → courbe)
 * à partir des positions réelles à l'écran, et un seul trait lumineux le parcourt.
 * Ce tracé est dessiné deux fois : sous la tuile (partout) et au-dessus de la tuile,
 * limité à la moitié avant de l'anneau (masque) pour que la lumière passe devant le logo en bas.
 */

const TRAIL_PX = 70; // longueur de la lumière, en pixels
const SPEED = 0.42; // vitesse, en pixels par milliseconde
const PAUSE_MS = 1200; // pause avant de recommencer
const SVG_NS = 'http://www.w3.org/2000/svg';

type Pt = { x: number; y: number };

/** Matrice écran → passage dans les coordonnées de la zone `origin`. */
function toOrigin(el: SVGGraphicsElement, origin: DOMRect, pts: Pt[]): Pt[] | null {
  const ctm = el.getScreenCTM();
  if (!ctm) return null;
  return pts.map((p) => {
    const q = new DOMPoint(p.x, p.y).matrixTransform(ctm);
    return { x: q.x - origin.left, y: q.y - origin.top };
  });
}

/** Points de la courbe calculés directement depuis ses segments de Bézier (« M x y C … »).
    Bien plus rapide que getPointAtLength, qui bloquait l'affichage au redimensionnement. */
function curvePoints(d: string, perSegment = 24): Pt[] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: Pt[] = [{ x: n[0]!, y: n[1]! }];
  for (let k = 2; k + 5 < n.length; k += 6) {
    const p0 = out[out.length - 1]!;
    const [x1, y1, x2, y2, x3, y3] = n.slice(k, k + 6) as [number, number, number, number, number, number];
    for (let i = 1; i <= perSegment; i++) {
      const t = i / perSegment;
      const u = 1 - t;
      out.push({
        x: u * u * u * p0.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        y: u * u * u * p0.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
      });
    }
  }
  return out;
}

/** Points de l'anneau : ellipse (centre 130,75, rayons 124 × 45) dans le repère du tracé,
    départ à droite puis sens horaire (moitié basse d'abord), comme le tracé SVG. */
function ringPoints(n = 160): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: 130 + 124 * Math.cos(a), y: 75 + 45 * Math.sin(a) };
  });
}

function lengthOf(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return l;
}

const toD = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

function svgLayer(cls: string, w: number, h: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `hero-trail ${cls}`);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('aria-hidden', 'true');
  // Pendant un redimensionnement, le calque suit la carte en attendant le nouveau tracé
  svg.setAttribute('preserveAspectRatio', 'none');
  return svg;
}

function trailPath(d: string): SVGPathElement {
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', '#eef2ff');
  p.setAttribute('stroke-width', '3.5');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  return p;
}

/** Petite étiquette « +11,12 € » qui monte au-dessus d'un point puis s'efface. */
function pop(art: HTMLElement, x: number, y: number, text: string) {
  const el = document.createElement('span');
  el.className = `hero-pop${y < 34 ? ' below' : ''}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.setAttribute('aria-hidden', 'true');
  el.addEventListener('animationend', () => el.remove());
  art.appendChild(el);
}

/** Arrête l'animation et renvoie où elle en était dans son cycle (0–1), ou null si elle n'avait pas commencé. */
export type HeroCometStop = () => number | null;

const noop: HeroCometStop = () => null;

export function startHeroComet(art: HTMLElement, amounts: string[] = [], phase: number | null = null): HeroCometStop {
  const curve = art.querySelector<SVGPathElement>('.hero-line');
  const orbit = art.querySelector<SVGPathElement>('.hero-orbit-geom path');
  const emblem = art.querySelector<HTMLElement>('.hero-emblem');
  if (!curve || typeof curve.animate !== 'function') return noop;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop;

  const box = art.getBoundingClientRect();
  if (!box.width || !box.height) return noop;
  // Sans getScreenCTM (Safari l'oublie quand un parent est réduit par transform) :
  // la courbe est tracée en pixels dans un SVG dont la viewBox vaut sa taille → simple décalage
  const svg = curve.ownerSVGElement;
  const sr = svg?.getBoundingClientRect();
  const vb = svg?.viewBox.baseVal;
  const c =
    sr && vb && vb.width && vb.height
      ? curvePoints(curve.getAttribute('d') ?? '').map((p) => ({
          x: sr.left - box.left + (p.x * sr.width) / vb.width,
          y: sr.top - box.top + (p.y * sr.height) / vb.height,
        }))
      : toOrigin(curve, box, curvePoints(curve.getAttribute('d') ?? ''));
  if (!c || c.length < 2) return noop;
  const ringVisible = !!orbit && !!emblem && emblem.getBoundingClientRect().width > 0;
  // Anneau : ellipse du repère 260 × 150 du logo, tournée de −20°, puis mise à l'échelle réelle
  // du bloc logo (getBoundingClientRect tient compte de la réduction sur tablette, partout)
  let o: Pt[] | null = null;
  if (ringVisible) {
    const er = emblem!.getBoundingClientRect();
    const sx = er.width / 260;
    const sy = er.height / 150;
    const a = (-20 * Math.PI) / 180;
    o = ringPoints(160).map((p) => {
      const dx = p.x - 130;
      const dy = p.y - 75;
      const x = 130 + dx * Math.cos(a) - dy * Math.sin(a);
      const y = 75 + dx * Math.sin(a) + dy * Math.cos(a);
      return { x: er.left - box.left + x * sx, y: er.top - box.top + y * sy };
    });
  }

  // Premier croisement de la courbe avec l'anneau
  let ia = -1;
  let jb = 0;
  if (o) {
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
    for (let i = 0; i < near.length; i++) {
      const cur = near[i]!;
      const next = near[i + 1];
      if (cur.dmin < 5 && (!next || cur.dmin <= next.dmin)) {
        ia = i;
        jb = cur.jmin;
        break;
      }
    }
  }

  // Tracé unique : courbe → tour d'anneau depuis le croisement → reste de la courbe
  let route: Pt[] = c;
  if (o && ia >= 0) {
    const ring = o.slice(0, -1); // dernier point = premier (boucle fermée)
    const j0 = jb % ring.length; // le dernier point de l'anneau est aussi le premier
    const lap = [...ring.slice(j0), ...ring.slice(0, j0), ring[j0]!];
    route = [...c.slice(0, ia + 1), ...lap, ...c.slice(ia)];
  }
  const total = lengthOf(route);
  const dash = (TRAIL_PX / total) * 100;
  const d = toD(route);

  const back = svgLayer('back', box.width, box.height);
  const backPath = trailPath(d);
  back.appendChild(backPath);
  const paths = [backPath];

  let front: SVGSVGElement | null = null;
  if (o && ia >= 0) {
    // Moitié avant de l'anneau = première moitié du tracé de l'anneau (elle passe sous la tuile, en bas)
    front = svgLayer('front', box.width, box.height);
    const id = `hero-front-${Math.random().toString(36).slice(2, 8)}`;
    const mask = document.createElementNS(SVG_NS, 'mask');
    mask.setAttribute('id', id);
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    const arc = document.createElementNS(SVG_NS, 'path');
    arc.setAttribute('d', toD(o.slice(0, Math.floor(o.length / 2) + 1)));
    arc.setAttribute('fill', 'none');
    arc.setAttribute('stroke', '#fff');
    arc.setAttribute('stroke-width', '16');
    arc.setAttribute('stroke-linecap', 'round');
    mask.appendChild(arc);
    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.appendChild(mask);
    front.appendChild(defs);
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('mask', `url(#${id})`);
    const frontPath = trailPath(d);
    g.appendChild(frontPath);
    front.appendChild(g);
    paths.push(frontPath);
  }

  // Sous la tuile : juste après la zone de la courbe ; au-dessus : après le logo
  const plot = art.querySelector('.hero-plot');
  plot?.after(back);
  if (front) art.appendChild(front);

  const travel = (total + TRAIL_PX) / SPEED;
  const duration = travel + PAUSE_MS;
  const end = travel / duration;
  const anims = paths.map((p) => {
    p.setAttribute('pathLength', '100');
    p.style.strokeDasharray = `${dash} ${100 + dash}`;
    return p.animate(
      [
        { offset: 0, strokeDashoffset: dash },
        { offset: end, strokeDashoffset: -100 },
        { offset: 1, strokeDashoffset: -100 },
      ],
      { duration, iterations: Infinity, delay: 1200, easing: 'linear' },
    );
  });
  // Reprise après un redimensionnement : la lumière continue là où elle était
  if (phase !== null) anims.forEach((a) => (a.currentTime = 1200 + phase * duration));

  // Quand la lumière passe sur un point blanc (courbe ou anneau, s'il est devant la tuile) : « +montant »
  const cum = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
  const nodes = [...art.querySelectorAll<HTMLElement>('.hero-node')];
  const last = new Map<HTMLElement, number>();
  let k = 0;
  let raf = 0;
  let prevHead: number | null = null;
  /** Position (en px le long du tracé) du point du tracé le plus proche, si le point est sur le tracé. */
  const along = (x: number, y: number): number | null => {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < route.length; i += 2) {
      const dd = Math.hypot(route[i]!.x - x, route[i]!.y - y);
      if (dd < best) {
        best = dd;
        at = cum[i]!;
      }
    }
    return best < 7 ? at : null;
  };
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!amounts.length) return;
    const t = Number(anims[0]!.currentTime ?? 0) - 1200;
    if (t < 0) return;
    const head = ((t % duration) / travel) * (total + TRAIL_PX) - 2;
    // Premier calcul après un démarrage ou une reprise (menu déplié…) : on se cale
    // sur la position actuelle, sans afficher d'un coup les prix des points déjà dépassés
    if (prevHead === null) {
      prevHead = head;
      return;
    }
    // Nouveau tour : on repart du début du tracé
    const from = head < prevHead ? -Infinity : prevHead;
    prevHead = head;
    // Saut de plus de 40 px (onglet revenu au premier plan, saccade) : pas de rafale d'étiquettes
    if (head - Math.max(from, 0) > 40) return;
    if (head > total + 2) return;
    // La carte peut avoir défilé depuis le calcul du tracé
    const o0 = art.getBoundingClientRect();
    const now = performance.now();
    for (const n of nodes) {
      const r = n.getBoundingClientRect();
      if (!r.width) continue;
      // Point de l'anneau caché derrière la tuile : pas d'étiquette
      if (n.closest('.hero-emblem') && getComputedStyle(n).zIndex === '0') continue;
      const cx = r.left + r.width / 2 - o0.left;
      const cy = r.top + r.height / 2 - o0.top;
      const sN = along(cx, cy);
      if (sN === null || !(from < sN && sN <= head)) continue;
      if (now - (last.get(n) ?? -Infinity) < 1200) continue;
      last.set(n, now);
      pop(art, cx, cy, amounts[k++ % amounts.length]!);
    }
  };
  raf = requestAnimationFrame(tick);

  return () => {
    const t = Number(anims[0]?.currentTime ?? 0) - 1200;
    const at = t < 0 ? null : (t % duration) / duration;
    cancelAnimationFrame(raf);
    art.querySelectorAll('.hero-pop').forEach((x) => x.remove());
    anims.forEach((a) => a.cancel());
    back.remove();
    front?.remove();
    return at;
  };
}
