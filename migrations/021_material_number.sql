-- Numéro de MP individuel, saisi à la main ou importé ; unique dans l'équipe.
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "mp_number" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "materials_team_id_mp_number_key" ON "materials" ("team_id", "mp_number");

-- Colonne « N° MP » en tête du tableau des matières de chaque équipe.
INSERT INTO "material_columns" ("id", "team_id", "label", "kind", "field", "position")
SELECT gen_random_uuid()::text, t."id", 'N° MP', 'field', 'mpNumber', 0
FROM "teams" t
WHERE NOT EXISTS (
    SELECT 1 FROM "material_columns" m WHERE m."team_id" = t."id" AND m."field" = 'mpNumber'
);
