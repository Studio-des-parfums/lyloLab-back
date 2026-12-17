-- Numéro FEMA de la matière (arômes), saisi à la main ou importé.
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "fema_number" TEXT;

-- Colonne « FEMA » dans le tableau des matières de chaque équipe, juste après CAS (ou en tête).
INSERT INTO "material_columns" ("id", "team_id", "label", "kind", "field", "position")
SELECT gen_random_uuid()::text, t."id", 'FEMA', 'field', 'femaNumber',
    COALESCE((SELECT c."position" FROM "material_columns" c WHERE c."team_id" = t."id" AND c."field" = 'cas' LIMIT 1), 0)
FROM "teams" t
WHERE NOT EXISTS (
    SELECT 1 FROM "material_columns" m WHERE m."team_id" = t."id" AND m."field" = 'femaNumber'
);
