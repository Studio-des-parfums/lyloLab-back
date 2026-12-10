-- « Supprimer pour moi » : la lignée disparaît des listes de cet utilisateur, les autres la voient toujours.
CREATE TABLE "formula_hidden" (
    "root_formula_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "formula_hidden_pkey" PRIMARY KEY ("root_formula_id", "user_id"),
    CONSTRAINT "formula_hidden_root_formula_id_fkey" FOREIGN KEY ("root_formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "formula_hidden_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "formula_hidden_user_id_idx" ON "formula_hidden"("user_id");
