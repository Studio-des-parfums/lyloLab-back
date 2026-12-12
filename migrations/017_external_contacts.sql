-- Répertoire personnel de destinataires externes (envoi de fiches de formule par email).
CREATE TABLE IF NOT EXISTS "external_contacts" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "external_contacts_user_id_email_key" ON "external_contacts" ("user_id", "email");
