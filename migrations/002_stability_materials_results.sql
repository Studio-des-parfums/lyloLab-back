-- Tests de stabilité sur une matière première (en plus des formules).
ALTER TABLE stability_tests MODIFY formula_id VARCHAR(191) NULL;
ALTER TABLE stability_tests ADD COLUMN material_id VARCHAR(191) NULL AFTER formula_id;
CREATE INDEX stability_tests_material_id_idx ON stability_tests (material_id);
ALTER TABLE stability_tests ADD CONSTRAINT stability_tests_material_id_fkey
  FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE ON UPDATE CASCADE;

-- Résultats de stabilité enregistrés sur une formule ou une MP, versionnés par condition.
CREATE TABLE stability_results (
  id VARCHAR(191) NOT NULL,
  `condition` VARCHAR(191) NOT NULL,
  condition_label VARCHAR(191) NULL,
  conclusion VARCHAR(191) NOT NULL,
  worst_grade VARCHAR(191) NULL,
  summary TEXT NULL,
  start_date DATETIME(3) NOT NULL,
  end_date DATETIME(3) NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT true,
  author_name VARCHAR(191) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  test_id VARCHAR(191) NULL,
  formula_id VARCHAR(191) NULL,
  material_id VARCHAR(191) NULL,
  team_id VARCHAR(191) NOT NULL,
  INDEX stability_results_team_id_idx (team_id),
  INDEX stability_results_formula_id_condition_idx (formula_id, `condition`),
  INDEX stability_results_material_id_condition_idx (material_id, `condition`),
  PRIMARY KEY (id),
  CONSTRAINT stability_results_test_id_fkey FOREIGN KEY (test_id) REFERENCES stability_tests (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT stability_results_formula_id_fkey FOREIGN KEY (formula_id) REFERENCES formulas (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT stability_results_material_id_fkey FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT stability_results_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
