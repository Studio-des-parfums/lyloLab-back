import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Migrations SQL appliquées automatiquement au démarrage (migrations/NNN_nom.sql, dans l'ordre),
 * sur le modèle du back SDP. Les migrations passées sont mémorisées dans schema_migrations.
 *
 * Pas de `prisma db push` : le schéma Prisma ne décrit pas toute la base de prod
 * (ex. projects.start_date / end_date) et db push supprimerait ces colonnes.
 * Pour changer le schéma : modifier schema.prisma ET ajouter un fichier NNN_*.sql.
 */

export interface Migration {
  name: string;
  sql: string;
}

/** Minimum requis de la connexion, pour pouvoir la simuler dans les tests. */
export interface MigrationConnection {
  execute(sql: string): Promise<unknown>;
  names(): Promise<string[]>;
  record(name: string): Promise<unknown>;
}

// Erreurs PostgreSQL « existe déjà » : instruction déjà appliquée à la main, on continue.
// 42P07 relation (table, index), 42701 colonne, 42710 objet (contrainte, extension).
const ALREADY_APPLIED_CODES = ['42P07', '42701', '42710'];
const ALREADY_APPLIED_MESSAGE = /already exists/i;

function isAlreadyApplied(err: unknown): boolean {
  const e = err as { code?: unknown; message?: string; meta?: unknown };
  if (typeof e?.code === 'string' && ALREADY_APPLIED_CODES.includes(e.code)) return true;
  const text = `${e?.message ?? ''} ${JSON.stringify(e?.meta ?? '')}`;
  return ALREADY_APPLIED_MESSAGE.test(text);
}

export function splitStatements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadMigrations(dir = join(process.cwd(), 'migrations')): Migration[] {
  return readdirSync(dir)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .map((file) => ({ name: file.replace(/\.sql$/, ''), sql: readFileSync(join(dir, file), 'utf8') }));
}

/** Applique les migrations en attente et retourne les noms de celles qui ont été jouées. */
export async function applyMigrations(
  conn: MigrationConnection,
  migrations: Migration[],
): Promise<string[]> {
  await conn.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name VARCHAR(255) NOT NULL PRIMARY KEY,
       applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
     )`,
  );
  const done = new Set(await conn.names());
  const applied: string[] = [];

  for (const migration of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (done.has(migration.name)) continue;
    for (const statement of splitStatements(migration.sql)) {
      try {
        await conn.execute(statement);
      } catch (err) {
        if (!isAlreadyApplied(err)) {
          throw new Error(`Migration ${migration.name} en échec : ${(err as Error).message}`, {
            cause: err,
          });
        }
      }
    }
    await conn.record(migration.name);
    applied.push(migration.name);
  }
  return applied;
}

/** Connexion Prisma : les migrations passent par le même client que l'application. */
export function prismaMigrationConnection(prisma: {
  $executeRawUnsafe(sql: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T>(sql: string, ...values: unknown[]): Promise<T>;
}): MigrationConnection {
  return {
    execute: (sql) => prisma.$executeRawUnsafe(sql),
    names: async () =>
      (await prisma.$queryRawUnsafe<{ name: string }[]>('SELECT name FROM schema_migrations')).map(
        (row) => row.name,
      ),
    record: (name) => prisma.$executeRawUnsafe('INSERT INTO schema_migrations (name) VALUES ($1)', name),
  };
}
