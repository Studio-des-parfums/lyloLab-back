import { describe, expect, it } from 'vitest';
import { explodeAccords } from './accord-composition.js';

const byId = (components: { materialId: string; fraction: number }[]) =>
  Object.fromEntries(components.map((c) => [c.materialId, Math.round(c.fraction * 1e6) / 1e6]));

describe('explodeAccords', () => {
  it('normalises quantities and applies the concentration', () => {
    const result = explodeAccords(
      new Map([
        [
          'A',
          [
            { materialId: 'x', quantity: 1, concentration: 10 },
            { materialId: 'y', quantity: 3, concentration: null },
          ],
        ],
      ]),
    );
    expect(byId(result.get('A')!)).toEqual({ x: 0.025, y: 0.75 });
  });

  it('passes nested accords down and sums the same material', () => {
    const result = explodeAccords(
      new Map([
        ['A', [{ materialId: 'x', quantity: 10, concentration: null }, { materialId: 'z', quantity: 90, concentration: null }]],
        ['B', [{ materialId: 'A', quantity: 50, concentration: null }, { materialId: 'x', quantity: 50, concentration: null }]],
      ]),
    );
    expect(byId(result.get('B')!)).toEqual({ x: 0.55, z: 0.45 });
  });

  it('stops on cycles', () => {
    const result = explodeAccords(
      new Map([
        ['A', [{ materialId: 'B', quantity: 1, concentration: null }]],
        ['B', [{ materialId: 'A', quantity: 1, concentration: null }]],
      ]),
    );
    expect(result.get('A')!.length).toBeGreaterThan(0);
  });
});
