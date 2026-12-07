import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth-user.js';
import type { SdpIdentity } from './sdp-session.js';

/**
 * Il n'y a plus d'équipes côté utilisateur : tout le monde travaille dans un espace unique.
 * En base, les données restent rattachées à une ligne Team (le schéma l'exige) : celle
 * désignée par LYLO_TEAM_ID, sinon la plus ancienne, sinon une équipe créée au besoin.
 */
@Injectable()
export class WorkspaceService {
  private teamId: Promise<string> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  workspaceTeamId(): Promise<string> {
    this.teamId ??= this.findOrCreateTeam().catch((err) => {
      this.teamId = null;
      throw err;
    });
    return this.teamId;
  }

  private async findOrCreateTeam(): Promise<string> {
    const configured = process.env.LYLO_TEAM_ID?.trim();
    if (configured) {
      const team = await this.prisma.team.findUnique({ where: { id: configured } });
      if (!team) throw new Error(`LYLO_TEAM_ID=${configured} ne correspond à aucune équipe.`);
      return team.id;
    }
    const oldest = await this.prisma.team.findFirst({ orderBy: { createdAt: 'asc' } });
    if (oldest) return oldest.id;
    const created = await this.prisma.team.create({
      // Le code d'invitation n'est plus utilisé, mais la colonne est obligatoire et unique.
      data: { name: 'Studio des parfums', inviteCode: randomBytes(8).toString('hex') },
    });
    return created.id;
  }

  /** Crée ou met à jour l'utilisateur Lylo correspondant à un utilisateur SDP. */
  async syncUser(identity: SdpIdentity): Promise<AuthUser> {
    const teamId = await this.workspaceTeamId();
    const role = identity.isAdmin ? 'admin' : 'member';
    const select = { id: true, email: true, name: true, role: true, teamId: true } as const;

    const existing = await this.prisma.user.findUnique({ where: { email: identity.email }, select });
    if (!existing) {
      // upsert : la première visite déclenche souvent plusieurs requêtes en parallèle.
      return (await this.prisma.user.upsert({
        where: { email: identity.email },
        // Connexion par SDP uniquement : aucun mot de passe local.
        create: { email: identity.email, name: identity.name, role, teamId, passwordHash: '' },
        update: {},
        select,
      })) as AuthUser;
    }
    if (existing.name !== identity.name || existing.role !== role || existing.teamId !== teamId) {
      return (await this.prisma.user.update({
        where: { id: existing.id },
        data: { name: identity.name, role, teamId },
        select,
      })) as AuthUser;
    }
    return existing as AuthUser;
  }
}
