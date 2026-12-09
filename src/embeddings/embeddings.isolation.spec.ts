import { randomUUID } from 'node:crypto';
import { EmbeddingsService } from './embeddings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Cloisonnement entre labos, vérifié contre un vrai Postgres + pgvector.
 * Ne tourne que si EMBEDDINGS_TEST_DATABASE_URL est défini (base Docker locale) :
 *   EMBEDDINGS_TEST_DATABASE_URL=postgresql://…@localhost:5433/lylo_lab npm test
 * Crée deux labos jetables et les supprime (cascade sur leurs vecteurs) à la fin.
 */
const url = process.env.EMBEDDINGS_TEST_DATABASE_URL;

describe.skipIf(!url)('Cloisonnement de la recherche sémantique (pgvector)', () => {
  let prisma: PrismaService;
  let service: EmbeddingsService;
  const teamA = `test-${randomUUID()}`;
  const teamB = `test-${randomUUID()}`;
  const ids = { a: randomUUID(), b: randomUUID(), shared: randomUUID() };
  // Tous les vecteurs sont identiques à la requête : seul le filtre peut écarter un résultat.
  const vector = `[${Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    service = new EmbeddingsService(prisma);
    vi.spyOn(service, 'embed').mockResolvedValue([[1, ...Array(1535).fill(0)]]);
    for (const team of [teamA, teamB]) {
      await prisma.$executeRawUnsafe(`INSERT INTO teams (id, name, invite_code) VALUES ($1, $1, $1)`, team);
    }
    const rows: [string, string | null][] = [[ids.a, teamA], [ids.b, teamB], [ids.shared, null]];
    for (const [id, team] of rows) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO embeddings (id, team_id, source_type, source_id, chunk_index, content, content_hash, model, embedding, updated_at)
         VALUES ($1, $2, 'material', $1, 0, 'test', 'test', 'test', $3::vector, NOW())`,
        id, team, vector,
      );
    }
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM embeddings WHERE source_id = ANY($1::text[])`, Object.values(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM teams WHERE id = ANY($1::text[])`, [teamA, teamB]);
    await prisma.$disconnect();
  });

  it("un labo voit ses vecteurs et le corpus commun, jamais ceux d'un autre labo", async () => {
    const hits = await service.search(teamA, 'requête', ['material'], 1000);
    const found = new Set(hits.map((h) => h.sourceId));
    expect(found.has(ids.a)).toBe(true);
    expect(found.has(ids.shared)).toBe(true);
    expect(found.has(ids.b)).toBe(false);
  });

  it("l'autre labo est cloisonné dans l'autre sens", async () => {
    const found = new Set((await service.search(teamB, 'requête', ['material'], 1000)).map((h) => h.sourceId));
    expect(found.has(ids.b)).toBe(true);
    expect(found.has(ids.a)).toBe(false);
  });
});
