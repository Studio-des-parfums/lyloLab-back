-- Substitution : la ligne garde la trace de la matière qu'elle remplace (nom gardé même si la matière disparaît).
ALTER TABLE "formula_lines" ADD COLUMN "replaces_material_id" TEXT;
ALTER TABLE "formula_lines" ADD COLUMN "replaces_material_name" TEXT;
ALTER TABLE "formula_lines" ADD CONSTRAINT "formula_lines_replaces_material_id_fkey" FOREIGN KEY ("replaces_material_id") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;
