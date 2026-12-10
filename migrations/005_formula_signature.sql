-- Signature d'une version : qui l'a signée (finalisée) et quand. Le signataire devient propriétaire de la formule.
ALTER TABLE "formulas" ADD COLUMN "signed_by_id" TEXT;
ALTER TABLE "formulas" ADD COLUMN "signed_by_name" TEXT;
ALTER TABLE "formulas" ADD COLUMN "signed_at" TIMESTAMP(3);
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_signed_by_id_fkey" FOREIGN KEY ("signed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
