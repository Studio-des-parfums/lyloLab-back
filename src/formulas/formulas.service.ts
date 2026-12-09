import {
  BadRequestException,
  ConflictException,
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

const AUTHOR_SELECT = { createdBy: { select: { id: true, name: true } } } as const;

@Injectable()
export class FormulasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly regulations: RegulationsService,
    // Optionnel : absent des tests unitaires.
    @Optional() private readonly embeddings?: EmbeddingsService,
  ) {}

  findAll(teamId: string, status?: 'draft' | 'completed', projectId?: string) {
    return this.prisma.formula.findMany({
      where: {
        teamId,
        ...(status ? { status } : {}),
        ...(projectId ? { projectId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        materializedAs: { select: { id: true } },
        project: { include: { client: true } },
        _count: { select: { notes: true } },
        ...AUTHOR_SELECT,
      },
    });
  }

  async findOne(teamId: string, id: string) {
    const formula = await this.prisma.formula.findFirst({
      where: { id, teamId },
      include: {
        lines: { include: { material: true } },
        project: { include: { client: true } },
        ...AUTHOR_SELECT,
      },
    });
    if (!formula) {
      throw new NotFoundException(`Formula "${id}" not found`);
    }
    return formula;
  }

  /** Materials and project referenced by a formula must belong to the same team. */
  private async assertReferences(teamId: string, dto: CreateFormulaDto) {
    const materialIds = [...new Set(dto.lines.map((line) => line.materialId))];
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
  }

  async create(user: AuthUser, dto: CreateFormulaDto) {
    await this.assertReferences(user.teamId, dto);
    // Deux créations simultanées peuvent viser le même index du mois : la contrainte unique
    // (team_id, code) en refuse une, qu'on rejoue avec l'index suivant.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.createOnce(user, dto);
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

      if (!dto.versionOfId) {
        code = `${await this.nextPrefix(tx, teamId)}-1`;
      } else {
        const source = await tx.formula.findFirst({
          where: { id: dto.versionOfId, teamId },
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
          select: { description: true, finalVersionId: true, startDate: true, endDate: true },
        });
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
            })),
          },
        },
        include: {
          lines: { include: { material: true } },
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


  async update(teamId: string, id: string, dto: CreateFormulaDto) {
    const existing = await this.findOne(teamId, id);
    if (existing.status === 'completed') {
      throw new ConflictException(
        'Cette formule est finalisée et ne peut plus être modifiée : dupliquez-la pour créer une nouvelle version.',
      );
    }
    await this.assertReferences(teamId, dto);
    return this.prisma.formula.update({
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
          })),
        },
      },
      include: {
        lines: { include: { material: true } },
        project: { include: { client: true } },
        ...AUTHOR_SELECT,
      },
    });
  }

  async updateStatus(teamId: string, id: string, dto: UpdateFormulaStatusDto) {
    const existing = await this.findOne(teamId, id);
    if (dto.status === 'completed' && !existing.ifraCategory) {
      throw new BadRequestException(
        'Choisissez la catégorie IFRA du produit avant de finaliser la formule.',
      );
    }
    return this.prisma.formula.update({
      where: { id },
      data: { status: dto.status },
    });
  }

  async remove(teamId: string, id: string) {
    const formula = await this.findOne(teamId, id);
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

  async convertToMaterial(teamId: string, id: string) {
    const formula = await this.findOne(teamId, id);

    if (formula.lines.length === 0) {
      throw new BadRequestException(
        'La formule doit contenir au moins une matière première pour être convertie.',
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
          `Une matière première nommée "${formula.name}" existe déjà. Renommez la formule avant de la convertir.`,
        );
      }
      throw err;
    }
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

    for (const line of lines) {
      const reg = line.material.regulatory as MaterialRegulatory | null;
      if (!reg) continue;

      if (reg.isAllergen) isAllergen = true;
      if (reg.recombiRisk) recombiRisk = true;
      for (const allergen of reg.allergens ?? []) allergens.add(allergen);

      const ingredientLimit = parseIfraLimitPercent(reg.ifraLimit);
      if (ingredientLimit !== null && line.quantity > 0) {
        // Scale the ingredient's own limit by how concentrated it is in this
        // blend: if it's capped at X% of the final fragrance and makes up
        // Y% of this material, the material itself can't exceed X/Y%.
        const scaledLimit = (ingredientLimit / line.quantity) * 100;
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
