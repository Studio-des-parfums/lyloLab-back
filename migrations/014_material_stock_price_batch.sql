-- Prix d'achat (€/kg) et numéro de lot de chaque stock : un stock = un fournisseur, un lot.
ALTER TABLE "material_stocks" ADD COLUMN IF NOT EXISTS "price_per_kg" DOUBLE PRECISION;
ALTER TABLE "material_stocks" ADD COLUMN IF NOT EXISTS "batch_number" TEXT;
