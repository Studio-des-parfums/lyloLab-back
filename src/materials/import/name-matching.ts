/**
 * Spotting that a material of the file is one we already have under another name
 * ("Abs. Mimosa" / "Mimosa absolue", "Linalool" / "Linalol"). Only real
 * likenesses are proposed: a wrong match would merge two different materials.
 */

// Words that describe the form of a material, not which material it is.
const NOISE = new Set([
  'abs', 'absolue', 'absolute', 'he', 'huile', 'essentielle', 'essence', 'ess', 'oil', 'essential', 'eo',
  'nat', 'naturel', 'naturelle', 'natural', 'synth', 'synthetique', 'bio', 'organic', 'pure', 'pur',
  'de', 'du', 'des', 'd', 'la', 'le', 'l', 'of', 'the',
]);

export function nameTokens(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !NOISE.has(t));
}

function bigrams(text: string): Map<string, number> {
  const grams = new Map<string, number>();
  for (let i = 0; i < text.length - 1; i++) {
    const g = text.slice(i, i + 2);
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }
  return grams;
}

/** Dice coefficient on letter pairs of the meaningful words, word order ignored (0..1). */
export function nameSimilarity(a: string, b: string): number {
  const ta = nameTokens(a).sort().join(' ');
  const tb = nameTokens(b).sort().join(' ');
  if (!ta || !tb) return 0;
  if (ta === tb) return 1;
  const ga = bigrams(ta);
  const gb = bigrams(tb);
  let common = 0;
  for (const [g, n] of ga) common += Math.min(n, gb.get(g) ?? 0);
  const total = [...ga.values()].reduce((s, n) => s + n, 0) + [...gb.values()].reduce((s, n) => s + n, 0);
  return total === 0 ? 0 : (2 * common) / total;
}

/** Numbers carry chemistry ("2-methyl" ≠ "3-methyl", "10 %" ≠ "1 %"): they must be the same. */
export function sameNumbers(a: string, b: string): boolean {
  const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).sort().join('|');
  return nums(a) === nums(b);
}

const normalizeCas = (cas: string | null | undefined) => (cas ?? '').replace(/\s/g, '').trim();

export interface MatchCandidate {
  id: string;
  name: string;
  casNumber: string | null;
}

export type MatchReason = 'cas' | 'name' | 'meaning';

/** Same CAS, or a very close name with the same numbers. */
export function bestMatch(
  incoming: { name: string; casNumber?: string },
  candidates: MatchCandidate[],
): { candidate: MatchCandidate; reason: MatchReason; score: number } | null {
  const cas = normalizeCas(incoming.casNumber);
  if (cas) {
    const byCas = candidates.filter((c) => normalizeCas(c.casNumber) === cas);
    // Several materials can share a CAS (grades, dilutions): take the closest name.
    if (byCas.length > 0) {
      const best = byCas
        .map((c) => ({ c, s: nameSimilarity(incoming.name, c.name) }))
        .sort((x, y) => y.s - x.s)[0];
      return { candidate: best.c, reason: 'cas', score: 1 };
    }
  }
  let best: { candidate: MatchCandidate; score: number } | null = null;
  for (const c of candidates) {
    if (!sameNumbers(incoming.name, c.name)) continue;
    const score = nameSimilarity(incoming.name, c.name);
    if (score >= NAME_THRESHOLD && (!best || score > best.score)) best = { candidate: c, score };
  }
  return best ? { ...best, reason: 'name' } : null;
}

export const NAME_THRESHOLD = 0.85;
/** With the vector index, the name must still look alike. */
export const MEANING_THRESHOLD = 0.9;
export const MEANING_NAME_MIN = 0.5;
