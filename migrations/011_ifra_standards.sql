-- Official IFRA Standards (one row per Standard and amendment), with their
-- maximum concentrations for each of the 18 product categories.
CREATE TABLE IF NOT EXISTS "ifra_standards" (
    "id" SERIAL PRIMARY KEY,
    "amendment" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "cas_numbers" JSONB NOT NULL DEFAULT '[]',
    "type" TEXT NOT NULL,
    "reason" TEXT,
    "limits" JSONB NOT NULL DEFAULT '{}',
    "published_in" INTEGER,
    "new_creation" DATE,
    "existing_creation" DATE,
    "page" INTEGER,
    CONSTRAINT "ifra_standards_amendment_name_key" UNIQUE ("amendment", "name")
);

-- IFRA entries: the matched Standard (name, type, reason, limits by category).
ALTER TABLE "regulation_entries" ADD COLUMN IF NOT EXISTS "ifra" JSONB;

INSERT INTO "regulations" ("id", "code", "name", "description", "continent", "country", "status")
VALUES (gen_random_uuid()::text, 'ifra-51', 'IFRA — 51e amendement',
  'Standards IFRA en vigueur : interdictions, restrictions et spécifications, avec la concentration maximale dans le produit fini pour chacune des catégories de produits (1 à 12). Les matières sont rattachées aux Standards par leur numéro CAS.',
  'International', 'Monde', 'in_force')
ON CONFLICT ("code") DO NOTHING;

-- Same official texts as the former Cat. 4 view (Standards, index, guidance).
INSERT INTO "regulation_sources" ("regulation_id", "source_id")
SELECT r."id", s."id" FROM "regulations" r, "official_sources" s
WHERE r."code" = 'ifra-51' AND s."ref" IN (1, 2, 3)
ON CONFLICT DO NOTHING;
