-- Catégorie IFRA du produit fini (1 à 12), obligatoire pour finaliser une formule.
ALTER TABLE formulas ADD COLUMN ifra_category VARCHAR(3) NULL AFTER total_volume_ml;
