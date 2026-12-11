import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateMaterialColumnDto, UpdateMaterialColumnDto } from './material-columns.dto.js';

@Injectable()
export class MaterialColumnsService {
  constructor(private readonly prisma: PrismaService) {}

  list(teamId: string) {
    return this.prisma.materialColumn.findMany({
      where: { teamId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, label: true, description: true, kind: true, field: true, position: true },
    });
  }

  async create(teamId: string, dto: CreateMaterialColumnDto) {
    const label = dto.label?.trim();
    if (dto.kind === 'field') {
      if (!dto.field) throw new BadRequestException('Choisissez le champ à afficher.');
      const exists = await this.prisma.materialColumn.findFirst({ where: { teamId, kind: 'field', field: dto.field } });
      if (exists) throw new BadRequestException(`La colonne « ${exists.label} » affiche déjà ce champ.`);
    } else if (!label) {
      throw new BadRequestException('Donnez un nom à la colonne.');
    }
    const finalLabel = label || dto.field!;
    if (finalLabel.toLowerCase() === 'nom') throw new BadRequestException('La colonne « Nom » existe déjà.');
    const last = await this.prisma.materialColumn.aggregate({ where: { teamId }, _max: { position: true } });
    return this.prisma.materialColumn.create({
      data: {
        teamId,
        kind: dto.kind,
        field: dto.kind === 'field' ? dto.field! : null,
        label: finalLabel,
        description: dto.description?.trim() || null,
        position: (last._max.position ?? 0) + 1,
      },
      select: { id: true, label: true, description: true, kind: true, field: true, position: true },
    });
  }

  async update(teamId: string, id: string, dto: UpdateMaterialColumnDto) {
    await this.ensure(teamId, id);
    return this.prisma.materialColumn.update({
      where: { id },
      data: {
        ...(dto.label !== undefined ? { label: dto.label.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      },
      select: { id: true, label: true, description: true, kind: true, field: true, position: true },
    });
  }

  async reorder(teamId: string, ids: string[]) {
    const columns = await this.prisma.materialColumn.findMany({ where: { teamId }, select: { id: true } });
    const known = new Set(columns.map((c) => c.id));
    if (ids.some((id) => !known.has(id))) throw new BadRequestException('Colonne inconnue.');
    await this.prisma.$transaction(
      ids.map((id, index) => this.prisma.materialColumn.update({ where: { id }, data: { position: index + 1 } })),
    );
    return this.list(teamId);
  }

  /** Deleting a custom column also drops its values from the team's materials. */
  async remove(teamId: string, id: string) {
    const column = await this.ensure(teamId, id);
    await this.prisma.$transaction([
      ...(column.kind === 'custom'
        ? [
            this.prisma.$executeRaw`UPDATE "materials" SET "custom_fields" = "custom_fields" - ${id} WHERE "team_id" = ${teamId} AND "custom_fields" ? ${id}`,
          ]
        : []),
      this.prisma.materialColumn.delete({ where: { id } }),
    ]);
    return { id };
  }

  /** Ids of the team's custom columns, to validate values sent for a material. */
  async customIds(teamId: string): Promise<Set<string>> {
    const columns = await this.prisma.materialColumn.findMany({ where: { teamId, kind: 'custom' }, select: { id: true } });
    return new Set(columns.map((c) => c.id));
  }

  private async ensure(teamId: string, id: string) {
    const column = await this.prisma.materialColumn.findFirst({ where: { id, teamId } });
    if (!column) throw new NotFoundException('Colonne introuvable.');
    return column;
  }
}
