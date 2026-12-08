import { sanitizeExtraction } from './formula-extraction.js';

describe('sanitizeExtraction', () => {
  it('garde les lignes valides et écarte les valeurs absurdes', () => {
    expect(
      sanitizeExtraction({
        name: '  Soleil ',
        ifraCategory: '4',
        totalVolumeMl: 50,
        lines: [
          { material: 'Linalol', cas: '78-70-6', ml: 2.5, percent: null, concentration: 10 },
          { material: '  ', cas: null, ml: 1, percent: null, concentration: null },
          { material: 'Iso E Super', cas: '', ml: -3, percent: 12, concentration: 250 },
        ],
        warnings: ['Ligne 4 illisible', 42],
      }),
    ).toEqual({
      name: 'Soleil',
      ifraCategory: '4',
      totalVolumeMl: 50,
      lines: [
        { material: 'Linalol', cas: '78-70-6', ml: 2.5, percent: null, concentration: 10 },
        { material: 'Iso E Super', cas: null, ml: null, percent: 12, concentration: null },
      ],
      warnings: ['Ligne 4 illisible'],
    });
  });

  it('résiste à une réponse vide', () => {
    expect(sanitizeExtraction(null)).toEqual({ name: null, ifraCategory: null, totalVolumeMl: null, lines: [], warnings: [] });
  });
});
