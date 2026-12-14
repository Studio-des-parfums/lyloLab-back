import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { MailService } from '../mail/mail.service.js';
import { detectKind, KIND_LABEL, resolveRecipients, sendSharedFile } from '../mail/share-file.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MAX_MATERIALS = 5000;

/** Envoi par email d'un export de matières premières (PDF, CSV ou Excel, une matière par ligne). */
@Injectable()
export class MaterialsShareService {
  private readonly logger = new Logger(MaterialsShareService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async sendFile(
    user: AuthUser,
    materialIds: string[],
    userIds: string[],
    externalEmails: string[],
    file: { buffer: Buffer; originalname: string },
    message?: string,
  ) {
    const kind = detectKind(file.buffer, file.originalname);
    if (!kind || kind === 'zip') throw new BadRequestException('Fichier non pris en charge : PDF, CSV ou Excel attendu.');
    const ids = [...new Set(materialIds)];
    if (!ids.length) throw new BadRequestException('Aucune matière première à envoyer.');
    if (ids.length > MAX_MATERIALS) throw new BadRequestException(`${MAX_MATERIALS} matières premières au maximum.`);
    // Seules les matières de l'équipe peuvent être partagées.
    const count = await this.prisma.material.count({ where: { id: { in: ids }, teamId: user.teamId } });
    if (count !== ids.length) throw new BadRequestException("Une des matières premières ne fait pas partie de l'équipe.");
    const { to, trace } = await resolveRecipients(this.prisma, user, userIds, externalEmails);

    const label = KIND_LABEL[kind];
    const n = `${ids.length} matière${ids.length > 1 ? 's' : ''} première${ids.length > 1 ? 's' : ''}`;
    await sendSharedFile(
      this.mail,
      to,
      `${n} — Lylo Lab`,
      `${user.name} vous envoie ${n} en pièce jointe (${label}).`,
      message,
      { filename: `matieres-premieres-${new Date().toISOString().slice(0, 10)}.${kind}`, content: file.buffer },
    );
    this.logger.log(`${ids.length} matières premières envoyées en ${kind} par ${user.id} à ${trace}`);
    return { sent: to.length };
  }
}
