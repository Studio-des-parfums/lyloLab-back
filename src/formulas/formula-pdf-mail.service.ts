import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { MailService } from '../mail/mail.service.js';
import { detectKind, KIND_LABEL, MAX_SHARED_FILE_BYTES, resolveRecipients, safeFileBase, sendSharedFile } from '../mail/share-file.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FormulasService } from './formulas.service.js';

export const MAX_FORMULA_PDF_BYTES = MAX_SHARED_FILE_BYTES;
const MAX_FORMULAS = 200;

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

  /** Ancienne route : le PDF d'une formule. */
  async send(user: AuthUser, id: string, userIds: string[], externalEmails: string[], pdf: Buffer, message?: string) {
    return this.sendFile(user, [id], userIds, externalEmails, { buffer: pdf, originalname: 'formule.pdf' }, message);
  }

  /**
   * Envoie une ou plusieurs formules : un PDF ou un CSV (une formule), ou un .zip (plusieurs fichiers).
   * Il faut pouvoir gérer le partage de chacune des formules.
   */
  async sendFile(
    user: AuthUser,
    formulaIds: string[],
    userIds: string[],
    externalEmails: string[],
    file: { buffer: Buffer; originalname: string },
    message?: string,
  ) {
    const kind = detectKind(file.buffer, file.originalname);
    if (!kind) throw new BadRequestException('Fichier non pris en charge : PDF, CSV, Excel ou ZIP attendu.');
    const formulaList = [...new Set(formulaIds)];
    if (!formulaList.length) throw new BadRequestException('Aucune formule à envoyer.');
    if (formulaList.length > MAX_FORMULAS) throw new BadRequestException(`${MAX_FORMULAS} formules au maximum.`);
    const { to, trace } = await resolveRecipients(this.prisma, user, userIds, externalEmails);

    const formulas = [];
    for (const id of formulaList) {
      const formula = await this.formulas.findOne(user, id);
      if (!formula.access.canManage) {
        throw new ForbiddenException("Seul le propriétaire de la formule ou un administrateur peut l'envoyer par email.");
      }
      formulas.push(formula);
    }

    const single = formulas.length === 1 ? formulas[0].name || 'Formule' : null;
    const base = safeFileBase(single ?? `formules-${new Date().toISOString().slice(0, 10)}`) || 'formule';
    const label = KIND_LABEL[kind];
    const intro = single
      ? `${user.name} vous envoie la formule « ${single} » en pièce jointe (${label}).`
      : `${user.name} vous envoie ${formulas.length} formules en pièce jointe (${label}) : ${formulas.map((f) => `« ${f.name || 'Formule'} »`).join(', ')}.`;
    const subject = single ? `Formule « ${single} » — Lylo Lab` : `${formulas.length} formules — Lylo Lab`;
    await sendSharedFile(this.mail, to, subject, intro, message, { filename: `${base}.${kind}`, content: file.buffer });
    // Trace : qui a envoyé quelles formules à qui (sans le contenu).
    this.logger.log(`Formules ${formulaList.join(', ')} envoyées en ${kind} par ${user.id} à ${trace}`);
    return { sent: to.length };
  }
}
