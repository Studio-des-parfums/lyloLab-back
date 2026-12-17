import { Prisma } from '@prisma/client';
import {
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
  /** Source links entered by hand. */
  links: { title: string; url: string }[];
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
    /** "manual" when entered by hand, "sync" when computed from the material. */
    origin: string;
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

/** Stored links, cleaned: only those with an http(s) url. */
const linksOf = (value: unknown): { title: string; url: string }[] =>
  (Array.isArray(value) ? value : []).flatMap((l) =>
    l && typeof l === 'object' && typeof (l as { url?: unknown }).url === 'string'
      ? [{ title: String((l as { title?: unknown }).title ?? ''), url: (l as { url: string }).url }]
      : [],
  );

/** Fields of a create / update request, trimmed, ready for Prisma. */
const infoData = (dto: UpdateRegulationDto) => ({
  ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
  ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
  ...(dto.continent !== undefined ? { continent: dto.continent.trim() || null } : {}),
  ...(dto.country !== undefined ? { country: dto.country.trim() || null } : {}),
  ...(dto.status !== undefined ? { status: dto.status } : {}),
  ...(dto.effectiveFrom !== undefined
    ? { effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : null }
    : {}),
  ...(dto.links !== undefined
    ? {
        links: dto.links
          .map((l) => ({ title: l.title?.trim() ?? '', url: l.url.trim() }))
          .filter((l) => l.url),
      }
    : {}),
});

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
        _count: {
          select: {
            entries: { where: { material: { teamId }, origin: { not: 'removed' } } },
          },
        },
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
      links: linksOf(r.links),
      materialCount: r._count.entries,
    }));
  }

  async findOne(teamId: string, id: string): Promise<RegulationDetail> {
    const r = await this.prisma.regulation.findFirst({
      where: { id, ...visibleTo(teamId) },
      include: {
        entries: {
          // "removed" rows only hide a computed status the team took out.
          where: { material: { teamId }, origin: { not: 'removed' } },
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
      links: linksOf(r.links),
      materialCount: r.entries.length,
      materials: r.entries.map((e) => ({
        materialId: e.materialId,
        material: e.material.name,
        status: e.status,
        maxPercent: e.maxPercent,
        detail: e.detail,
        note: e.note,
        origin: e.origin,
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

  /**
   * Limits entered by hand, used to check formulas: every entry of the team's
   * custom regulations, and the manual entries added to official ones.
   */
  async customLimits(teamId: string) {
    const entries = await this.prisma.regulationEntry.findMany({
      where: {
        maxPercent: { not: null },
        OR: [
          { regulation: { teamId } },
          { regulation: { teamId: null }, origin: 'manual', material: { teamId } },
        ],
      },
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

  async create(teamId: string, dto: CreateRegulationDto) {
    const r = await this.prisma.regulation.create({
      data: { teamId, ...infoData(dto), name: dto.name.trim() },
    });
    return this.findOne(teamId, r.id);
  }

  /** Every visible regulation can be edited, the official ones included. */
  async update(teamId: string, id: string, dto: UpdateRegulationDto) {
    await this.findVisible(teamId, id);
    await this.prisma.regulation.update({ where: { id }, data: infoData(dto) });
    return this.findOne(teamId, id);
  }

  async remove(teamId: string, id: string) {
    await this.findVisible(teamId, id);
    await this.prisma.regulation.delete({ where: { id } });
  }

  /** A regulation the team can change: any visible one. */
  private async findVisible(teamId: string, id: string) {
    const regulation = await this.prisma.regulation.findFirst({
      where: { id, ...visibleTo(teamId) },
    });
    if (!regulation)
      throw new NotFoundException(`Réglementation "${id}" introuvable`);
    return regulation;
  }

  /**
   * Adds or edits a material entered by hand. On an official regulation the
   * manual entry replaces the computed one, and the sync leaves it alone.
   */
  async upsertEntry(teamId: string, id: string, dto: UpsertEntryDto) {
    await this.findVisible(teamId, id);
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
      // The limit entered by hand replaces the IFRA Standard's limits.
      ifra: Prisma.DbNull,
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

  /**
   * Removes a material. On an official regulation the row is kept as
   * "removed", so the sync does not bring the computed status back.
   */
  async removeEntry(teamId: string, id: string, materialId: string) {
    const regulation = await this.findVisible(teamId, id);
    if (regulation.teamId === null) {
      await this.prisma.regulationEntry.updateMany({
        where: { regulationId: id, materialId, material: { teamId } },
        data: {
          origin: 'removed',
          status: 'Retirée',
          maxPercent: null,
          ifra: Prisma.DbNull,
        },
      });
    } else {
      await this.prisma.regulationEntry.deleteMany({
        where: { regulationId: id, materialId, material: { teamId } },
      });
    }
    return this.findOne(teamId, id);
  }
}
