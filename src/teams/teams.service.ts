import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Membres connus : les utilisateurs SDP déjà venus sur Lylo-lab. */
  async current(user: AuthUser) {
    const members = await this.prisma.user.findMany({
      where: { teamId: user.teamId },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
      orderBy: { name: 'asc' },
    });
    return { members };
  }
}
