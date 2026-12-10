-- Les données importées depuis MySQL ont gardé leurs id : les séquences Postgres étaient restées en
-- retard (ex. formula_lines_id_seq à 8 pour un max(id) à 154), d'où des « duplicate key » à la création.
-- Recale chaque séquence d'une colonne auto-incrémentée sur le max(id) de sa table. Idempotent.
-- Une seule instruction, sans point-virgule interne : le lanceur de migrations découpe le fichier sur « ; ».
SELECT setval(
  s.seq,
  COALESCE(
    (xpath('/row/m/text()', query_to_xml(format('SELECT MAX(%I) AS m FROM %I', s.column_name, s.table_name), false, true, '')))[1]::text::bigint,
    0
  ) + 1,
  false
)
FROM (
  SELECT c.table_name, c.column_name, pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) AS seq
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
) s
WHERE s.seq IS NOT NULL
