import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { FormulasService } from './formulas.service.js';
import type { RegulationsService } from '../regulations/regulations.service.js';

/**
 * Signature des formules et droits de suppression, contre un vrai Postgres.
 * Ne tourne que si TEST_DATABASE_URL est défini.
 */
const url = process.env.TEST_DATABASE_URL ?? process.env.EMBEDDINGS_TEST_DATABASE_URL;

describe.skipIf(!url)('Signature des formules (Postgres)', () => {
  let prisma: PrismaService;
  let service: FormulasService;
  const teamId = `test-${randomUUID()}`;
  const u = { owner: randomUUID(), member: randomUUID(), admin: randomUUID() };
  const as = (k: keyof typeof u) => ({ id: u[k], name: k, role: k === 'admin' ? 'admin' : 'member', teamId }) as never;
  const team = async (data: object = {}) =>
    (await prisma.formula.create({ data: { teamId, name: 'f', visibility: 'team', ifraCategory: '4', ownerId: u.owner, ...data } })).id;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    service = new FormulasService(prisma, {} as RegulationsService);
    await prisma.team.create({ data: { id: teamId, name: teamId, inviteCode: teamId } });
    for (const [k, id] of Object.entries(u)) {
      await prisma.user.create({ data: { id, teamId, email: `${id}@test.fr`, name: k, passwordHash: 'x', role: k === 'admin' ? 'admin' : 'member' } });
    }
  });

  afterAll(async () => {
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.$disconnect();
  });

  it('le propriétaire signe : la version garde le nom du signataire', async () => {
    const id = await team();
    await service.updateStatus(as('owner'), id, { status: 'completed' });
    const f = await prisma.formula.findUniqueOrThrow({ where: { id } });
    expect(f).toMatchObject({ status: 'completed', signedById: u.owner, signedByName: 'owner', ownerId: u.owner });
    expect(f.signedAt).toBeInstanceOf(Date);
  });

  it("un membre de l'équipe ne peut ni signer ni supprimer la formule d'un autre", async () => {
    const id = await team();
    await expect(service.updateStatus(as('member'), id, { status: 'completed' })).rejects.toThrow(/propriétaire/);
    await expect(service.remove(as('member'), id)).rejects.toThrow(/propriétaire/);
    await expect(service.removeLineage(as('member'), id)).rejects.toThrow();
    expect(await prisma.formula.count({ where: { id } })).toBe(1);
  });

  it('une formule sans propriétaire appartient à celui qui la signe, sur toute la lignée', async () => {
    const id = await team({ ownerId: null });
    const v2 = await team({ ownerId: null, rootFormulaId: id, version: 2 });
    await service.updateStatus(as('member'), v2, { status: 'completed' });
    const rows = await prisma.formula.findMany({ where: { id: { in: [id, v2] } } });
    expect(rows.every((r) => r.ownerId === u.member)).toBe(true);
  });

  it("seul l'administrateur change le signataire, et le transfert le met à jour", async () => {
    const id = await team();
    await service.updateStatus(as('owner'), id, { status: 'completed' });
    await expect(service.updateSharing(as('owner'), id, { visibility: 'team', ownerId: u.member })).rejects.toThrow(/administrateur/);
    await service.updateSharing(as('admin'), id, { visibility: 'team', ownerId: u.member });
    expect(await prisma.formula.findUniqueOrThrow({ where: { id } })).toMatchObject({ ownerId: u.member, signedById: u.member, signedByName: 'member' });
  });
});
