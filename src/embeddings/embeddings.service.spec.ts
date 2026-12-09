import { ServiceUnavailableException } from '@nestjs/common';
import { EmbeddingsService, contentHash } from './embeddings.service.js';
import { materialText } from './material-text.js';

const material = (id: string, name: string, teamId = 'team-a') => ({ id, name, teamId }) as never;

function setup(materials: unknown[], existing: { source_id: string; content_hash: string }[] = []) {
  const prisma = {
    material: { findMany: vi.fn().mockResolvedValue(materials) },
    $queryRawUnsafe: vi.fn().mockResolvedValue(existing),
    $executeRawUnsafe: vi.fn().mockResolvedValue(1),
  };
  const service = new EmbeddingsService(prisma as never);
  const embed = vi.spyOn(service, 'embed').mockImplementation(async (texts) => texts.map(() => [0.1, 0.2]));
  return { prisma, service, embed };
}

describe('EmbeddingsService.syncMaterials', () => {
  it('ne recalcule que les matières dont le texte a changé', async () => {
    const unchanged = material('m1', 'Iso E Super');
    const { service, embed, prisma } = setup(
      [unchanged, material('m2', 'Hédione')],
      [{ source_id: 'm1', content_hash: contentHash(materialText(unchanged)) }],
    );

    const result = await service.syncMaterials('team-a');

    expect(result).toEqual({ embedded: 1, removed: 0 });
    expect(embed).toHaveBeenCalledWith([materialText(material('m2', 'Hédione'))]);
    const inserts = prisma.$executeRawUnsafe.mock.calls.filter(([sql]) => String(sql).includes('INSERT'));
    expect(inserts).toHaveLength(1);
    expect(inserts[0][3]).toBe('m2');
  });

  it("enregistre chaque vecteur avec le labo de sa matière", async () => {
    const { service, prisma } = setup([material('m1', 'Ambroxan', 'team-b')]);
    await service.syncMaterials();
    const [, , teamId] = prisma.$executeRawUnsafe.mock.calls[0];
    expect(teamId).toBe('team-b');
  });

  it('limite la synchronisation au labo demandé', async () => {
    const { service, prisma } = setup([]);
    await service.syncMaterials('team-a');
    expect(prisma.material.findMany).toHaveBeenCalledWith({ where: { teamId: 'team-a' } });
    const [sql, param] = prisma.$queryRawUnsafe.mock.calls[0];
    expect(sql).toContain('team_id = $1');
    expect(param).toBe('team-a');
  });

  it('retire les vecteurs des matières supprimées', async () => {
    const { service, prisma } = setup([], [{ source_id: 'gone', content_hash: 'x' }]);
    const result = await service.syncMaterials('team-a');
    expect(result).toEqual({ embedded: 0, removed: 1 });
    const [sql, ids] = prisma.$executeRawUnsafe.mock.calls[0];
    expect(sql).toContain('DELETE FROM embeddings');
    expect(ids).toEqual(['gone']);
  });

  it("n'appelle pas OpenAI quand rien n'a changé", async () => {
    const m = material('m1', 'Galaxolide');
    const { service, embed, prisma } = setup([m], [{ source_id: 'm1', content_hash: contentHash(materialText(m)) }]);
    expect(await service.syncMaterials()).toEqual({ embedded: 0, removed: 0 });
    expect(embed).toHaveBeenCalledWith([]);
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });
});

describe('EmbeddingsService.search', () => {
  it('renvoie une liste vide sans appeler OpenAI pour une requête vide', async () => {
    const { service, embed } = setup([]);
    expect(await service.search('team-a', '   ', ['material'])).toEqual([]);
    expect(embed).not.toHaveBeenCalled();
  });

  it('filtre toujours sur le labo demandeur et le corpus commun', async () => {
    const { service, prisma } = setup([]);
    const tx = {
      $executeRawUnsafe: vi.fn(),
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ source_type: 'material', source_id: 'm1', content: 'x', distance: 0.25 }]),
    };
    (prisma as Record<string, unknown>).$transaction = (fn: (t: typeof tx) => unknown) => fn(tx);

    const hits = await service.search('team-a', 'musc propre', ['material'], 5);

    const [sql, , teamId, types, limit] = tx.$queryRawUnsafe.mock.calls[0];
    expect(sql).toContain('(team_id = $2 OR team_id IS NULL)');
    expect([teamId, types, limit]).toEqual(['team-a', ['material'], 5]);
    expect(hits).toEqual([{ sourceType: 'material', sourceId: 'm1', content: 'x', score: 0.75 }]);
  });
});

describe('EmbeddingsService sans clé OpenAI', () => {
  const saved = process.env.OPENROUTER_API_KEY;
  beforeEach(() => delete process.env.OPENROUTER_API_KEY);
  afterEach(() => (process.env.OPENROUTER_API_KEY = saved));

  it('refuse proprement la recherche', async () => {
    const service = new EmbeddingsService({} as never);
    await expect(service.embed(['x'])).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("ignore les demandes de synchronisation", () => {
    vi.useFakeTimers();
    const service = new EmbeddingsService({} as never);
    service.requestSync('team-a');
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
