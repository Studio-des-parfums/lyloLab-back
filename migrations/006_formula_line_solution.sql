-- « Solution » (%) d'une matière dans la formule, saisie à la main ; 0 par défaut. Information seule, hors calculs.
ALTER TABLE "formula_lines" ADD COLUMN "solution" DOUBLE PRECISION NOT NULL DEFAULT 0;
