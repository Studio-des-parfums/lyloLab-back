-- Concentration (%) de la matière telle qu'utilisée (dilution), saisie à la main par ligne.
ALTER TABLE formula_lines ADD COLUMN concentration DOUBLE NULL AFTER quantity;
