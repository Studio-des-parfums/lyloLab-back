/**
 * Donne un identifiant aux formules qui n'en ont pas encore (créées avant l'ajout des codes).
 * Nouvelle lignée : préfixe « AAAA-MM-0000 » d'après le mois de création de sa V1 ;
 * les versions sont numérotées -1, -2… dans l'ordre de leur numéro de version.
 * Une lignée qui a déjà un code garde son préfixe (y compris l'ancien format XXX-XXX).
 *
 * Idempotent : npx tsx scripts/backfill-formula-codes.ts
 */
import { PrismaClient } from '@prisma/client';
import { seedAdapter } from './seed-db.js';
import { formulaMonth, nextMonthlyPrefix } from '../src/formulas/formula-code.js';
import 'dotenv/config';

const prisma = new PrismaClient({ adapter: seedAdapter() });

/** Préfixe d'un code : tout sauf le numéro de version (et l'éventuelle branche). */
function prefixOf(code: string): string {
  const segments = code.split('-');
  return /^\d{4}-\d{2}-\d{4}-/.test(code) ? segments.slice(0, 3).join('-') : segments.slice(0, 2).join('-');
}

async function main() {
  const formulas = await prisma.formula.findMany({
    select: { id: true, teamId: true, rootFormulaId: true, version: true, code: true, createdAt: true },
    orderBy: [{ version: 'asc' }, { createdAt: 'asc' }],
  });
  const codesByTeam = new Map<string, string[]>();
  for (const f of formulas) {
    if (f.code) codesByTeam.set(f.teamId, [...(codesByTeam.get(f.teamId) ?? []), f.code]);
  }

  const lineages = new Map<string, typeof formulas>();
  for (const f of formulas) {
    const key = f.rootFormulaId ?? f.id;
    lineages.set(key, [...(lineages.get(key) ?? []), f]);
  }

  let updated = 0;
  for (const versions of lineages.values()) {
    if (versions.every((v) => v.code)) continue;
    const teamId = versions[0].teamId;
    const teamCodes = codesByTeam.get(teamId) ?? [];
    const existingCode = versions.find((v) => v.code)?.code;
    const prefix = existingCode
      ? prefixOf(existingCode)
      : nextMonthlyPrefix(formulaMonth(versions[0].createdAt), teamCodes);
    const taken = new Set(versions.map((v) => v.code).filter(Boolean));
    let n = 1;
    for (const v of versions) {
      if (v.code) continue;
      while (taken.has(`${prefix}-${n}`)) n++;
      const code = `${prefix}-${n}`;
      taken.add(code);
      teamCodes.push(code);
      await prisma.formula.update({ where: { id: v.id }, data: { code } });
      updated++;
    }
    codesByTeam.set(teamId, teamCodes);
  }
  console.log(`${updated} formule(s) identifiée(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
