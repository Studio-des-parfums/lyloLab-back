/** Fuseau du labo : une formule créée le 31 à 23 h 30 compte pour ce mois-là, pas le suivant. */
const LAB_TIME_ZONE = 'Europe/Paris';

/** Mois de création au format « AAAA-MM ». */
export function formulaMonth(date: Date, timeZone = LAB_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

/**
 * Préfixe d'une nouvelle formule : « AAAA-MM-0000 », l'index repartant à 1 chaque mois.
 * `codes` : les codes de l'équipe qui commencent par « AAAA-MM- » (versions et branches comprises).
 */
export function nextMonthlyPrefix(month: string, codes: Iterable<string>): string {
  let max = 0;
  for (const code of codes) {
    if (!code.startsWith(`${month}-`)) continue;
    const index = Number(code.split('-')[2]);
    if (Number.isInteger(index) && index > max) max = index;
  }
  return `${month}-${String(max + 1).padStart(4, '0')}`;
}

/**
 * Identifiant de la version créée à partir de `sourceCode` (le dernier segment est le numéro de version).
 * - Suite : on incrémente le dernier numéro (2026-12-0042-2 → 2026-12-0042-3) s'il est libre.
 * - Sinon, la source a déjà une suite : on ouvre une branche (…-0042-2-1, puis -2-2…).
 * Fonctionne aussi pour les anciens codes « XXX-XXX-n ».
 */
export function nextFormulaCode(sourceCode: string, existing: Set<string>): string {
  const segments = sourceCode.split('-');
  const last = Number(segments[segments.length - 1]);
  const continuation = [...segments.slice(0, -1), String(last + 1)].join('-');
  if (!existing.has(continuation)) return continuation;
  for (let n = 1; ; n++) {
    const branch = `${sourceCode}-${n}`;
    if (!existing.has(branch)) return branch;
  }
}
