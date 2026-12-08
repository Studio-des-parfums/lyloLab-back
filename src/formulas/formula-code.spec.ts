import { formulaMonth, nextFormulaCode, nextMonthlyPrefix } from './formula-code.js';

describe('formula codes', () => {
  it('uses the lab time zone for the month', () => {
    // 31 décembre 23 h 30 UTC = 1er janvier 0 h 30 à Paris.
    expect(formulaMonth(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01');
    expect(formulaMonth(new Date('2026-12-08T10:00:00Z'))).toBe('2026-12');
  });

  it('starts each month at 0001', () => {
    expect(nextMonthlyPrefix('2026-12', [])).toBe('2026-12-0001');
    expect(nextMonthlyPrefix('2027-01', ['2026-12-0041-1'])).toBe('2027-01-0001');
  });

  it('takes the highest index of the month, versions and branches included', () => {
    const codes = ['2026-12-0001-1', '2026-12-0002-1', '2026-12-0002-2', '2026-12-0002-2-1', '465-487-1'];
    expect(nextMonthlyPrefix('2026-12', codes)).toBe('2026-12-0003');
  });

  it('continues the line when the next number is free', () => {
    expect(nextFormulaCode('2026-12-0042-1', new Set(['2026-12-0042-1']))).toBe('2026-12-0042-2');
    expect(nextFormulaCode('123-345-1', new Set(['123-345-1']))).toBe('123-345-2');
  });

  it('opens a branch when the version already has a follow-up', () => {
    const existing = new Set(['2026-12-0042-1', '2026-12-0042-2', '2026-12-0042-3']);
    expect(nextFormulaCode('2026-12-0042-2', existing)).toBe('2026-12-0042-2-1');
    existing.add('2026-12-0042-2-1');
    expect(nextFormulaCode('2026-12-0042-2', existing)).toBe('2026-12-0042-2-2');
  });
});
