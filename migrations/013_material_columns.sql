-- Columns of the raw-materials table, chosen by each team. "Nom" is always shown
-- and is not stored. kind = 'field': an existing material field (field = its key);
-- kind = 'custom': a free column whose values live in materials.custom_fields.
CREATE TABLE IF NOT EXISTS "material_columns" (
    "id" TEXT PRIMARY KEY,
    "team_id" TEXT NOT NULL REFERENCES "teams"("id") ON DELETE CASCADE,
    "label" TEXT NOT NULL,
    -- What the column holds; guides the AI that maps imported files onto the columns.
    "description" TEXT,
    "kind" TEXT NOT NULL,
    "field" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE "material_columns" ADD COLUMN IF NOT EXISTS "description" TEXT;

CREATE INDEX IF NOT EXISTS "material_columns_team_id_idx" ON "material_columns" ("team_id");

-- Values of the custom columns, by column id.
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "custom_fields" JSONB NOT NULL DEFAULT '{}';

-- Existing teams keep the columns they had; new teams start with "Nom" only.
INSERT INTO "material_columns" ("id", "team_id", "label", "kind", "field", "position")
SELECT gen_random_uuid()::text, t."id", c.label, 'field', c.field, c.position
FROM "teams" t
CROSS JOIN (VALUES
    ('Type', 'type', 1),
    ('CAS', 'cas', 2),
    ('Fournisseur', 'supplier', 3),
    ('Emplacement', 'location', 4),
    ('Stock', 'stock', 5),
    ('IFRA', 'ifra', 6),
    ('Sensation', 'sensation', 7)
) AS c(label, field, position)
WHERE NOT EXISTS (SELECT 1 FROM "material_columns" m WHERE m."team_id" = t."id")
