-- Disposition du tableau de bord propre à chaque utilisateur (blocs, ordre, visibilité, largeur).
CREATE TABLE dashboard_layouts (
  user_id VARCHAR(191) NOT NULL,
  widgets JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  CONSTRAINT dashboard_layouts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
