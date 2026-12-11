import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateClientDto } from './dto/create-client.dto.js';
import type { UpdateClientDto } from './dto/update-client.dto.js';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(teamId: string) {
    return this.prisma.client.findMany({
      where: { teamId },
      orderBy: { createdAt: 'desc' },
      include: { projects: { orderBy: { name: 'asc' } } },
    });
  }

  async findOne(teamId: string, id: string) {
    const client = await this.prisma.client.findFirst({
      where: { id, teamId },
      include: { projects: { orderBy: { name: 'asc' } } },
    });
    if (!client) {
      throw new NotFoundException(`Client "${id}" not found`);
    }
    return client;
  }

  create(teamId: string, dto: CreateClientDto) {
    return this.prisma.client.create({
      data: {
        teamId,
        company: dto.company,
        contactFirstName: dto.contactFirstName,
        contactLastName: dto.contactLastName,
        contactEmail: dto.contactEmail,
        contactPhone: dto.contactPhone,
      },
    });
  }

  async update(teamId: string, id: string, dto: UpdateClientDto) {
    await this.findOne(teamId, id);
    return this.prisma.client.update({ where: { id }, data: dto });
  }

  /**
   * Supprime le client et ses projets (admin seulement). Les formules sont gardées, détachées
   * de leurs projets (clé étrangère en SET NULL) ; les demandes de formulation perdent le lien.
   */
  async remove(teamId: string, id: string) {
    await this.findOne(teamId, id);
    await this.prisma.$transaction(async (tx) => {
      const projects = await tx.project.findMany({ where: { clientId: id, teamId }, select: { id: true } });
      const projectIds = projects.map((p) => p.id);
      await tx.formulationRequest.updateMany({
        where: { teamId, OR: [{ clientId: id }, { projectId: { in: projectIds } }] },
        data: { clientId: null, projectId: null },
      });
      await tx.client.delete({ where: { id } });
    });
    return { id };
  }
}
