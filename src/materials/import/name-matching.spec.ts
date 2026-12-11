import { bestMatch, nameSimilarity } from './name-matching.js';

const base = [
  { id: '1', name: 'Mimosa absolue', casNumber: null },
  { id: '2', name: 'Linalol', casNumber: '78-70-6' },
  { id: '3', name: '2-methyl-pyrazine', casNumber: null },
  { id: '4', name: 'Acétate de linalyle', casNumber: '115-95-7' },
];

describe('material name matching', () => {
  it('finds the same material under another spelling', () => {
    expect(bestMatch({ name: 'Abs. Mimosa' }, base)?.candidate.id).toBe('1');
    expect(bestMatch({ name: 'Linalool' }, base)?.candidate.id).toBe('2');
    expect(bestMatch({ name: 'Linalyl acetate' }, base)?.candidate.id).toBe('4');
    expect(bestMatch({ name: 'Linalool', casNumber: '78-70-6' }, base)).toMatchObject({ reason: 'cas', candidate: { id: '2' } });
  });

  it('does not match different materials', () => {
    expect(bestMatch({ name: '3-methyl-pyrazine' }, base)).toBeNull();
    expect(bestMatch({ name: '2,3,5 Trimethyl Pyrazine' }, base)).toBeNull();
    expect(bestMatch({ name: 'Mimosa absolue 10 %' }, base)).toBeNull();
    expect(bestMatch({ name: 'Cassis absolue' }, base)).toBeNull();
    expect(nameSimilarity('Linalol', 'Acétate de linalyle')).toBeLessThan(0.85);
  });
});
