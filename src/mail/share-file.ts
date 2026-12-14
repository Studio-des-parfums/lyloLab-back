import { BadRequestException } from '@nestjs/common';
import { isEmail } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MailService } from './mail.service.js';

/** Fichiers partagés depuis le dashboard (formules, matières premières) : envoi par email en pièce jointe. */

export const MAX_SHARED_FILE_BYTES = 15 * 1024 * 1024;
const MAX_RECIPIENTS = 20;

export type FileKind = 'pdf' | 'csv' | 'xlsx' | 'zip';
export const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', csv: 'CSV', xlsx: 'Excel', zip: 'ZIP' };

/** Type réel du fichier, d'après son contenu (le nom seul ne suffit pas pour PDF et ZIP). */
export function detectKind(buffer: Buffer, name: string): FileKind | null {
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // Un .xlsx est lui-même une archive zip : on le distingue par son nom.
  if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return /\.xlsx$/i.test(name) ? 'xlsx' : 'zip';
  // CSV : texte UTF-8 sans octet nul, annoncé en .csv.
  if (/\.csv$/i.test(name) && !buffer.includes(0)) return 'csv';
  return null;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Nom de fichier sûr (lettres, chiffres, espaces, tirets). */
export const safeFileBase = (s: string) => s.replace(/[^\p{L}\p{N} _-]+/gu, '').trim();

/**
 * Destinataires : membres de l'équipe (par id) et adresses saisies à la main.
 * Renvoie les adresses à servir (sans doublon) et les membres, pour la trace.
 */
export async function resolveRecipients(prisma: PrismaService, user: AuthUser, userIds: string[], externalEmails: string[]) {
  const ids = [...new Set(userIds)];
  const external = [...new Set(externalEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const invalid = external.find((e) => !isEmail(e));
  if (invalid) throw new BadRequestException(`Adresse email invalide : ${invalid}`);
  if (!ids.length && !external.length) throw new BadRequestException('Choisissez au moins un destinataire.');
  if (ids.length + external.length > MAX_RECIPIENTS) {
    throw new BadRequestException(`${MAX_RECIPIENTS} destinataires au maximum.`);
  }
  const members = await prisma.user.findMany({
    where: { id: { in: ids }, teamId: user.teamId },
    select: { id: true, email: true, name: true },
  });
  if (members.length !== ids.length) {
    throw new BadRequestException("Une des personnes choisies ne fait pas partie de l'équipe.");
  }
  // Un membre aussi saisi à la main ne reçoit qu'un email.
  const to = [...new Set([...members.map((r) => r.email.toLowerCase()), ...external])];
  const trace = [...members.map((r) => r.id), ...external.map((e) => `externe:${e}`)].join(', ');
  return { to, trace };
}

/** Un email par destinataire : introduction, message facultatif, mention de confidentialité. */
export async function sendSharedFile(
  mail: MailService,
  to: string[],
  subject: string,
  intro: string,
  message: string | undefined,
  attachment: { filename: string; content: Buffer },
) {
  const note = message?.trim().slice(0, 2000);
  const confidential = 'Document confidentiel : merci de ne pas le transférer.';
  for (const email of to) {
    await mail.send({
      to: email,
      subject,
      text: [intro, note, confidential].filter(Boolean).join('\n\n'),
      html: [
        `<p>${escapeHtml(intro)}</p>`,
        note ? `<p style="white-space:pre-line">${escapeHtml(note)}</p>` : '',
        `<p style="color:#6b7280;font-size:12px">${escapeHtml(confidential)}</p>`,
      ].join(''),
      attachments: [attachment],
    });
  }
}

/** Liste JSON de chaînes envoyée en multipart (identifiants, adresses). */
export function parseStringList(json: string | undefined): string[] {
  let list: unknown;
  try {
    list = JSON.parse(json ?? '[]');
  } catch {
    throw new BadRequestException('Destinataires illisibles.');
  }
  if (!Array.isArray(list) || !list.every((u): u is string => typeof u === 'string')) {
    throw new BadRequestException('Destinataires illisibles.');
  }
  return list;
}
