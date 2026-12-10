-- Disposition personnalisée d'une page (ex. formulation) par utilisateur : blocs, colonnes, largeurs.
CREATE TABLE "page_layouts" (
    "user_id" TEXT NOT NULL,
    "page" VARCHAR(32) NOT NULL,
    "data" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "page_layouts_pkey" PRIMARY KEY ("user_id", "page"),
    CONSTRAINT "page_layouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
