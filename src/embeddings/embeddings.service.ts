import * as Sentry from '@sentry/nestjs';
import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger, OnApplicationBootstrap, ServiceUnavailableException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import OpenAI from 'openai';
import { PrismaService } from '../prisma/prisma.service.js';
import { materialText } from './material-text.js';

/** Types de sources indexées. Les suivants (formules, demandes, documents) s'ajouteront ici. */
export type EmbeddingSourceType = 'material';

export interface SemanticHit {
  sourceType: EmbeddingSourceType;
  sourceId: string;
  content: string;
  /** Similarité cosinus (1 = même sens, 0 = sans rapport). */
  score: number;
}

const MODEL = process.env.OPENROUTER_EMBEDDING_MODEL || 'openai/text-embedding-3-small';
const BATCH = 100;
/** Délai après une écriture avant de resynchroniser (regroupe les modifications en rafale). */
const SYNC_DELAY_MS = 5_000;

export const contentHash = (text: string) => createHash('sha256').update(`${MODEL}\n${text}`).digest('hex');
const toVector = (values: number[]) => `[${values.join(',')}]`;

/**
 * Index sémantique (pgvector). Le texte de chaque source est transformé en vecteur par OpenAI ;
 * on ne recalcule que ce dont le texte (ou le modèle) a changé, grâce au hash.
 *
 * Toute recherche est cloisonnée : vecteurs du labo demandeur + corpus commun (team_id NULL).
 */
@Injectable()
export class EmbeddingsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(EmbeddingsService.name);
  private client: OpenAI | null = null;
  private readonly pendingTeams = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaService) {}

  get enabled(): boolean {
    return !!process.env.OPENROUTER_API_KEY;
  }

  private getClient(): OpenAI {
    if (!this.enabled) {
      throw new ServiceUnavailableException('Recherche sémantique indisponible : OPENROUTER_API_KEY manquante.');
    }
    this.client ??= new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    });
    return this.client;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const res = await this.getClient().embeddings.create({ model: MODEL, input: texts.slice(i, i + BATCH) });
      vectors.push(...res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding));
    }
    return vectors;
  }

  /** Remplissage au démarrage, sans bloquer le serveur. */
  onApplicationBootstrap() {
    if (!this.enabled || process.env.NODE_ENV === 'test') return;
    void this.enqueue(() => this.syncMaterials());
  }

  /** Filet de sécurité : rattrape toute écriture passée hors des déclencheurs. */
  @Cron('*/15 * * * *', { name: 'embeddings-sync' })
  @Sentry.SentryCron('embeddings-sync', { schedule: { type: 'crontab', value: '*/15 * * * *' }, checkinMargin: 5, maxRuntime: 30 })
  scheduledSync() {
    if (!this.enabled) return;
    return this.enqueue(() => this.syncMaterials());
  }

  /** À appeler après une écriture sur les matières d'un labo : resynchronise peu après, en arrière-plan. */
  requestSync(teamId: string) {
    if (!this.enabled) return;
    this.pendingTeams.add(teamId);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const teams = [...this.pendingTeams];
      this.pendingTeams.clear();
      for (const team of teams) void this.enqueue(() => this.syncMaterials(team));
    }, SYNC_DELAY_MS);
  }

  /** Une synchronisation à la fois ; une erreur est journalisée sans interrompre les suivantes. */
  private enqueue(job: () => Promise<unknown>) {
    this.running = this.running.then(job).catch((err) => {
      this.logger.error(`Synchronisation en échec : ${(err as Error).message}`);
      Sentry.captureException(err);
    });
    return this.running;
  }

  /** Met l'index des matières à jour (un labo, ou tous) et retourne ce qui a changé. */
  async syncMaterials(teamId?: string): Promise<{ embedded: number; removed: number }> {
    const materials = await this.prisma.material.findMany({ where: teamId ? { teamId } : {} });
    const existing = await this.prisma.$queryRawUnsafe<{ source_id: string; content_hash: string }[]>(
      `SELECT source_id, content_hash FROM embeddings WHERE source_type = 'material'${teamId ? ' AND team_id = $1' : ''}`,
      ...(teamId ? [teamId] : []),
    );
    const known = new Map(existing.map((row) => [row.source_id, row.content_hash]));

    const changed = materials
      .map((m) => ({ m, text: materialText(m) }))
      .map((x) => ({ ...x, hash: contentHash(x.text) }))
      .filter((x) => known.get(x.m.id) !== x.hash);

    const vectors = await this.embed(changed.map((x) => x.text));
    for (const [i, { m, text, hash }] of changed.entries()) {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO embeddings (id, team_id, source_type, source_id, chunk_index, content, content_hash, model, embedding, updated_at)
         VALUES ($1, $2, 'material', $3, 0, $4, $5, $6, $7::vector, NOW())
         ON CONFLICT (source_type, source_id, chunk_index) DO UPDATE SET
           team_id = EXCLUDED.team_id, content = EXCLUDED.content, content_hash = EXCLUDED.content_hash,
           model = EXCLUDED.model, embedding = EXCLUDED.embedding, updated_at = NOW()`,
        randomUUID(), m.teamId, m.id, text, hash, MODEL, toVector(vectors[i]),
      );
    }

    const ids = new Set(materials.map((m) => m.id));
    const orphans = [...known.keys()].filter((id) => !ids.has(id));
    if (orphans.length) {
      await this.prisma.$executeRawUnsafe(
        `DELETE FROM embeddings WHERE source_type = 'material' AND source_id = ANY($1::text[])`,
        orphans,
      );
    }
    if (changed.length || orphans.length) {
      this.logger.log(`Matières indexées : ${changed.length} recalculée(s), ${orphans.length} retirée(s)`);
    }
    return { embedded: changed.length, removed: orphans.length };
  }

  /** Recherche par le sens dans les sources du labo et le corpus commun, les plus proches d'abord. */
  async search(teamId: string, query: string, sourceTypes: EmbeddingSourceType[], limit = 20): Promise<SemanticHit[]> {
    const text = query.trim();
    if (!text) return [];
    const [vector] = await this.embed([text]);
    return this.prisma.$transaction(async (tx) => {
      // Avec un filtre (labo, type), HNSW continue de parcourir l'index jusqu'à avoir assez de résultats.
      await tx.$executeRawUnsafe(`SET LOCAL hnsw.iterative_scan = relaxed_order`);
      const rows = await tx.$queryRawUnsafe<{ source_type: EmbeddingSourceType; source_id: string; content: string; distance: number }[]>(
        `SELECT source_type, source_id, content, embedding <=> $1::vector AS distance
         FROM embeddings
         WHERE (team_id = $2 OR team_id IS NULL) AND source_type = ANY($3::text[])
         ORDER BY embedding <=> $1::vector
         LIMIT $4`,
        toVector(vector), teamId, sourceTypes, limit,
      );
      return rows.map((r) => ({ sourceType: r.source_type, sourceId: r.source_id, content: r.content, score: 1 - Number(r.distance) }));
    });
  }
}
