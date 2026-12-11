import { Prisma } from '@prisma/client';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { syncOfficialRegulations } from './regulation-sync.js';
import { ifraAmendmentOf, type IfraEntry } from './regulation-rules.js';
import { explodeAccords, type AccordLine } from './accord-composition.js';
import type {
  CreateRegulationDto,
  UpdateRegulationDto,
  UpsertEntryDto,
} from './dto/regulation.dto.js';

export interface RegulationSummary {
  id: string;
  name: string;
  description: string | null;
  custom: boolean;
  continent: string | null;
  country: string | null;
  effectiveFrom: Date | null;
  status: string;
  materialCount: number;
}

export interface RegulationDetail extends RegulationSummary {
  materials: {
    materialId: string;
    material: string;
    status: string;
    maxPercent: number | null;
    detail: string | null;
    note: string | null;
    /** IFRA regulations: the Standard the material is linked to. */
    ifra: IfraEntry | null;
  }[];
  /** IFRA regulations: every Standard of the amendment. */
  ifraStandards: {
    id: number;
    name: string;
    casNumbers: string[];
    type: string;
    reason: string | null;
    publishedIn: number | null;
    limits: unknown;
    newCreation: Date | null;
    existingCreation: Date | null;
    page: number | null;
  }[];
  substances: { name: string; casNumber: string | null }[];
  sources: {
    ref: number;
    jurisdiction: string;
    organisation: string;
    title: string;
    date: string;
    url: string;
    usage: string | null;
  }[];
}

/** Regulations visible to a team: the official ones and its own. */
const visibleTo = (teamId: string) => ({ OR: [{ teamId: null }, { teamId }] });

@Injectable()
export class RegulationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(teamId: string): Promise<RegulationSummary[]> {
    const regulations = await this.prisma.regulation.findMany({
      where: visibleTo(teamId),
      orderBy: [{ createdAt: 'asc' }],
      include: {
        // Entries are counted for this team's materials only.
        _count: { select: { entries: { where: { material: { teamId } } } } },
      },
    });
    return regulations.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      custom: r.teamId !== null,
      continent: r.continent,
      country: r.country,
      effectiveFrom: r.effectiveFrom,
      status: r.status,
      materialCount: r._count.entries,
    }));
  }

  async findOne(teamId: string, id: string): Promise<RegulationDetail> {
    const r = await this.prisma.regulation.findFirst({
      where: { id, ...visibleTo(teamId) },
      include: {
        entries: {
          where: { material: { teamId } },
          include: { material: { select: { name: true } } },
          orderBy: { material: { name: 'asc' } },
        },
        substances: {
          select: { name: true, casNumber: true },
          orderBy: { name: 'asc' },
        },
        sources: {
          include: { source: true },
          orderBy: { source: { ref: 'asc' } },
        },
      },
    });
    if (!r) throw new NotFoundException(`Réglementation "${id}" introuvable`);
    const amendment = r.code ? ifraAmendmentOf(r.code) : null;
    const ifraStandards =
      amendment === null
        ? []
        : await this.prisma.ifraStandard.findMany({
            where: { amendment },
            orderBy: { name: 'asc' },
            omit: { amendment: true },
          });
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      custom: r.teamId !== null,
      continent: r.continent,
      country: r.country,
      effectiveFrom: r.effectiveFrom,
      status: r.status,
      materialCount: r.entries.length,
      materials: r.entries.map((e) => ({
        materialId: e.materialId,
        material: e.material.name,
        status: e.status,
        maxPercent: e.maxPercent,
        detail: e.detail,
        note: e.note,
        ifra: (e.ifra as IfraEntry | null) ?? null,
      })),
      ifraStandards: ifraStandards.map((s) => ({
        ...s,
        casNumbers: s.casNumbers as string[],
      })),
      substances: r.substances,
      sources: r.sources.map(({ source: { id: _id, ...source } }) => source),
    };
  }

  /** Limits of every custom regulation, used to check formulas. */
  async customLimits(teamId: string) {
    const entries = await this.prisma.regulationEntry.findMany({
      where: { regulation: { teamId }, maxPercent: { not: null } },
      select: {
        materialId: true,
        maxPercent: true,
        regulation: { select: { id: true, name: true } },
      },
    });
    return entries.map((e) => ({
      regulationId: e.regulation.id,
      regulation: e.regulation.name,
      materialId: e.materialId,
      maxPercent: e.maxPercent!,
    }));
  }

  /**
   * IFRA Standard of each of the team's materials, for the IFRA amendment in
   * force (the most recent "ifra-N" regulation in force), used by formulas to
   * read the limit of their product category.
   */
  async ifraLimits(teamId: string) {
    const regulations = await this.prisma.regulation.findMany({
      where: { teamId: null, status: 'in_force', code: { startsWith: 'ifra-' } },
      select: { id: true, code: true },
    });
    const current = regulations
      .map((r) => ({ ...r, amendment: ifraAmendmentOf(r.code!) }))
      .filter((r) => r.amendment !== null)
      .sort((a, b) => b.amendment! - a.amendment!)[0];
    const accords = await this.accordCompositions(teamId);
    if (!current) return { amendment: null, materials: [], accords };
    const entries = await this.prisma.regulationEntry.findMany({
      where: {
        regulationId: current.id,
        material: { teamId },
        ifra: { not: Prisma.DbNull },
      },
      select: { materialId: true, ifra: true },
    });
    return {
      amendment: current.amendment,
      materials: entries.map((e) => ({
        materialId: e.materialId,
        ...(e.ifra as unknown as IfraEntry),
      })),
      accords,
    };
  }

  /**
   * Composition of the team's accords (materials made from a formula):
   * the direct ingredients for display, and the pure materials once nested
   * accords are exploded, so IFRA limits can be summed per substance.
   */
  private async accordCompositions(teamId: string) {
    const accordMaterials = await this.prisma.material.findMany({
      where: { teamId, sourceFormulaId: { not: null } },
      select: {
        id: true,
        sourceFormula: {
          select: {
            id: true,
            name: true,
            lines: {
              select: {
                materialId: true,
                quantity: true,
                concentration: true,
                material: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    const lines = new Map<string, AccordLine[]>();
    for (const accord of accordMaterials) {
      if (accord.sourceFormula) lines.set(accord.id, accord.sourceFormula.lines);
    }
    const exploded = explodeAccords(lines);
    return accordMaterials
      .filter((accord) => accord.sourceFormula)
      .map((accord) => {
        const formula = accord.sourceFormula!;
        const total = formula.lines.reduce((sum, l) => sum + Math.max(l.quantity, 0), 0);
        return {
          materialId: accord.id,
          formulaId: formula.id,
          formulaName: formula.name,
          ingredients: formula.lines.map((l) => ({
            materialId: l.materialId,
            name: l.material.name,
            percent: total > 0 ? (l.quantity / total) * 100 : 0,
            concentration: l.concentration,
          })),
          components: exploded.get(accord.id) ?? [],
        };
      });
  }

  /** Recomputes the official regulations of the team's materials. */
  sync(teamId: string, materialIds?: string[]) {
    return syncOfficialRegulations(this.prisma, teamId, materialIds);
  }

  private async findCustom(teamId: string, id: string) {
    const regulation = await this.prisma.regulation.findFirst({
      where: { id, ...visibleTo(teamId) },
    });
    if (!regulation)
      throw new NotFoundException(`Réglementation "${id}" introuvable`);
    if (regulation.teamId === null) {
      throw new ForbiddenException(
        'Les réglementations officielles se mettent à jour depuis les fiches des matières.',
      );
    }
    return regulation;
  }

  async create(teamId: string, dto: CreateRegulationDto) {
    const r = await this.prisma.regulation.create({
      data: {
        teamId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        continent: dto.continent?.trim() || null,
        country: dto.country?.trim() || null,
      },
    });
    return this.findOne(teamId, r.id);
  }

  async update(teamId: string, id: string, dto: UpdateRegulationDto) {
    await this.findCustom(teamId, id);
    await this.prisma.regulation.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.continent !== undefined
          ? { continent: dto.continent.trim() || null }
          : {}),
        ...(dto.country !== undefined
          ? { country: dto.country.trim() || null }
          : {}),
      },
    });
    return this.findOne(teamId, id);
  }

  async remove(teamId: string, id: string) {
    await this.findCustom(teamId, id);
    await this.prisma.regulation.delete({ where: { id } });
  }

  async upsertEntry(teamId: string, id: string, dto: UpsertEntryDto) {
    await this.findCustom(teamId, id);
    const material = await this.prisma.material.findFirst({
      where: { id: dto.materialId, teamId },
    });
    if (!material) throw new NotFoundException('Matière introuvable');
    // null in the request bans the material.
    const maxPercent = dto.maxPercent ?? 0;
    const data = {
      maxPercent,
      status: maxPercent === 0 ? 'Interdite' : `Max ${maxPercent} %`,
      note: dto.note?.trim() || null,
      origin: 'manual',
    };
    await this.prisma.regulationEntry.upsert({
      where: {
        regulationId_materialId: {
          regulationId: id,
          materialId: dto.materialId,
        },
      },
      create: { regulationId: id, materialId: dto.materialId, ...data },
      update: data,
    });
    return this.findOne(teamId, id);
  }

  async removeEntry(teamId: string, id: string, materialId: string) {
    await this.findCustom(teamId, id);
    await this.prisma.regulationEntry.deleteMany({
      where: { regulationId: id, materialId },
    });
    return this.findOne(teamId, id);
  }
}
