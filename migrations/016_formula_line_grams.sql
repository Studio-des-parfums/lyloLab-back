-- Quantité pesée (g) de chaque ligne de formule, saisie à la main : base du coût (prix/kg du lot).
ALTER TABLE "formula_lines" ADD COLUMN IF NOT EXISTS "grams" DOUBLE PRECISION;
