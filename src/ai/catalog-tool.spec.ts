import { describe, expect, it } from 'vitest';
import { searchCatalog } from './catalog-tool.js';

const catalog = [
  { name: 'Vanilline', family: 'Gourmand', sensation: 'vanille sucrée', descriptors: { Gourmand: 9, Poudré: 5 } },
  { name: 'Bergamote', family: 'Hespéridé', sensation: 'agrume frais', descriptors: { Fraicheur: 8, Acidulé: 6 } },
  { name: 'Iso E Super', family: 'Boisé', sensation: 'bois velouté', descriptors: { Boisé: 7, Poudré: 2 } },
];

describe('searchCatalog', () => {
  it('returns everything without filters', () => {
    expect(searchCatalog(catalog, { facettes: null, mots_cles: null }, 4)).toHaveLength(3);
  });
  it('filters by salient facet', () => {
    expect(searchCatalog(catalog, { facettes: ['Poudré'], mots_cles: null }, 4).map((m) => m.name)).toEqual(['Vanilline']);
  });
  it('matches keywords without accents', () => {
    expect(searchCatalog(catalog, { facettes: null, mots_cles: ['hesperide'] }, 4).map((m) => m.name)).toEqual(['Bergamote']);
  });
});

describe('searchCatalog avec la recherche par le sens', () => {
  const withIds = catalog.map((m, i) => ({ ...m, id: `m${i}` }));

  it('remonte une matière trouvée seulement par le sens', () => {
    const names = searchCatalog(withIds, { facettes: null, mots_cles: null }, 4, ['m2']).map((m) => m.name);
    expect(names).toEqual(['Iso E Super']);
  });

  it('combine mots-clés et sens, le sens départageant', () => {
    const names = searchCatalog(withIds, { facettes: null, mots_cles: ['vanille'] }, 4, ['m1', 'm0']).map((m) => m.name);
    expect(names).toEqual(['Vanilline', 'Bergamote']);
  });
});

describe('catalogTool', () => {
  it('ajoute le paramètre description quand le sens est actif', async () => {
    const { catalogTool } = await import('./catalog-tool.js');
    expect(catalogTool(true).parameters.required).toContain('description');
    expect(catalogTool(false).parameters.required).not.toContain('description');
    expect(catalogTool(true).description).not.toContain('Laisse les');
  });
});
