import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../../auth/auth-user.js';
import { WebhooksService } from '../../api-keys/webhooks.service.js';
import { toPublicRequest } from '../../formulation-requests/formulation-requests.service.js';
import { MailService } from '../../mail/mail.service.js';
import { RequesterMailService } from '../../formulation-requests/requester-mail.service.js';
import { composeMentionMail } from './mention-mail.js';
import { editableFormulaWhere, visibleFormulaWhere } from '../formula-access.js';

const PERSON = { select: { id: true, name: true, email: true } } as const;
const AUTHOR = { author: { select: { id: true, name: true } } } as const;

/** Description partagée, notes par version et discussion d'équipe d'une formule. */
@Injectable()
export class FormulaCollaborationService {
  private readonly logger = new Logger(FormulaCollaborationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webhooks: WebhooksService,
    private readonly mail: MailService,
    private readonly requesterMail: RequesterMailService,
  ) {}

  /** Lignée d'une formule que l'utilisateur peut voir (ou modifier, avec mode 'edit'). */
  private async lineageOf(user: AuthUser, id: string, mode: 'view' | 'edit' = 'view') {
    const access = mode === 'edit' ? editableFormulaWhere(user) : visibleFormulaWhere(user);
    const formula = await this.prisma.formula.findFirst({
      where: { id, AND: [access] },
      select: { id: true, rootFormulaId: true, name: true, version: true },
    });
    if (!formula) throw new NotFoundException(`Formula "${id}" not found`);
    return { ...formula, rootId: formula.rootFormulaId ?? formula.id };
  }

  /** Le résultat visé : commun à toutes les versions, modifiable même si une version est finalisée. */
  async updateDescription(user: AuthUser, id: string, description: string | null | undefined) {
    const { rootId } = await this.lineageOf(user, id, 'edit');
    const value = description?.trim() || null;
    await this.prisma.formula.updateMany({
      where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
      data: { description: value },
    });
    return { description: value };
  }

  /** Dates de début et de fin de la formule, communes à toutes ses versions. */
  async updateSchedule(user: AuthUser, id: string, dates: { startDate?: string | null; endDate?: string | null }) {
    const { rootId } = await this.lineageOf(user, id, 'edit');
    const toDate = (v: string | null | undefined) => (v === undefined ? undefined : v ? new Date(v) : null);
    const data = { startDate: toDate(dates.startDate), endDate: toDate(dates.endDate) };
    const current = await this.prisma.formula.findUnique({ where: { id: rootId }, select: { startDate: true, endDate: true } });
    const start = data.startDate !== undefined ? data.startDate : current?.startDate;
    const end = data.endDate !== undefined ? data.endDate : current?.endDate;
    if (start && end && end < start) {
      throw new BadRequestException('La date de fin doit être après la date de début.');
    }
    await this.prisma.formula.updateMany({
      where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
      data,
    });
    return { startDate: start ?? null, endDate: end ?? null };
  }

  /**
   * Désigne la version finale de la formule : elle est finalisée (verrouillée) au passage.
   * Si la formule vient d'une demande externe encore en cours, la demande est terminée
   * et la plateforme d'origine est prévenue par webhook.
   */
  async markFinal(user: AuthUser, id: string) {
    const { rootId } = await this.lineageOf(user, id, 'edit');
    // Un brouillon désigné final est signé au passage : mêmes règles que la signature.
    const version = await this.prisma.formula.findFirstOrThrow({ where: { id, teamId: user.teamId }, select: { status: true, ownerId: true, ifraCategory: true } });
    const signs = version.status !== 'completed';
    if (signs && !version.ifraCategory) {
      throw new BadRequestException('Choisissez la catégorie IFRA du produit avant de signer la formule.');
    }
    if (signs && version.ownerId && version.ownerId !== user.id && user.role !== 'admin') {
      throw new ForbiddenException('Seul le propriétaire de la formule ou un administrateur peut la signer.');
    }
    const completedRequestId = await this.prisma.$transaction(async (tx) => {
      if (signs) {
        await tx.formula.update({
          where: { id },
          data: { status: 'completed', signedById: user.id, signedByName: user.name, signedAt: new Date() },
        });
        await tx.formula.updateMany({
          where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
          data: { ownerId: user.id },
        });
      }
      await tx.formula.updateMany({
        where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
        data: { finalVersionId: id },
      });
      // Conditionnel sur le statut : une demande annulée ou déjà terminée n'est pas touchée.
      const request = await tx.formulationRequest.findFirst({
        where: { teamId: user.teamId, formulaId: rootId, status: 'in_progress' },
        select: { id: true },
      });
      if (!request) return null;
      const { count } = await tx.formulationRequest.updateMany({
        where: { id: request.id, status: 'in_progress' },
        data: { status: 'completed', completedById: user.id, completedAt: new Date() },
      });
      return count ? request.id : null;
    });

    if (completedRequestId) {
      const request = await this.prisma.formulationRequest.findUnique({
        where: { id: completedRequestId },
        include: { assignedTo: PERSON, completedBy: PERSON },
      });
      if (request) {
        this.webhooks.notify(request.apiKeyId, 'formulation_request.completed', toPublicRequest(request));
        this.requesterMail.notify('completed', request);
      }
    }
    return { finalVersionId: id };
  }

  async unmarkFinal(user: AuthUser, id: string) {
    const { rootId } = await this.lineageOf(user, id, 'edit');
    await this.prisma.formula.updateMany({
      where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
      data: { finalVersionId: null },
    });
    return { finalVersionId: null };
  }

  /** Toutes les versions d'une formule, pour la page de suivi (graphique et liste). */
  async lineage(user: AuthUser, id: string) {
    const { rootId } = await this.lineageOf(user, id);
    const versions = await this.prisma.formula.findMany({
      where: { teamId: user.teamId, OR: [{ id: rootId }, { rootFormulaId: rootId }] },
      orderBy: { version: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        version: true,
        status: true,
        description: true,
        finalVersionId: true,
        startDate: true,
        endDate: true,
        totalVolumeMl: true,
        createdAt: true,
        createdByName: true,
        signedByName: true,
        createdBy: { select: { id: true, name: true } },
        project: { select: { id: true, name: true, client: { select: { id: true, company: true, contactFirstName: true, contactLastName: true } } } },
        _count: { select: { notes: true, lines: true } },
      },
    });
    const root = versions.find((v) => v.id === rootId) ?? versions[0];
    return {
      rootId,
      name: versions[versions.length - 1]?.name ?? root.name,
      description: root.description,
      startDate: root.startDate,
      endDate: root.endDate,
      finalVersionId: root.finalVersionId,
      project: root.project,
      versions,
    };
  }

  // ---------- Notes (par version) ----------

  async listNotes(user: AuthUser, id: string) {
    await this.lineageOf(user, id);
    return this.prisma.formulaNote.findMany({
      where: { formulaId: id },
      orderBy: { createdAt: 'desc' },
      include: AUTHOR,
    });
  }

  async addNote(user: AuthUser, id: string, body: string) {
    await this.lineageOf(user, id);
    return this.prisma.formulaNote.create({
      data: { formulaId: id, body: body.trim(), authorId: user.id, authorName: user.name },
      include: AUTHOR,
    });
  }

  async deleteNote(user: AuthUser, id: string, noteId: string) {
    await this.lineageOf(user, id);
    const note = await this.prisma.formulaNote.findFirst({ where: { id: noteId, formulaId: id } });
    if (!note) throw new NotFoundException('Note introuvable.');
    if (note.authorId !== user.id && user.role !== 'admin') {
      throw new ForbiddenException('Seul son auteur ou un administrateur peut supprimer cette note.');
    }
    await this.prisma.formulaNote.delete({ where: { id: noteId } });
  }

  // ---------- Discussion d'équipe (par formule, toutes versions) ----------

  async listMessages(user: AuthUser, id: string) {
    const { rootId } = await this.lineageOf(user, id);
    return this.prisma.formulaMessage.findMany({
      where: { rootFormulaId: rootId },
      orderBy: { createdAt: 'asc' },
      take: 500,
      include: AUTHOR,
    });
  }

  async postMessage(user: AuthUser, id: string, body: string, mentionUserIds: string[] = []) {
    const lineage = await this.lineageOf(user, id);
    // On ne notifie que de vrais membres de l'équipe, jamais soi-même.
    const mentioned = await this.prisma.user.findMany({
      where: { teamId: user.teamId, id: { in: [...new Set(mentionUserIds)].filter((m) => m !== user.id) } },
      select: { id: true, name: true, email: true },
    });
    const mentionIds = mentioned.map((m) => m.id);
    const text = body.trim();

    const message = await this.prisma.$transaction(async (tx) => {
      const message = await tx.formulaMessage.create({
        data: {
          rootFormulaId: lineage.rootId,
          teamId: user.teamId,
          body: text,
          mentions: mentionIds,
          authorId: user.id,
          authorName: user.name,
        },
        include: AUTHOR,
      });
      if (mentionIds.length > 0) {
        await tx.notification.createMany({
          data: mentionIds.map((userId) => ({
            userId,
            type: 'mention',
            actorName: user.name,
            excerpt: text.slice(0, 280),
            formulaId: lineage.id,
          })),
        });
      }
      return message;
    });

    // Hors transaction et sans attendre : un échec d'envoi ne doit pas bloquer le message.
    if (mentioned.length > 0) void this.mailMentions(user, lineage.id, text, mentioned);
    return message;
  }

  /** Un mail par membre mentionné : formule concernée, auteur et message. */
  private async mailMentions(
    user: AuthUser,
    formulaId: string,
    body: string,
    recipients: { id: string; name: string; email: string }[],
  ) {
    if (!this.mail.configured) return;
    try {
      const formula = await this.prisma.formula.findUniqueOrThrow({
        where: { id: formulaId },
        select: {
          name: true,
          code: true,
          version: true,
          description: true,
          project: { select: { name: true, client: { select: { company: true, contactFirstName: true, contactLastName: true } } } },
        },
      });
      const results = await Promise.allSettled(
        recipients.map((recipient) =>
          this.mail.send(composeMentionMail({ recipient, authorName: user.name, body, formula })),
        ),
      );
      results.forEach((r, i) => {
        if (r.status === 'rejected') this.logger.error(`Mail de mention non envoyé à ${recipients[i].email}`, r.reason);
      });
    } catch (err) {
      this.logger.error('Mails de mention non envoyés', err as Error);
    }
  }
}
