-- Les données importées depuis MySQL ont gardé leurs id : les séquences Postgres étaient restées en
-- retard (ex. formula_lines_id_seq à 8 pour un max(id) à 154), d'où des « duplicate key » à la création.
-- Recale chaque séquence d'une colonne auto-incrémentée sur le max(id) de sa table. Idempotent.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.table_name, c.column_name, pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) AS seq
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) IS NOT NULL
  LOOP
    EXECUTE format(
      'SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 0) + 1, false)',
      r.seq, r.column_name, r.table_name
    );
  END LOOP;
END $$;
