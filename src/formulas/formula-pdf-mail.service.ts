import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { isEmail } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FormulasService } from './formulas.service.js';

export const MAX_FORMULA_PDF_BYTES = 15 * 1024 * 1024;
const MAX_RECIPIENTS = 20;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Envoie par email le PDF d'une formule (copie de l'écran, générée par le dashboard).
 * Réservé à qui gère le partage de la formule. Destinataires : membres Lylo, et adresses saisies à la main
 * (envoi externe : clients, fournisseurs…).
 */
@Injectable()
export class FormulaPdfMailService {
  private readonly logger = new Logger(FormulaPdfMailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly formulas: FormulasService,
    private readonly mail: MailService,
  ) {}

  async send(user: AuthUser, id: string, userIds: string[], externalEmails: string[], pdf: Buffer, message?: string) {
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new BadRequestException("Le fichier reçu n'est pas un PDF.");
    }
    const ids = [...new Set(userIds)];
    const external = [...new Set(externalEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
    const invalid = external.find((e) => !isEmail(e));
    if (invalid) throw new BadRequestException(`Adresse email invalide : ${invalid}`);
    if (!ids.length && !external.length) throw new BadRequestException('Choisissez au moins un destinataire.');
    if (ids.length + external.length > MAX_RECIPIENTS) {
      throw new BadRequestException(`${MAX_RECIPIENTS} destinataires au maximum.`);
    }

    const formula = await this.formulas.findOne(user, id);
    if (!formula.access.canManage) {
      throw new ForbiddenException("Seul le propriétaire de la formule ou un administrateur peut l'envoyer par email.");
    }
    const recipients = await this.prisma.user.findMany({
      where: { id: { in: ids }, teamId: user.teamId },
      select: { id: true, email: true, name: true },
    });
    if (recipients.length !== ids.length) {
      throw new BadRequestException("Une des personnes choisies ne fait pas partie de l'équipe.");
    }

    const name = formula.name || 'Formule';
    const filename = `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'formule'}.pdf`;
    const note = message?.trim().slice(0, 2000);
    const intro = `${user.name} vous envoie la formule « ${name} » en pièce jointe (PDF).`;
    const confidential = 'Document confidentiel : merci de ne pas le transférer.';

    // Un membre aussi saisi à la main ne reçoit qu'un email.
    const to = [...new Set([...recipients.map((r) => r.email.toLowerCase()), ...external])];
    for (const email of to) {
      await this.mail.send({
        to: email,
        subject: `Formule « ${name} » — Lylo Lab`,
        text: [intro, note, confidential].filter(Boolean).join('\n\n'),
        html: [
          `<p>${escapeHtml(intro)}</p>`,
          note ? `<p style="white-space:pre-line">${escapeHtml(note)}</p>` : '',
          `<p style="color:#6b7280;font-size:12px">${escapeHtml(confidential)}</p>`,
        ].join(''),
        attachments: [{ filename, content: pdf }],
      });
    }
    // Trace : qui a envoyé quelle formule à qui (sans le contenu). Membres par id, externes par adresse.
    this.logger.log(
      `Formule ${id} envoyée en PDF par ${user.id} à ${[...recipients.map((r) => r.id), ...external.map((e) => `externe:${e}`)].join(', ')}`,
    );
    return { sent: to.length };
  }
}
