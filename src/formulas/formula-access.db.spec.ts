import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { editableFormulaWhere, scopeWhere, visibleFormulaWhere, type FormulaScope } from './formula-access.js';

/**
 * Règles de visibilité des formules, vérifiées contre un vrai Postgres.
 * Ne tourne que si TEST_DATABASE_URL est défini (base Docker locale) :
 *   TEST_DATABASE_URL=postgresql://…@localhost:5433/lylo_lab npm test
 * Crée un labo jetable et le supprime (cascade) à la fin.
 */
const url = process.env.TEST_DATABASE_URL ?? process.env.EMBEDDINGS_TEST_DATABASE_URL;

describe.skipIf(!url)('Visibilité des formules (Postgres)', () => {
  let prisma: PrismaService;
  const teamId = `test-${randomUUID()}`;
  const otherTeam = `test-${randomUUID()}`;
  const u = { owner: randomUUID(), reader: randomUUID(), editor: randomUUID(), stranger: randomUUID(), admin: randomUUID() };
  const f = { priv: randomUUID(), restricted: randomUUID(), restrictedV2: randomUUID(), team: randomUUID(), orphan: randomUUID(), foreign: randomUUID() };
  const as = (id: string, role: 'admin' | 'member' = 'member') => ({ id, role, teamId });

  const ids = async (where: object) =>
    new Set((await prisma.formula.findMany({ where, select: { id: true } })).map((x) => x.id));
  const scope = (user: ReturnType<typeof as>, s: FormulaScope) => ids({ AND: [scopeWhere(user, s), visibleFormulaWhere(user)] });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    for (const t of [teamId, otherTeam]) await prisma.team.create({ data: { id: t, name: t, inviteCode: t } });
    for (const [k, id] of Object.entries(u)) {
      await prisma.user.create({ data: { id, teamId, email: `${id}@test.fr`, name: k, passwordHash: 'x', role: k === 'admin' ? 'admin' : 'member' } });
    }
    const formula = (id: string, data: object) =>
      prisma.formula.create({ data: { id, teamId, name: id, ownerId: u.owner, ...data } });
    await formula(f.priv, { visibility: 'private' });
    await formula(f.restricted, { visibility: 'restricted' });
    await formula(f.restrictedV2, { visibility: 'restricted', rootFormulaId: f.restricted, version: 2 });
    await formula(f.team, { visibility: 'team' });
    await formula(f.orphan, { visibility: 'private', ownerId: null });
    await prisma.formula.create({ data: { id: f.foreign, teamId: otherTeam, name: 'x', visibility: 'team' } });
    await prisma.formulaShare.createMany({
      data: [
        { rootFormulaId: f.restricted, userId: u.reader, canEdit: false },
        { rootFormulaId: f.restricted, userId: u.editor, canEdit: true },
      ],
    });
  });

  afterAll(async () => {
    await prisma.team.deleteMany({ where: { id: { in: [teamId, otherTeam] } } });
    await prisma.$disconnect();
  });

  it('le propriétaire voit toutes ses formules', async () => {
    expect(await ids(visibleFormulaWhere(as(u.owner)))).toEqual(new Set([f.priv, f.restricted, f.restrictedV2, f.team]));
  });

  it('une personne partagée voit la lignée partagée (versions comprises) et l\'équipe, jamais le privé', async () => {
    expect(await ids(visibleFormulaWhere(as(u.reader)))).toEqual(new Set([f.restricted, f.restrictedV2, f.team]));
  });

  it("un membre sans partage ne voit que les formules d'équipe", async () => {
    expect(await ids(visibleFormulaWhere(as(u.stranger)))).toEqual(new Set([f.team]));
  });

  it("l'administrateur voit tout le labo, y compris les formules sans propriétaire, mais pas les autres labos", async () => {
    const seen = await ids(visibleFormulaWhere(as(u.admin, 'admin')));
    expect(seen).toEqual(new Set([f.priv, f.restricted, f.restrictedV2, f.team, f.orphan]));
  });

  it('la lecture seule ne donne pas le droit de modifier', async () => {
    expect((await ids(editableFormulaWhere(as(u.reader)))).has(f.restricted)).toBe(false);
    expect((await ids(editableFormulaWhere(as(u.editor)))).has(f.restrictedV2)).toBe(true);
  });

  it('les sections se répartissent sans doublon', async () => {
    expect(await scope(as(u.owner), 'mine')).toEqual(new Set([f.priv, f.restricted, f.restrictedV2, f.team]));
    expect(await scope(as(u.owner), 'shared')).toEqual(new Set());
    expect(await scope(as(u.owner), 'team')).toEqual(new Set());
    expect(await scope(as(u.reader), 'mine')).toEqual(new Set());
    expect(await scope(as(u.reader), 'shared')).toEqual(new Set([f.restricted, f.restrictedV2]));
    expect(await scope(as(u.reader), 'team')).toEqual(new Set([f.team]));
  });

  it('« supprimer pour moi » retire la lignée de mes sections, pas de celles des autres', async () => {
    await prisma.formulaHidden.create({ data: { rootFormulaId: f.restricted, userId: u.reader } });
    expect(await scope(as(u.reader), 'shared')).toEqual(new Set());
    expect(await scope(as(u.editor), 'shared')).toEqual(new Set([f.restricted, f.restrictedV2]));
    // Elle reste accessible (lien direct) : seule la liste change.
    expect((await ids(visibleFormulaWhere(as(u.reader)))).has(f.restricted)).toBe(true);
    await prisma.formulaHidden.deleteMany({ where: { userId: u.reader } });
  });
});
