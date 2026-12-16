import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { RegulationsService } from '../regulations/regulations.service.js';
import type { CreateFormulaDto } from './dto/create-formula.dto.js';
import type { UpdateFormulaStatusDto } from './dto/update-formula-status.dto.js';
import type { UpdateSharingDto } from './dto/update-sharing.dto.js';
import {
  defaultVisibility,
  editableFormulaWhere,
  isAdmin,
  scopeWhere,
  visibleFormulaWhere,
  type FormulaScope,
} from './formula-access.js';
import type { AuthUser } from '../auth/auth-user.js';
import { parseIfraLimitPercent } from './ifra-limit.js';
import { formulaMonth, nextFormulaCode, nextMonthlyPrefix } from './formula-code.js';

interface MaterialRegulatory {
  ifraLimit?: string | number;
  rciiiRestriction?: string;
  isAllergen?: boolean;
  allergens?: string[];
  recombi?: string;
  recombiRisk?: boolean;
  physicoChemicalIssue?: string;
  triggeringConditions?: string;
  impactResult?: string;
  usaMocra?: string;
  californiaProp65?: string;
  chinaCsar?: string;
  chinaMeaning?: string;
  menaGso?: string;
  [key: string]: unknown;
}

const REGULATORY_NOTE_FIELDS: (keyof MaterialRegulatory)[] = [
  'rciiiRestriction',
  'rciiiNote',
  'ghsClassification',
  'recombi',
  'physicoChemicalIssue',
  'triggeringConditions',
  'impactResult',
  'usaMocra',
  'usaMocraNote',
  'californiaProp65',
  'californiaNote',
  'chinaCsar',
  'chinaNote',
  'chinaMeaning',
  'menaGso',
  'menaNote',
];

const AUTHOR_SELECT = {
  createdBy: { select: { id: true, name: true } },
  owner: { select: { id: true, name: true } },
} as const;

/** Partages de la lignée (portés par la racine), pour l'affichage et la page de partage. */
const SHARES_SELECT = {
  select: {
    userId: true,
    canEdit: true,
    sharedByName: true,
    createdAt: true,
    user: { select: { id: true, name: true, email: true } },
  },
} as const;
const SHARING_INCLUDE = { shares: SHARES_SELECT, root: { select: { shares: SHARES_SELECT } } } as const;

/** Partages d'une formule (racine ou version) à plat, sans la forme Prisma. */
type ShareRow = { userId: string; canEdit: boolean; sharedByName: string | null; createdAt: Date; user: { id: string; name: string; email: string } };
function withShares<T extends { shares: ShareRow[]; root: { shares: ShareRow[] } | null }>(formula: T) {
  const { root, shares, ...rest } = formula;
  return { ...rest, shares: (root ? root.shares : shares) as ShareRow[] };
}

@Injectable()
export class FormulasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly regulations: RegulationsService,
    // Optionnel : absent des tests unitaires.
    @Optional() private readonly embeddings?: EmbeddingsService,
  ) {}

  async findAll(
    user: AuthUser,
    status?: 'draft' | 'completed',
    projectId?: string,
    scope: FormulaScope = 'all',
  ) {
    const hiddenSelect = { where: { userId: user.id }, select: { userId: true } } as const;
    const formulas = await this.prisma.formula.findMany({
      where: {
        AND: [scopeWhere(user, scope), visibleFormulaWhere(user)],
        ...(status ? { status } : {}),
        ...(projectId ? { projectId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        materializedAs: { select: { id: true } },
        project: { include: { client: true } },
        _count: { select: { notes: true } },
        ...AUTHOR_SELECT,
        shares: SHARES_SELECT,
        hiddenFor: hiddenSelect,
        root: { select: { shares: SHARES_SELECT, hiddenFor: hiddenSelect } },
      },
    });
    // hiddenForMe : retirée de mes listes (« supprimer pour moi ») ; seule la section admin la montre encore.
    return formulas.map(({ hiddenFor, root, ...f }) => ({
      ...withShares({ ...f, root: root ? { shares: root.shares } : null }),
      hiddenForMe: (root ? root.hiddenFor : hiddenFor).length > 0,
    }));
  }

  /** Formule visible par l'utilisateur, avec ses droits sur elle. */
  async findOne(user: AuthUser, id: string) {
    const formula = await this.prisma.formula.findFirst({
      where: { id, AND: [visibleFormulaWhere(user)] },
      include: {
        lines: { include: { material: true }, orderBy: { id: 'asc' } },
        project: { include: { client: true } },
        ...AUTHOR_SELECT,
        ...SHARING_INCLUDE,
      },
    });
    if (!formula) {
      throw new NotFoundException(`Formula "${id}" not found`);
    }
    const flat = withShares(formula);
    const canEdit =
      isAdmin(user) ||
      flat.ownerId === user.id ||
      flat.visibility === 'team' ||
      (flat.visibility === 'restricted' && flat.shares.some((s) => s.userId === user.id && s.canEdit));
    const canManage = isAdmin(user) || flat.ownerId === user.id;
    return { ...flat, access: { canEdit, canManage } };
  }

  /** Formule que l'utilisateur peut modifier : 404 s'il ne la voit pas, 403 s'il la voit en lecture seule. */
  private async findEditable(user: AuthUser, id: string) {
    const formula = await this.findOne(user, id);
    if (!formula.access.canEdit) {
      throw new ForbiddenException('Cette formule vous est partagée en lecture seule.');
    }
    return formula;
  }

  /** Materials and project referenced by a formula must belong to the same team. */
  private async assertReferences(teamId: string, dto: CreateFormulaDto) {
    // Les matières remplacées (substitutions) doivent aussi appartenir à l'équipe.
    const materialIds = [
      ...new Set(dto.lines.flatMap((line) => [line.materialId, ...(line.replacesMaterialId ? [line.replacesMaterialId] : [])])),
    ];
    const owned = await this.prisma.material.count({
      where: { id: { in: materialIds }, teamId },
    });
    if (owned !== materialIds.length) {
      throw new BadRequestException("La formule contient une matière première qui n'existe pas dans votre équipe.");
    }
    if (dto.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: dto.projectId, teamId },
        select: { id: true },
      });
      if (!project) throw new NotFoundException(`Project "${dto.projectId}" not found`);
    }
    // Un lot choisi doit être un stock de la matière de sa ligne.
    const withStock = dto.lines.filter((line) => line.stockId != null);
    if (withStock.length > 0) {
      const stocks = await this.prisma.materialStock.findMany({
        where: { id: { in: withStock.map((l) => l.stockId as number) } },
        select: { id: true, materialId: true },
      });
      const ok = new Set(stocks.map((st) => `${st.materialId}:${st.id}`));
      if (withStock.some((l) => !ok.has(`${l.materialId}:${l.stockId}`))) {
        throw new BadRequestException("Un lot choisi n'appartient pas à la matière de sa ligne.");
      }
    }
  }

  async create(user: AuthUser, dto: CreateFormulaDto) {
    await this.assertReferences(user.teamId, dto);
    // Deux créations simultanées peuvent viser le même index du mois : la contrainte unique
    // (team_id, code) en refuse une, qu'on rejoue avec l'index suivant.
    for (let attempt = 1; ; attempt++) {
      try {
        const created = await this.createOnce(user, dto);
        // Même forme que la lecture : partages et droits compris.
        return await this.findOne(user, created.id);
      } catch (err) {
        const duplicateCode =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (!duplicateCode || attempt >= 3) throw err;
      }
    }
  }

  private async createOnce(user: AuthUser, dto: CreateFormulaDto) {
    const teamId = user.teamId;

    return this.prisma.$transaction(async (tx) => {
      let rootFormulaId: string | null = null;
      let version = 1;
      let projectId = dto.projectId ?? null;
      let description = dto.description?.trim() || null;
      let finalVersionId: string | null = null;
      let startDate: Date | null = null;
      let endDate: Date | null = null;
      let code: string;
      // Une nouvelle lignée appartient à son créateur ; une version hérite de la lignée.
      let ownerId: string | null = user.id;
      let visibility: string = dto.visibility ?? defaultVisibility(dto.projectId);

      if (!dto.versionOfId) {
        code = `${await this.nextPrefix(tx, teamId)}-1`;
      } else {
        const source = await tx.formula.findFirst({
          where: { id: dto.versionOfId, AND: [editableFormulaWhere(user)] },
          select: { id: true, rootFormulaId: true, projectId: true },
        });
        if (!source) throw new NotFoundException(`Formula "${dto.versionOfId}" not found`);
        const sourceCode = (await tx.formula.findFirst({ where: { id: source.id }, select: { code: true } }))?.code;
        rootFormulaId = source.rootFormulaId ?? source.id;
        const latest = await tx.formula.aggregate({
          where: { OR: [{ id: rootFormulaId }, { rootFormulaId }] },
          _max: { version: true },
        });
        version = (latest._max.version ?? 1) + 1;
        const lineageCodes = await tx.formula.findMany({
          where: { OR: [{ id: rootFormulaId }, { rootFormulaId }] },
          select: { code: true },
        });
        const existing = new Set(lineageCodes.map((f) => f.code).filter((c): c is string => !!c));
        code = sourceCode
          ? nextFormulaCode(sourceCode, existing)
          : `${await this.nextPrefix(tx, teamId)}-${version}`;
        if (dto.projectId === undefined) projectId = source.projectId;
        // La description (résultat visé) est commune à toute la lignée.
        const root = await tx.formula.findFirst({
          where: { id: rootFormulaId },
          select: { description: true, finalVersionId: true, startDate: true, endDate: true, ownerId: true, visibility: true },
        });
        ownerId = root?.ownerId ?? null;
        visibility = root?.visibility ?? visibility;
        description = root?.description ?? description;
        finalVersionId = root?.finalVersionId ?? null;
        startDate = root?.startDate ?? null;
        endDate = root?.endDate ?? null;
      }

      return tx.formula.create({
        data: {
          teamId,
          createdById: user.id,
          createdByName: user.name,
          ownerId,
          visibility,
          name: dto.name,
          description,
          finalVersionId,
          startDate,
          endDate,
          code,
          facets: dto.facets,
          adjustments: dto.adjustments,
          totalVolumeMl: dto.totalVolumeMl ?? null,
          ifraCategory: dto.ifraCategory ?? null,
          source: 'user',
          status: dto.status ?? 'draft',
          projectId,
          rootFormulaId,
          version,
          lines: {
            create: dto.lines.map((line) => ({
              materialId: line.materialId,
              quantity: line.quantity,
              concentration: line.concentration ?? null,
              solution: line.solution ?? 0,
              replacesMaterialId: line.replacesMaterialId ?? null,
              replacesMaterialName: line.replacesMaterialName ?? null,
              stockId: line.stockId ?? null,
              grams: line.grams ?? null,
              displayName: line.displayName?.trim() || null,
              comment: line.comment?.trim() || null,
            })),
          },
        },
        include: {
          lines: { include: { material: true }, orderBy: { id: 'asc' } },
          project: { include: { client: true } },
          ...AUTHOR_SELECT,
        },
      });
    });
  }

  /** Préfixe « AAAA-MM-0000 » suivant dans l'équipe (index remis à 1 chaque mois). */
  private async nextPrefix(tx: Prisma.TransactionClient, teamId: string): Promise<string> {
    const month = formulaMonth(new Date());
    const codes = await tx.formula.findMany({
      where: { teamId, code: { startsWith: `${month}-` } },
      select: { code: true },
    });
    return nextMonthlyPrefix(month, codes.map((f) => f.code).filter((c): c is string => !!c));
  }


  async update(user: AuthUser, id: string, dto: CreateFormulaDto) {
    const teamId = user.teamId;
    const existing = await this.findEditable(user, id);
    if (existing.status === 'completed') {
      throw new ConflictException(
        'Cette formule est finalisée et ne peut plus être modifiée : dupliquez-la pour créer une nouvelle version.',
      );
    }
    await this.assertReferences(teamId, dto);
    await this.prisma.formula.update({
      where: { id },
      data: {
        name: dto.name,
        facets: dto.facets,
        adjustments: dto.adjustments,
        ...(dto.totalVolumeMl !== undefined ? { totalVolumeMl: dto.totalVolumeMl } : {}),
        ...(dto.ifraCategory !== undefined ? { ifraCategory: dto.ifraCategory } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.projectId !== undefined ? { projectId: dto.projectId } : {}),
        lines: {
          deleteMany: {},
          create: dto.lines.map((line) => ({
            materialId: line.materialId,
            quantity: line.quantity,
            concentration: line.concentration ?? null,
            solution: line.solution ?? 0,
            replacesMaterialId: line.replacesMaterialId ?? null,
            replacesMaterialName: line.replacesMaterialName ?? null,
            stockId: line.stockId ?? null,
            grams: line.grams ?? null,
            displayName: line.displayName?.trim() || null,
            comment: line.comment?.trim() || null,
          })),
        },
      },
      include: {
        lines: { include: { material: true }, orderBy: { id: 'asc' } },
        project: { include: { client: true } },
        ...AUTHOR_SELECT,
      },
    });
    return this.findOne(user, id);
  }

  /**
   * Signer une version (status completed) : seuls le propriétaire et l'administrateur le peuvent,
   * ou n'importe quel éditeur si la formule n'a pas encore de propriétaire. Le signataire devient
   * propriétaire de toute la lignée.
   */
  /** Retire la signature. Signer passe uniquement par la désignation de la version finale (markFinal). */
  async updateStatus(user: AuthUser, id: string, dto: UpdateFormulaStatusDto) {
    if (dto.status === 'completed') {
      throw new BadRequestException("Une formule se signe en la désignant version finale, depuis l'arbre des versions.");
    }
    const existing = await this.findEditable(user, id);
    if (!existing.access.canManage && existing.ownerId) {
      throw new ForbiddenException('Seul le propriétaire de la formule ou un administrateur peut retirer sa signature.');
    }
    return this.prisma.formula.update({
      where: { id },
      data: { status: dto.status, signedById: null, signedByName: null, signedAt: null },
    });
  }

  async remove(user: AuthUser, id: string) {
    const formula = await this.findOne(user, id);
    if (!formula.access.canManage) {
      throw new ForbiddenException('Seul le propriétaire de la formule ou un administrateur peut supprimer une version.');
    }
    await this.prisma.$transaction(async (tx) => {
      // Supprimer la v1 ne doit pas casser la lignée : la plus ancienne version restante devient la racine.
      if (!formula.rootFormulaId) {
        const children = await tx.formula.findMany({
          where: { rootFormulaId: id },
          orderBy: { version: 'asc' },
          select: { id: true },
        });
        if (children.length > 0) {
          const [newRoot, ...others] = children;
          await tx.formula.update({ where: { id: newRoot.id }, data: { rootFormulaId: null } });
          // Une demande de formulation liée à la v1 suit la nouvelle racine.
          await tx.formulationRequest.updateMany({ where: { formulaId: id }, data: { formulaId: newRoot.id } });
          // La discussion d'équipe est rattachée à la racine : elle suit aussi.
          await tx.formulaMessage.updateMany({ where: { rootFormulaId: id }, data: { rootFormulaId: newRoot.id } });
          // Les partages aussi.
          await tx.formulaShare.updateMany({ where: { rootFormulaId: id }, data: { rootFormulaId: newRoot.id } });
          if (others.length > 0) {
            await tx.formula.updateMany({
              where: { id: { in: others.map((c) => c.id) } },
              data: { rootFormulaId: newRoot.id },
            });
          }
        }
      }
      // Si c'était la version finale, la lignée n'en a plus.
      await tx.formula.updateMany({ where: { finalVersionId: id }, data: { finalVersionId: null } });
      await tx.formula.delete({ where: { id } });
    });
  }

  async convertToMaterial(user: AuthUser, id: string) {
    const teamId = user.teamId;
    const formula = await this.findOne(user, id);

    if (formula.lines.length === 0) {
      throw new BadRequestException(
        'La formule doit contenir au moins une matière première pour être transformée en accord réutilisable.',
      );
    }

    const totalQuantity = formula.lines.reduce((sum, line) => sum + line.quantity, 0);
    const descriptors: Record<string, number> = {};

    for (const line of formula.lines) {
      const materialDescriptors = line.material.descriptors as Record<string, number>;
      for (const [key, value] of Object.entries(materialDescriptors)) {
        descriptors[key] = (descriptors[key] ?? 0) + value * line.quantity;
      }
    }

    if (totalQuantity > 0) {
      for (const key of Object.keys(descriptors)) {
        descriptors[key] = Math.round((descriptors[key] / totalQuantity) * 100) / 100;
      }
    }

    const regulatory = this.aggregateRegulatory(formula.lines);

    try {
      const material = await this.prisma.material.create({
        data: {
          teamId,
          name: formula.name,
          descriptors,
          source: 'user',
          origin: 'synthetic',
          sourceFormulaId: formula.id,
          regulatory: (regulatory as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        },
      });
      await this.regulations.sync(teamId, [material.id]);
      this.embeddings?.requestSync(teamId);
      return material;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          `Un accord ou une matière première nommé "${formula.name}" existe déjà. Renommez la formule avant de la transformer.`,
        );
      }
      throw err;
    }
  }

  // ---------- Suppression ----------

  /** « Supprimer pour moi » : la lignée sort de mes listes, les autres la voient toujours. */
  async hideForMe(user: AuthUser, id: string) {
    const formula = await this.findOne(user, id);
    const rootFormulaId = formula.rootFormulaId ?? formula.id;
    await this.prisma.formulaHidden.upsert({
      where: { rootFormulaId_userId: { rootFormulaId, userId: user.id } },
      create: { rootFormulaId, userId: user.id },
      update: {},
    });
  }

  /** « Supprimer pour tout le monde » : toute la lignée (toutes les versions). Propriétaire ou administrateur. */
  async removeLineage(user: AuthUser, id: string) {
    const formula = await this.findOne(user, id);
    if (!formula.access.canManage) {
      throw new ForbiddenException('Seul le propriétaire de la formule ou un administrateur peut la supprimer pour tout le monde.');
    }
    const rootId = formula.rootFormulaId ?? formula.id;
    await this.prisma.$transaction(async (tx) => {
      // Les versions d'abord (elles pointent vers la racine), puis la racine : partages, notes et retraits suivent en cascade.
      await tx.formula.deleteMany({ where: { teamId: user.teamId, rootFormulaId: rootId } });
      await tx.formula.delete({ where: { id: rootId } });
    });
  }

  // ---------- Partage ----------

  /** Membres du labo à qui l'on peut partager une formule. */
  shareableMembers(user: AuthUser) {
    return this.prisma.user.findMany({
      where: { teamId: user.teamId },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Visibilité et partages de toute la lignée. Réservé au propriétaire et à l'administrateur,
   * qui peut aussi transférer la propriété (ex. départ d'un parfumeur).
   */
  async updateSharing(user: AuthUser, id: string, dto: UpdateSharingDto) {
    const formula = await this.findOne(user, id);
    if (!formula.access.canManage) {
      throw new ForbiddenException('Seul le propriétaire de la formule ou un administrateur peut gérer son partage.');
    }
    if (dto.ownerId !== undefined && dto.ownerId !== formula.ownerId && !isAdmin(user)) {
      throw new ForbiddenException('Seul un administrateur peut transférer une formule.');
    }
    const rootId = formula.rootFormulaId ?? formula.id;
    const ownerId = dto.ownerId ?? formula.ownerId;
    const shares = dto.visibility === 'restricted'
      ? [...new Map((dto.shares ?? []).filter((s) => s.userId !== ownerId).map((s) => [s.userId, s])).values()]
      : [];

    const memberIds = [ownerId, ...shares.map((s) => s.userId)].filter((v): v is string => !!v);
    const members = await this.prisma.user.count({ where: { teamId: user.teamId, id: { in: memberIds } } });
    if (members !== new Set(memberIds).size) {
      throw new BadRequestException("Une des personnes choisies ne fait pas partie de l'équipe.");
    }

    const before = new Set(formula.shares.map((s) => s.userId));
    await this.prisma.$transaction(async (tx) => {
      await tx.formula.updateMany({
        where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
        data: { visibility: dto.visibility, ownerId },
      });
      // Changer de propriétaire change aussi le signataire des versions signées (réservé à l'administrateur).
      if (ownerId && ownerId !== formula.ownerId) {
        const newOwner = await tx.user.findUnique({ where: { id: ownerId }, select: { name: true } });
        await tx.formula.updateMany({
          where: { teamId: user.teamId, status: 'completed', OR: [{ id: rootId }, { rootFormulaId: rootId }] },
          data: { signedById: ownerId, signedByName: newOwner?.name ?? null },
        });
      }
      await tx.formulaShare.deleteMany({ where: { rootFormulaId: rootId } });
      // Une personne à qui l'on (re)partage la formule la retrouve dans ses listes.
      if (shares.length > 0) {
        await tx.formulaHidden.deleteMany({ where: { rootFormulaId: rootId, userId: { in: shares.map((s) => s.userId) } } });
      }
      if (shares.length > 0) {
        await tx.formulaShare.createMany({
          data: shares.map((s) => ({
            rootFormulaId: rootId,
            userId: s.userId,
            canEdit: s.canEdit,
            sharedById: user.id,
            sharedByName: user.name,
          })),
        });
      }
      // Prévient les personnes qui viennent d'obtenir l'accès.
      const added = shares.filter((s) => !before.has(s.userId) && s.userId !== user.id);
      if (added.length > 0) {
        await tx.notification.createMany({
          data: added.map((s) => ({
            type: 'share',
            userId: s.userId,
            formulaId: rootId,
            actorName: user.name,
            excerpt: `${user.name} vous a partagé la formule « ${formula.name} »${s.canEdit ? ' (modification)' : ' (lecture)'}.`,
          })),
        });
      }
    });
    return this.findOne(user, id);
  }

  /**
   * Builds the regulatory profile of a synthetic material from its ingredients:
   * allergens and the ifraLimit are unioned/combined into a single conservative
   * figure, while the free-text notes keep per-ingredient attribution so nothing
   * gets silently merged away.
   */
  private aggregateRegulatory(
    lines: { quantity: number; material: { name: string; regulatory: unknown } }[],
  ): MaterialRegulatory | null {
    let isAllergen = false;
    let recombiRisk = false;
    const allergens = new Set<string>();
    let mostRestrictiveLimit: number | null = null;
    const notes: Partial<Record<keyof MaterialRegulatory, string[]>> = {};
    // Quantities are volumes, not percentages: the share of an ingredient is
    // its quantity over the formula total.
    const total = lines.reduce((sum, line) => sum + Math.max(line.quantity, 0), 0);

    for (const line of lines) {
      const reg = line.material.regulatory as MaterialRegulatory | null;
      if (!reg) continue;

      if (reg.isAllergen) isAllergen = true;
      if (reg.recombiRisk) recombiRisk = true;
      for (const allergen of reg.allergens ?? []) allergens.add(allergen);

      const ingredientLimit = parseIfraLimitPercent(reg.ifraLimit);
      if (ingredientLimit !== null && line.quantity > 0 && total > 0) {
        // Scale the ingredient's own limit by how concentrated it is in this
        // blend: if it's capped at X% of the final fragrance and makes up
        // Y% of this material, the material itself can't exceed X/Y%.
        const sharePercent = (line.quantity / total) * 100;
        const scaledLimit = (ingredientLimit / sharePercent) * 100;
        if (mostRestrictiveLimit === null || scaledLimit < mostRestrictiveLimit) {
          mostRestrictiveLimit = scaledLimit;
        }
      }

      for (const field of REGULATORY_NOTE_FIELDS) {
        const value = reg[field];
        if (typeof value === 'string' && value.trim()) {
          const entry = `${line.material.name} : ${value}`;
          notes[field] = notes[field] ?? [];
          if (!notes[field]!.includes(entry)) notes[field]!.push(entry);
        }
      }
    }

    const regulatory: MaterialRegulatory = {};
    if (allergens.size > 0) {
      regulatory.isAllergen = true;
      regulatory.allergens = [...allergens];
    } else if (isAllergen) {
      regulatory.isAllergen = true;
    }
    if (recombiRisk) regulatory.recombiRisk = true;
    if (mostRestrictiveLimit !== null) {
      regulatory.ifraLimit = `${mostRestrictiveLimit.toFixed(2)} %`;
    }
    for (const field of REGULATORY_NOTE_FIELDS) {
      if (notes[field]) regulatory[field] = notes[field]!.join(' ; ');
    }

    return Object.keys(regulatory).length > 0 ? regulatory : null;
  }
}
