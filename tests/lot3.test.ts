import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDB } from '../src/db/db';
import { categoryBreakdown } from '../src/domain/costs';
import { DEFAULT_CATEGORIES, LEGACY_DEFAULT_COLORS } from '../src/domain/model';
import { markColor, NEUTRAL, SWATCHES } from '../src/domain/palette';
import { foldSlices } from '../src/features/dashboard/CategoryDonut';
import { sub } from './fixtures';

describe('anneau par catégorie', () => {
  it('garde 5 catégories et regroupe le reste (et « Autre ») dans « Autres »', () => {
    const ids = ['cat-streaming', 'cat-musique', 'cat-logiciels', 'cat-cloud', 'cat-telecom', 'cat-sport', 'cat-presse', 'cat-autre'];
    const subs = ids.map((categoryId, i) => sub({ categoryId, priceCents: 1000 * (10 - i) }));
    const slices = foldSlices(categoryBreakdown(subs, DEFAULT_CATEGORIES));
    expect(slices.map((s) => s.name)).toEqual(['Streaming', 'Musique', 'Logiciels & IA', 'Cloud & stockage', 'Téléphone & internet', 'Autres']);
    expect(slices.at(-1)!.ids.sort()).toEqual(['cat-autre', 'cat-presse', 'cat-sport']);
    expect(slices.at(-1)!.color).toBe(NEUTRAL.light);
    expect(slices.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1);
  });

  it('une seule catégorie restante garde son nom', () => {
    const subs = [sub({ categoryId: 'cat-streaming' }), sub({ categoryId: 'cat-autre' })];
    expect(foldSlices(categoryBreakdown(subs, DEFAULT_CATEGORIES)).map((s) => s.name)).toEqual(['Streaming', 'Autre']);
  });

  it('couleurs : pas dédié au thème sombre, couleurs personnalisées inchangées', () => {
    expect(markColor(SWATCHES[0]!.light, 'dark')).toBe(SWATCHES[0]!.dark);
    expect(markColor(SWATCHES[0]!.light, 'light')).toBe(SWATCHES[0]!.light);
    expect(markColor('#123456', 'dark')).toBe('#123456');
  });
});

describe('migration de la base (v1 → v2)', () => {
  it('met à jour les couleurs par défaut, garde les personnalisées et ajoute Alimentation', async () => {
    const name = 'migration-test';
    const v1 = new Dexie(name);
    v1.version(1).stores({ subscriptions: 'id, name, status, categoryId, updatedAt', categories: 'id, name', settings: 'key' });
    await v1.open();
    await v1.table('categories').bulkAdd([
      { id: 'cat-streaming', name: 'Streaming', color: LEGACY_DEFAULT_COLORS['cat-streaming'], icon: 'play' },
      { id: 'cat-musique', name: 'Ma musique', color: '#123456', icon: 'music' },
    ]);
    v1.close();

    const db = new AppDB(name);
    await db.open();
    const cats = new Map((await db.categories.toArray()).map((c) => [c.id, c]));
    expect(cats.get('cat-streaming')!.color).toBe(DEFAULT_CATEGORIES[0]!.color);
    expect(cats.get('cat-musique')!.color).toBe('#123456');
    expect(cats.has('cat-alimentation')).toBe(true);
    expect(cats.has('cat-jeux')).toBe(false); // supprimée par l'utilisateur : pas recréée
    await db.delete();
  });
});
