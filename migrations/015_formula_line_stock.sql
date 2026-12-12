-- Lot (stock) choisi pour chaque ligne de formule : donne le prix/kg utilisé. Stock supprimé : la ligne garde sa matière.
ALTER TABLE "formula_lines" ADD COLUMN IF NOT EXISTS "stock_id" INTEGER;
ALTER TABLE "formula_lines" DROP CONSTRAINT IF EXISTS "formula_lines_stock_id_fkey";
ALTER TABLE "formula_lines" ADD CONSTRAINT "formula_lines_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "material_stocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
