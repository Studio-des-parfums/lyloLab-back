import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { isEmail } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FormulasService } from './formulas.service.js';

export const MAX_FORMULA_PDF_BYTES = 15 * 1024 * 1024;
const MAX_RECIPIENTS = 20;
const MAX_FORMULAS = 200;

type FileKind = 'pdf' | 'csv' | 'xlsx' | 'zip';
const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', csv: 'CSV', xlsx: 'Excel', zip: 'ZIP' };

/** Type réel du fichier, d'après son contenu (le nom seul ne suffit pas pour PDF et ZIP). */
function detectKind(buffer: Buffer, name: string): FileKind | null {
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // Un .xlsx est lui-même une archive zip : on le distingue par son nom.
  if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return /\.xlsx$/i.test(name) ? 'xlsx' : 'zip';
  // CSV : texte UTF-8 sans octet nul, annoncé en .csv.
  if (/\.csv$/i.test(name) && !buffer.includes(0)) return 'csv';
  return null;
}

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
    const ids = [...new Set(userIds)];
    const external = [...new Set(externalEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
    const invalid = external.find((e) => !isEmail(e));
    if (invalid) throw new BadRequestException(`Adresse email invalide : ${invalid}`);
    if (!ids.length && !external.length) throw new BadRequestException('Choisissez au moins un destinataire.');
    if (ids.length + external.length > MAX_RECIPIENTS) {
      throw new BadRequestException(`${MAX_RECIPIENTS} destinataires au maximum.`);
    }

    const formulas = [];
    for (const id of formulaList) {
      const formula = await this.formulas.findOne(user, id);
      if (!formula.access.canManage) {
        throw new ForbiddenException("Seul le propriétaire de la formule ou un administrateur peut l'envoyer par email.");
      }
      formulas.push(formula);
    }
    const recipients = await this.prisma.user.findMany({
      where: { id: { in: ids }, teamId: user.teamId },
      select: { id: true, email: true, name: true },
    });
    if (recipients.length !== ids.length) {
      throw new BadRequestException("Une des personnes choisies ne fait pas partie de l'équipe.");
    }

    const single = formulas.length === 1 ? formulas[0].name || 'Formule' : null;
    const base = (single ?? `formules-${new Date().toISOString().slice(0, 10)}`).replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'formule';
    const filename = `${base}.${kind}`;
    const label = KIND_LABEL[kind];
    const note = message?.trim().slice(0, 2000);
    const intro = single
      ? `${user.name} vous envoie la formule « ${single} » en pièce jointe (${label}).`
      : `${user.name} vous envoie ${formulas.length} formules en pièce jointe (${label}) : ${formulas.map((f) => `« ${f.name || 'Formule'} »`).join(', ')}.`;
    const subject = single ? `Formule « ${single} » — Lylo Lab` : `${formulas.length} formules — Lylo Lab`;
    const confidential = 'Document confidentiel : merci de ne pas le transférer.';

    // Un membre aussi saisi à la main ne reçoit qu'un email.
    const to = [...new Set([...recipients.map((r) => r.email.toLowerCase()), ...external])];
    for (const email of to) {
      await this.mail.send({
        to: email,
        subject,
        text: [intro, note, confidential].filter(Boolean).join('\n\n'),
        html: [
          `<p>${escapeHtml(intro)}</p>`,
          note ? `<p style="white-space:pre-line">${escapeHtml(note)}</p>` : '',
          `<p style="color:#6b7280;font-size:12px">${escapeHtml(confidential)}</p>`,
        ].join(''),
        attachments: [{ filename, content: file.buffer }],
      });
    }
    // Trace : qui a envoyé quelles formules à qui (sans le contenu). Membres par id, externes par adresse.
    this.logger.log(
      `Formules ${formulaList.join(', ')} envoyées en ${kind} par ${user.id} à ${[...recipients.map((r) => r.id), ...external.map((e) => `externe:${e}`)].join(', ')}`,
    );
    return { sent: to.length };
  }
}
