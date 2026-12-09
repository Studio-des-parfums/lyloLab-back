/**
 * Copie unique des données MySQL vers PostgreSQL (bascule de la base Lylo-Lab).
 *
 *   MYSQL_URL=mysql://… DATABASE_URL=postgresql://… npx tsx scripts/migrate-mysql-to-postgres.ts
 *
 * 1. Crée le schéma Postgres avec les migrations du dépôt (migrations/*.sql).
 * 2. Copie chaque table (colonnes communes aux deux bases), contraintes de clés étrangères
 *    désactivées le temps de la copie. Refuse de tourner si une table Postgres a déjà des lignes.
 * 3. Vérifie que chaque table a le même nombre de lignes des deux côtés.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { applyMigrations, loadMigrations } from '../src/migrations/migrations.js';

const BATCH = 500;

async function main() {
  const mysqlUrl = process.env.MYSQL_URL;
  const pgUrl = process.env.DATABASE_URL;
  if (!mysqlUrl || !pgUrl?.startsWith('postgres')) {
    throw new Error('MYSQL_URL (source) et DATABASE_URL (postgresql://, cible) sont requis');
  }
  const source = await mysql.createConnection({ uri: mysqlUrl, dateStrings: false, supportBigNumbers: true, bigNumberStrings: true });
  const target = new pg.Client({ connectionString: pgUrl });
  await target.connect();

  try {
    const applied = await applyMigrations(
      {
        execute: (sql) => target.query(sql),
        names: async () => (await target.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name),
        record: (name) => target.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]),
      },
      loadMigrations(),
    );
    console.log(`Migrations appliquées : ${applied.join(', ') || 'aucune'}`);

    const { rows: columns } = await target.query<{ table_name: string; column_name: string; data_type: string }>(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name <> 'schema_migrations' ORDER BY table_name, ordinal_position`,
    );
    const tables = new Map<string, { name: string; type: string }[]>();
    for (const c of columns) {
      if (!tables.has(c.table_name)) tables.set(c.table_name, []);
      tables.get(c.table_name)!.push({ name: c.column_name, type: c.data_type });
    }

    for (const table of tables.keys()) {
      const { rows } = await target.query(`SELECT COUNT(*)::int AS n FROM "${table}"`);
      if (rows[0].n > 0) throw new Error(`La table Postgres "${table}" contient déjà des données : arrêt.`);
    }

    await target.query('BEGIN');
    // Pas de contrôle des clés étrangères pendant la copie (ordre des tables indifférent).
    await target.query('SET LOCAL session_replication_role = replica');
    for (const [table, pgColumns] of tables) {
      const [mysqlCols] = await source.query<mysql.RowDataPacket[]>(
        'SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?',
        [table],
      );
      const available = new Set(mysqlCols.map((c) => c.name as string));
      if (available.size === 0) {
        console.log(`- ${table} : absente de MySQL, ignorée`);
        continue;
      }
      const cols = pgColumns.filter((c) => available.has(c.name));
      const missing = pgColumns.filter((c) => !available.has(c.name)).map((c) => c.name);
      if (missing.length) console.log(`  ${table} : colonnes absentes de MySQL (valeur par défaut) : ${missing.join(', ')}`);

      const [data] = await source.query<mysql.RowDataPacket[]>(
        `SELECT ${cols.map((c) => `\`${c.name}\``).join(', ')} FROM \`${table}\``,
      );
      for (let i = 0; i < data.length; i += BATCH) {
        const batch = data.slice(i, i + BATCH);
        const values: unknown[] = [];
        const tuples = batch.map((row) =>
          `(${cols
            .map((c) => {
              values.push(convert(row[c.name], c.type));
              return `$${values.length}`;
            })
            .join(', ')})`,
        );
        await target.query(
          `INSERT INTO "${table}" (${cols.map((c) => `"${c.name}"`).join(', ')}) VALUES ${tuples.join(', ')}`,
          values,
        );
      }
      console.log(`- ${table} : ${data.length} ligne(s)`);
    }
    await target.query('COMMIT');

    let ok = true;
    for (const table of tables.keys()) {
      const [[m]] = await source.query<mysql.RowDataPacket[]>(`SELECT COUNT(*) AS n FROM \`${table}\``).catch(() => [[{ n: 0 }]] as never);
      const { rows } = await target.query(`SELECT COUNT(*)::int AS n FROM "${table}"`);
      if (Number(m.n) !== rows[0].n) {
        ok = false;
        console.error(`ÉCART ${table} : MySQL ${m.n} / Postgres ${rows[0].n}`);
      }
    }
    console.log(ok ? 'Vérification OK : mêmes nombres de lignes partout.' : 'Vérification en ÉCHEC.');
    if (!ok) process.exitCode = 1;
  } catch (err) {
    await target.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await source.end();
    await target.end();
  }
}

/** Adapte une valeur lue par mysql2 au type de la colonne Postgres. */
function convert(value: unknown, pgType: string): unknown {
  if (value === null || value === undefined) return null;
  if (pgType === 'boolean') return value === 1 || value === '1' || value === true;
  if (pgType === 'jsonb' || pgType === 'json') return typeof value === 'string' ? value : JSON.stringify(value);
  return value;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
