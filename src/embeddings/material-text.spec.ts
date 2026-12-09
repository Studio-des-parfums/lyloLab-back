import { describe, expect, it } from 'vitest';
import { materialText } from './material-text.js';

describe('materialText', () => {
  it('décrit la matière avec ses facettes, de la plus marquée à la moins marquée', () => {
    const text = materialText({
      name: 'Habanolide',
      nature: 'synthetic',
      sensation: 'musqué, poudré',
      descriptors: { Floral: 5, Musqué: 8, Boisé: 0 },
    });
    expect(text).toBe(
      'Matière première : Habanolide\nNature : synthetic\nOdeur : musqué, poudré\nFacettes : Musqué (8/10), Floral (5/10)',
    );
  });

  it('omet les champs vides et tolère des facettes absentes', () => {
    expect(materialText({ name: 'Iso E Super', family: '  ', descriptors: null, originCountries: ['France', 3] })).toBe(
      'Matière première : Iso E Super\nOrigine : France',
    );
  });
});
