import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateExternalContactDto, UpdateExternalContactDto } from './external-contacts.dto.js';

const SELECT = { id: true, email: true, name: true, createdAt: true } as const;
const clean = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);

/** Répertoire de destinataires externes, propre à chaque personne : nul autre ne le voit. */
@Injectable()
export class ExternalContactsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.externalContact.findMany({ where: { userId }, select: SELECT, orderBy: [{ name: 'asc' }, { email: 'asc' }] });
  }

  async create(userId: string, dto: CreateExternalContactDto) {
    try {
      return await this.prisma.externalContact.create({
        data: { userId, email: dto.email.trim().toLowerCase(), name: clean(dto.name) },
        select: SELECT,
      });
    } catch (err) {
      throw this.duplicate(err);
    }
  }

  async update(userId: string, id: string, dto: UpdateExternalContactDto) {
    await this.ensure(userId, id);
    try {
      return await this.prisma.externalContact.update({
        where: { id },
        data: {
          ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() } : {}),
          ...(dto.name !== undefined ? { name: clean(dto.name) } : {}),
        },
        select: SELECT,
      });
    } catch (err) {
      throw this.duplicate(err);
    }
  }

  async remove(userId: string, id: string) {
    await this.ensure(userId, id);
    await this.prisma.externalContact.delete({ where: { id } });
    return { id };
  }

  private async ensure(userId: string, id: string) {
    const found = await this.prisma.externalContact.findFirst({ where: { id, userId }, select: { id: true } });
    if (!found) throw new NotFoundException('Destinataire introuvable.');
  }

  private duplicate(err: unknown) {
    return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
      ? new ConflictException('Cette adresse est déjà dans votre répertoire.')
      : err;
  }
}
