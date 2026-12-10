-- Formules existantes : concentration 10 % par défaut sur les lignes qui n'en ont pas,
-- comme pour toute matière ajoutée ou importée. Les valeurs déjà saisies ne sont pas touchées.
UPDATE "formula_lines" SET "concentration" = 10 WHERE "concentration" IS NULL;
