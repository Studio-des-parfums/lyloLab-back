import { describe, expect, it } from 'vitest';
import { applyMigrations, splitStatements, type MigrationConnection } from './migrations.js';

function fakeConnection(done: string[] = [], failures: Record<string, Error> = {}) {
  const executed: string[] = [];
  const recorded: string[] = [];
  const conn: MigrationConnection = {
    execute: async (sql) => {
      if (failures[sql]) throw failures[sql];
      executed.push(sql);
    },
    names: async () => done,
    record: async (name) => {
      recorded.push(name);
    },
  };
  return { conn, executed, recorded };
}

const ALTER = 'ALTER TABLE formulas ADD COLUMN ifra_category VARCHAR(3) NULL';

describe('applyMigrations', () => {
  it('joue les migrations en attente, dans l’ordre, et les enregistre', async () => {
    const { conn, executed, recorded } = fakeConnection(['001_a']);
    const applied = await applyMigrations(conn, [
      { name: '003_c', sql: 'SELECT 3;' },
      { name: '001_a', sql: 'SELECT 1;' },
      { name: '002_b', sql: '-- commentaire\nSELECT 2; SELECT 22;' },
    ]);
    expect(applied).toEqual(['002_b', '003_c']);
    expect(recorded).toEqual(['002_b', '003_c']);
    expect(executed.slice(1)).toEqual(['SELECT 2', 'SELECT 22', 'SELECT 3']);
  });

  it('ignore une colonne déjà ajoutée à la main', async () => {
    const { conn, recorded } = fakeConnection([], {
      [ALTER]: Object.assign(new Error('column "ifra_category" of relation "formulas" already exists'), { code: '42701' }),
    });
    await expect(applyMigrations(conn, [{ name: '001_x', sql: `${ALTER};` }])).resolves.toEqual(['001_x']);
    expect(recorded).toEqual(['001_x']);
  });

  it('reconnaît l’erreur emballée par Prisma (message seulement)', async () => {
    const { conn } = fakeConnection([], {
      [ALTER]: Object.assign(new Error('Raw query failed'), {
        meta: { message: 'column "ifra_category" of relation "formulas" already exists' },
      }),
    });
    await expect(applyMigrations(conn, [{ name: '001_x', sql: ALTER }])).resolves.toEqual(['001_x']);
  });

  it('s’arrête sur une vraie erreur sans enregistrer la migration', async () => {
    const { conn, recorded } = fakeConnection([], { [ALTER]: new Error('relation "formulas" does not exist') });
    await expect(applyMigrations(conn, [{ name: '001_x', sql: ALTER }])).rejects.toThrow(/001_x/);
    expect(recorded).toEqual([]);
  });
});

describe('splitStatements', () => {
  it('retire les commentaires et les instructions vides', () => {
    expect(splitStatements('-- c\nSELECT 1;\n\n;SELECT 2')).toEqual(['SELECT 1', 'SELECT 2']);
  });
});
