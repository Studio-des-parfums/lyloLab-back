/**
 * Compare l'assistant de formulation avec et sans recherche par le sens dans l'outil catalogue.
 *   npx tsx scripts/eval-semantic-catalog.ts <teamId> [runs=2] > resultats.json
 * Option --sans-descripteurs : simule le catalogue d'un nouveau labo (aucun descripteur) ;
 * l'index sémantique est alors recalculé en mémoire sans les facettes. La vérité reste les vrais descripteurs.
 * Mesure objective : adéquation des matières proposées aux facettes visées par le brief,
 * d'après les descripteurs du catalogue (0-9), pondérée par les %.
 */
import 'dotenv/config';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { EmbeddingsService } from '../src/embeddings/embeddings.service.js';
import { AiService } from '../src/ai/ai.service.js';
import { FACETS } from '../src/ai/formula-changes.js';
import { materialText } from '../src/embeddings/material-text.js';

const BRIEFS: { prompt: string; target: string[] }[] = [
  { prompt: 'Je souhaite créer un parfum pour une femme de 26 ans coréenne', target: ['Floral', 'Fruité', 'Musqué', 'Fraicheur'] },
  { prompt: 'Je veux créer un parfum pour un homme de 42 ans assez boisé et crémeux', target: ['Boisé', 'Lacté'] },
  { prompt: "Je veux créer un parfum qui ressemble au Terre d'Hermès", target: ['Boisé', 'Terreux', 'Acidulé', 'Fraicheur', 'Sec', 'Epicé'] },
  { prompt: 'Je veux créer un parfum floral qui irait bien pour cet été', target: ['Floral', 'Fraicheur', 'Fruité'] },
  { prompt: 'Fais-moi un parfum ambré doux', target: ['Ambré', 'Balsamique', 'Poudré', 'Gourmand'] },
];

const STRIP = process.argv.includes('--sans-descripteurs');
const [teamId, runsArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!teamId) throw new Error('Usage : eval-semantic-catalog.ts <teamId> [runs]');
const RUNS = Number(runsArg ?? 2);

const emptyFormula = {
  formulaId: null, name: 'Nouvelle formule', description: null, totalVolumeMl: 100,
  facets: Object.fromEntries(FACETS.map((f) => [f, 0])), adjustments: {},
  manualDistribution: false, lines: [], overlappingAllergens: [],
};

async function main() {
  process.env.NODE_ENV = 'test';
  process.env.OPENROUTER_WEB_SEARCH ??= 'true';
  const prisma = new PrismaService();
  const embeddings = new EmbeddingsService(prisma);
  const ai = new AiService(prisma, embeddings);
  const catalog = await prisma.material.findMany({ where: { teamId }, select: { id: true, name: true, descriptors: true } });
  const byName = new Map(catalog.map((m) => [m.name, m]));

  if (STRIP) {
    // L'assistant ne voit plus aucun descripteur…
    const findMany = prisma.material.findMany.bind(prisma.material);
    (prisma.material as any).findMany = async (args: any) =>
      (await findMany(args)).map((m: any) => ({ ...m, descriptors: null }));
    // …et l'index sémantique est construit sans les facettes.
    const full = await findMany({ where: { teamId } });
    const vectors = await embeddings.embed(full.map((m) => materialText({ ...m, descriptors: null })));
    const index = full.map((m, i) => ({ id: m.id, v: vectors[i] }));
    const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
    (embeddings as any).search = async (_t: string, query: string, _s: unknown, limit: number) => {
      const [q] = await embeddings.embed([query]);
      return index.map((e) => ({ sourceType: 'material', sourceId: e.id, content: '', score: cos(q, e.v) }))
        .sort((a, b) => b.score - a.score).slice(0, limit);
    };
    console.error(`Mode nouveau labo : ${index.length} matières indexées sans descripteurs`);
  }

  const toolCalls: unknown[] = [];
  const original = (ai as any).runCatalogTool.bind(ai);
  (ai as any).runCatalogTool = async (t: string, c: unknown, raw: string) => {
    const out: string = await original(t, c, raw);
    toolCalls.push({ args: JSON.parse(raw || '{}'), found: out.split('\n').length });
    return out;
  };

  const results = [];
  for (const mode of (process.env.EVAL_MODES ?? 'sans,avec').split(',') as ('sans' | 'avec')[]) {
    process.env.AI_SEMANTIC_CATALOG = mode === 'avec' ? 'true' : 'false';
    for (const brief of BRIEFS) {
      for (let run = 1; run <= RUNS; run++) {
        toolCalls.length = 0;
        const res = await ai.chat({ id: 'eval', role: 'admin', teamId }, { messages: [{ role: 'user', content: brief.prompt }], formula: emptyFormula } as any);
        const changes = res.proposal?.changes ?? [];
        const pct = new Map<string, number>();
        for (const c of changes) {
          if (c.type === 'add_material') pct.set(c.material, pct.get(c.material) ?? 0);
          if (c.type === 'set_percentages') for (const i of c.items) pct.set(i.material, i.percent);
        }
        const lines = [...pct].map(([name, percent]) => {
          const d = (byName.get(name)?.descriptors ?? {}) as Record<string, number>;
          return { name, percent, fit: Math.max(0, ...brief.target.map((f) => d[f] ?? 0)) };
        });
        const total = lines.reduce((s, l) => s + (l.percent || 1), 0) || 1;
        const fit = lines.reduce((s, l) => s + l.fit * (l.percent || 1), 0) / total;
        const onTarget = lines.reduce((s, l) => s + (l.fit >= 4 ? l.percent || 1 : 0), 0) / total;
        results.push({ mode, brief: brief.prompt, run, fit: +fit.toFixed(2), onTarget: +(onTarget * 100).toFixed(0),
          materials: lines.length, lines, toolCalls: [...toolCalls], message: res.message });
        console.error(`${mode} | ${brief.prompt.slice(0, 50)} | run ${run} | adéquation ${fit.toFixed(2)}/9 | ${lines.length} matières`);
      }
    }
  }
  console.log(JSON.stringify(results, null, 2));
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
