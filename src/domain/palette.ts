/**
 * Palette des catégories : les 8 teintes catégorielles validées (daltonisme,
 * contraste, séparation) en thème clair, avec leur pas dédié au thème sombre.
 * Vérifiée avec le validateur du skill dataviz : toutes les vérifications passent
 * dans les deux thèmes pour cet ordre.
 */
export interface Swatch {
  name: string;
  light: string;
  dark: string;
}

export const SWATCHES: Swatch[] = [
  { name: 'Rouge', light: '#ec4647', dark: '#eb6263' },
  { name: 'Bleu', light: '#257de0', dark: '#338ced' },
  { name: 'Orange', light: '#f47230', dark: '#e76624' },
  { name: 'Turquoise', light: '#00b894', dark: '#00a888' },
  { name: 'Jaune', light: '#f2a600', dark: '#d28e05' },
  { name: 'Rose', light: '#ee7fac', dark: '#e24d8b' },
  { name: 'Vert', light: '#008a17', dark: '#0aac23' },
  { name: 'Violet', light: '#6a4ce2', dark: '#9887ef' },
];

/** Gris neutre réservé à « Autre » / « Autres ». */
export const NEUTRAL: Swatch = { name: 'Gris', light: '#8a8fa3', dark: '#7d8299' };

const DARK_BY_LIGHT = new Map([...SWATCHES, NEUTRAL].map((s) => [s.light.toLowerCase(), s.dark]));

/** Couleur à utiliser pour un repère graphique selon le thème. Les couleurs personnalisées restent telles quelles. */
export function markColor(hex: string, theme: 'light' | 'dark'): string {
  if (theme === 'light') return hex;
  return DARK_BY_LIGHT.get(hex.toLowerCase()) ?? hex;
}
