-- Visibilité des formules : propriétaire, visibilité de la lignée et partages nominatifs.
-- Propriétaire et visibilité sont copiés sur chaque version (comme la description) ;
-- les partages sont rattachés à la racine de la lignée.
ALTER TABLE "formulas" ADD COLUMN "owner_id" TEXT;
ALTER TABLE "formulas" ADD COLUMN "visibility" VARCHAR(16) NOT NULL DEFAULT 'team';
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "formulas_owner_id_idx" ON "formulas"("owner_id");

-- Existant : le créateur de la v1 devient propriétaire de toute la lignée, et tout reste visible de l'équipe.
UPDATE "formulas" f SET "owner_id" = COALESCE(
  (SELECT r."created_by_id" FROM "formulas" r WHERE r."id" = f."root_formula_id"),
  f."created_by_id"
);

CREATE TABLE "formula_shares" (
    "id" TEXT NOT NULL,
    "root_formula_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "can_edit" BOOLEAN NOT NULL DEFAULT false,
    "shared_by_id" TEXT,
    "shared_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "formula_shares_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "formula_shares_root_formula_id_fkey" FOREIGN KEY ("root_formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "formula_shares_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "formula_shares_shared_by_id_fkey" FOREIGN KEY ("shared_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "formula_shares_root_formula_id_user_id_key" ON "formula_shares"("root_formula_id", "user_id");
CREATE INDEX "formula_shares_user_id_idx" ON "formula_shares"("user_id");
