-- Liens de sources saisis à la main sur une réglementation : [{ "title", "url" }].
ALTER TABLE "regulations" ADD COLUMN IF NOT EXISTS "links" JSONB NOT NULL DEFAULT '[]';
