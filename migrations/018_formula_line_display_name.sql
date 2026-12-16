-- Nom de la matière propre à une ligne de formule (renommage local, la bibliothèque n'est pas touchée).
ALTER TABLE "formula_lines" ADD COLUMN IF NOT EXISTS "display_name" TEXT;
