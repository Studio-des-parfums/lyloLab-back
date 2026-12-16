-- Commentaire libre sur une ligne de formule.
ALTER TABLE "formula_lines" ADD COLUMN IF NOT EXISTS "comment" TEXT;
