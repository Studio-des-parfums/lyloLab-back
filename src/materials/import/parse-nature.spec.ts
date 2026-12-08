import { describe, expect, it } from 'vitest';
import { parseNature } from './materials-import.service.js';

describe('parseNature', () => {
  it.each([
    ['Naturelle', 'natural'],
    ['Synthétique', 'synthetic'],
    ['Naturidentique', 'nature_identical'],
    ['Nature identique', 'nature_identical'],
    ['Bio', 'organic'],
    ['Naturel bio', 'organic'],
    ['Organic', 'organic'],
  ])('« %s » → %s', (input, expected) => {
    expect(parseNature(input, [])).toBe(expected);
  });

  it('signale une valeur inconnue', () => {
    const warnings: string[] = [];
    expect(parseNature('Mystère', warnings)).toBeUndefined();
    expect(warnings).toHaveLength(1);
  });
});
