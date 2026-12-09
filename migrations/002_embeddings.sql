-- Vecteurs de sens pour la recherche sémantique (pgvector). Un document long est découpé
-- en morceaux (chunk_index). team_id NULL = corpus commun (réglementation, documents publics).
CREATE TABLE "embeddings" (
    "id" TEXT NOT NULL,
    "team_id" TEXT,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "chunk_index" INTEGER NOT NULL DEFAULT 0,
    "content" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "embedding" vector(1536) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "embeddings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "embeddings_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "embeddings_source_type_source_id_chunk_index_key" ON "embeddings"("source_type", "source_id", "chunk_index");
CREATE INDEX "embeddings_team_id_source_type_idx" ON "embeddings"("team_id", "source_type");
-- Index approximatif (HNSW) sur la distance cosinus.
CREATE INDEX "embeddings_embedding_hnsw_idx" ON "embeddings" USING hnsw ("embedding" vector_cosine_ops);
