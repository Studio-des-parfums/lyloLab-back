import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildMaterialsTable } from './import/materials-export.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { RegulationsService } from '../regulations/regulations.service.js';
import type { UpdateMaterialDto } from './dto/update-material.dto.js';
import type {
  CreateMaterialStockDto,
  UpdateMaterialStockDto,
} from './dto/material-stock.dto.js';

const MANUAL_STOCK_SOURCE = 'manual';

function cleanText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const text = value?.trim();
  return text ? text : null;
}

function cleanDescriptors(
  descriptors: Record<string, number>,
): Record<string, number> {
  const cleaned: Record<string, number> = {};
  for (const [key, value] of Object.entries(descriptors)) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) cleaned[key] = number;
  }
  return cleaned;
}

@Injectable()
export class MaterialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly regulations: RegulationsService,
    // Optionnel : absent des tests unitaires.
    @Optional() private readonly embeddings?: EmbeddingsService,
  ) {}

  async createMinimal(teamId: string, input: { name: string; casNumber?: string | null }[]) {
    // Un même nom ne donne qu'une MP (le nom est unique dans l'équipe).
    const wanted = new Map<string, { name: string; casNumber: string | null }>();
    for (const m of input) {
      const name = m.name.trim();
      if (name && !wanted.has(name.toLowerCase())) {
        wanted.set(name.toLowerCase(), { name, casNumber: m.casNumber?.trim() || null });
      }
    }
    const names = [...wanted.values()].map((m) => m.name);
    const existing = await this.prisma.material.findMany({ where: { teamId, name: { in: names } }, select: { name: true } });
    const taken = new Set(existing.map((m) => m.name.toLowerCase()));
    const toCreate = [...wanted.values()].filter((m) => !taken.has(m.name.toLowerCase()));

    if (toCreate.length > 0) {
      await this.prisma.material.createMany({
        data: toCreate.map((m) => ({ teamId, name: m.name, casNumber: m.casNumber, descriptors: {}, source: 'formula-import' })),
        skipDuplicates: true,
      });
      const created = await this.prisma.material.findMany({
        where: { teamId, name: { in: toCreate.map((m) => m.name) } },
        select: { id: true },
      });
      // Avec un CAS, la réglementation connue (IFRA, allergènes) peut déjà être rattachée.
      await this.regulations.sync(teamId, created.map((m) => m.id));
      this.embeddings?.requestSync(teamId);
    }
    return this.prisma.material.findMany({
      where: { teamId, name: { in: names } },
      include: { stocks: { orderBy: { id: 'asc' } } },
    });
  }

  findAll(teamId: string, search?: string) {
    return this.prisma.material.findMany({
      where: { teamId, ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}) },
      include: { stocks: { orderBy: { id: 'asc' } } },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(teamId: string, id: string) {
    const material = await this.prisma.material.findFirst({
      where: { id, teamId },
      include: {
        stocks: { orderBy: { id: 'asc' } },
        sourceFormula: {
          include: { lines: { include: { material: true } } },
        },
      },
    });
    if (!material) {
      throw new NotFoundException(`Material "${id}" not found`);
    }
    return material;
  }

  async update(teamId: string, id: string, dto: UpdateMaterialDto) {
    await this.ensureMaterial(teamId, id);
    const customFields = dto.customFields !== undefined ? await this.mergeCustomFields(teamId, id, dto.customFields) : undefined;

    try {
      const updated = await this.prisma.material.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.mpNumber !== undefined
            ? { mpNumber: cleanText(dto.mpNumber) ?? null }
            : {}),
          ...(dto.casNumber !== undefined
            ? { casNumber: cleanText(dto.casNumber) ?? null }
            : {}),
          ...(dto.femaNumber !== undefined
            ? { femaNumber: cleanText(dto.femaNumber) ?? null }
            : {}),
          ...(dto.family !== undefined
            ? { family: cleanText(dto.family) ?? null }
            : {}),
          ...(dto.sensation !== undefined
            ? { sensation: cleanText(dto.sensation) ?? null }
            : {}),
          ...(dto.weight !== undefined ? { weight: dto.weight } : {}),
          ...(dto.subjectivePower !== undefined
            ? { subjectivePower: dto.subjectivePower }
            : {}),
          ...(dto.descriptors !== undefined
            ? { descriptors: cleanDescriptors(dto.descriptors) }
            : {}),
          ...(dto.origin !== undefined ? { origin: dto.origin } : {}),
          ...(dto.nature !== undefined ? { nature: dto.nature } : {}),
          ...(dto.ifraCat4 !== undefined
            ? { ifraCat4: cleanText(dto.ifraCat4) ?? null }
            : {}),
          ...(dto.cosmeticRegulation !== undefined
            ? { cosmeticRegulation: cleanText(dto.cosmeticRegulation) ?? null }
            : {}),
          ...(dto.allergens !== undefined
            ? { allergens: cleanText(dto.allergens) ?? null }
            : {}),
          ...(dto.flavor !== undefined
            ? { flavor: cleanText(dto.flavor) ?? null }
            : {}),
          ...(dto.flavorRestriction !== undefined
            ? { flavorRestriction: cleanText(dto.flavorRestriction) ?? null }
            : {}),
          ...(dto.adjacentNote !== undefined
            ? { adjacentNote: cleanText(dto.adjacentNote) ?? null }
            : {}),
          ...(dto.regulation !== undefined
            ? { regulation: cleanText(dto.regulation) ?? null }
            : {}),
          ...(dto.freeNote !== undefined
            ? { freeNote: cleanText(dto.freeNote) ?? null }
            : {}),
          ...(dto.visualAspect !== undefined
            ? { visualAspect: cleanText(dto.visualAspect) ?? null }
            : {}),
          ...(dto.flashPoint !== undefined
            ? { flashPoint: cleanText(dto.flashPoint) ?? null }
            : {}),
          ...(dto.physicochemicalState !== undefined
            ? { physicochemicalState: cleanText(dto.physicochemicalState) ?? null }
            : {}),
          ...(dto.waterBase !== undefined ? { waterBase: dto.waterBase } : {}),
          ...(customFields !== undefined ? { customFields } : {}),
          ...(dto.originCountries !== undefined
            ? {
                originCountries:
                  dto.originCountries === null
                    ? Prisma.JsonNull
                    : [...new Set(dto.originCountries.map((c) => c.trim()).filter(Boolean))],
              }
            : {}),
          ...(dto.regulatory !== undefined
            ? {
                regulatory:
                  dto.regulatory === null
                    ? Prisma.JsonNull
                    : (dto.regulatory as Prisma.InputJsonValue),
              }
            : {}),
        },
        include: { stocks: { orderBy: { id: 'asc' } } },
      });
      // Keep the material ↔ regulation links in step with its regulatory data.
      if (dto.regulatory !== undefined || dto.flavorRestriction !== undefined) {
        await this.regulations.sync(teamId, [id]);
      }
      this.embeddings?.requestSync(teamId);
      return updated;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const target = String((err.meta as { target?: unknown } | undefined)?.target ?? '');
        throw new ConflictException(
          target.includes('mp_number') || target.includes('mpNumber')
            ? `Le N° MP "${dto.mpNumber}" est déjà utilisé par une autre matière première.`
            : `Une matière première nommée "${dto.name}" existe déjà.`,
        );
      }
      throw err;
    }
  }

  async exportTable(teamId: string, ids: string[], columns: string[]) {
    const materials = await this.prisma.material.findMany({
      where: { teamId, ...(ids.length > 0 ? { id: { in: ids } } : {}) },
      include: { stocks: { orderBy: { id: 'asc' } } },
      orderBy: { name: 'asc' },
    });
    const custom = await this.prisma.materialColumn.findMany({ where: { teamId, kind: 'custom' }, select: { id: true, label: true } });
    return buildMaterialsTable(materials, columns, new Map(custom.map((c) => [c.id, c.label])));
  }

  /** Values of custom columns: only the team's custom columns; an empty value removes it. */
  private async mergeCustomFields(teamId: string, id: string, values: Record<string, string | null>) {
    const columns = await this.prisma.materialColumn.findMany({ where: { teamId, kind: 'custom' }, select: { id: true } });
    const known = new Set(columns.map((c) => c.id));
    const unknown = Object.keys(values).filter((key) => !known.has(key));
    if (unknown.length > 0) throw new BadRequestException('Colonne inconnue pour cette équipe.');
    const current = await this.prisma.material.findUniqueOrThrow({ where: { id }, select: { customFields: true } });
    const merged: Record<string, string> = { ...((current.customFields as Record<string, string> | null) ?? {}) };
    for (const [key, value] of Object.entries(values)) {
      const text = typeof value === 'string' ? value.trim() : '';
      if (text) merged[key] = text.slice(0, 2000);
      else delete merged[key];
    }
    return merged;
  }

  async createStock(teamId: string, materialId: string, dto: CreateMaterialStockDto) {
    const material = await this.ensureMaterial(teamId, materialId);

    await this.prisma.materialStock.create({
      data: {
        materialId,
        // Plus de désignation saisie : la colonne garde le nom de la matière, comme à l'import.
        label: material.name,
        supplier: cleanText(dto.supplier) ?? null,
        location: cleanText(dto.location) ?? null,
        stockGrams: dto.stockGrams ?? null,
        stockNote: cleanText(dto.stockNote) ?? null,
        pricePerKg: dto.pricePerKg ?? null,
        batchNumber: cleanText(dto.batchNumber) ?? null,
        source: MANUAL_STOCK_SOURCE,
      },
    });

    return this.findMaterialWithStocks(materialId);
  }

  async updateStock(
    teamId: string,
    materialId: string,
    stockId: number,
    dto: UpdateMaterialStockDto,
  ) {
    await this.ensureStock(teamId, materialId, stockId);

    await this.prisma.materialStock.update({
      where: { id: stockId },
      data: {
        ...(dto.supplier !== undefined
          ? { supplier: cleanText(dto.supplier) ?? null }
          : {}),
        ...(dto.location !== undefined
          ? { location: cleanText(dto.location) ?? null }
          : {}),
        ...(dto.stockGrams !== undefined ? { stockGrams: dto.stockGrams } : {}),
        ...(dto.stockNote !== undefined
          ? { stockNote: cleanText(dto.stockNote) ?? null }
          : {}),
        ...(dto.pricePerKg !== undefined ? { pricePerKg: dto.pricePerKg } : {}),
        ...(dto.batchNumber !== undefined
          ? { batchNumber: cleanText(dto.batchNumber) ?? null }
          : {}),
      },
    });

    return this.findMaterialWithStocks(materialId);
  }

  async deleteStock(teamId: string, materialId: string, stockId: number) {
    await this.ensureStock(teamId, materialId, stockId);
    await this.prisma.materialStock.delete({ where: { id: stockId } });
    return this.findMaterialWithStocks(materialId);
  }

  private async ensureMaterial(teamId: string, id: string) {
    const material = await this.prisma.material.findFirst({
      where: { id, teamId },
      select: { id: true, name: true },
    });
    if (!material) {
      throw new NotFoundException(`Material "${id}" not found`);
    }
    return material;
  }

  private async ensureStock(teamId: string, materialId: string, stockId: number) {
    await this.ensureMaterial(teamId, materialId);
    const stock = await this.prisma.materialStock.findUnique({
      where: { id: stockId },
      select: { id: true, materialId: true },
    });
    if (!stock || stock.materialId !== materialId) {
      throw new NotFoundException(
        `Stock "${stockId}" not found for material "${materialId}"`,
      );
    }
    return stock;
  }

  private async findMaterialWithStocks(id: string) {
    const material = await this.prisma.material.findUnique({
      where: { id },
      include: { stocks: { orderBy: { id: 'asc' } } },
    });
    if (!material) {
      throw new NotFoundException(`Material "${id}" not found`);
    }
    return material;
  }
}
