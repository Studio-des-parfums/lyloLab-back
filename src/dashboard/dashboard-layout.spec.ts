import { describe, expect, it } from 'vitest';
import { sanitizeWidgets } from './dashboard-layout.js';

describe('sanitizeWidgets', () => {
  it('garde l’ordre et normalise les booléens', () => {
    expect(
      sanitizeWidgets([
        { id: 'stability', visible: false, wide: 'yes' },
        { id: 'kpis', wide: true },
      ]),
    ).toEqual([
      { id: 'stability', visible: false, wide: false },
      { id: 'kpis', visible: true, wide: true },
    ]);
  });

  it('écarte les doublons et les entrées invalides', () => {
    expect(
      sanitizeWidgets([null, 'kpis', { id: 'Bad Id' }, { id: 'kpis' }, { id: 'kpis', visible: false }]),
    ).toEqual([{ id: 'kpis', visible: true, wide: false }]);
  });
});
