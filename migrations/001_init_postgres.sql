-- Schéma initial PostgreSQL (migration depuis MySQL). Généré par : prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "teams" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "invite_code" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "team_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_layouts" (
    "user_id" TEXT NOT NULL,
    "widgets" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_layouts_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "cas_number" TEXT,
    "name" TEXT NOT NULL,
    "family" TEXT,
    "sensation" TEXT,
    "weight" DOUBLE PRECISION,
    "subjective_power" DOUBLE PRECISION,
    "descriptors" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'catalog',
    "origin" TEXT NOT NULL DEFAULT 'natural',
    "regulatory" JSONB,
    "origin_countries" JSONB,
    "nature" TEXT,
    "ifra_cat4" TEXT,
    "cosmetic_regulation" TEXT,
    "allergens" TEXT,
    "flavor" TEXT,
    "flavor_restriction" TEXT,
    "adjacent_note" TEXT,
    "regulation" TEXT,
    "free_note" TEXT,
    "visual_aspect" TEXT,
    "flash_point" TEXT,
    "physicochemical_state" TEXT,
    "water_base" BOOLEAN,
    "source_formula_id" TEXT,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_stocks" (
    "id" SERIAL NOT NULL,
    "material_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "supplier" TEXT,
    "producer" TEXT,
    "location" TEXT,
    "stock_grams" DOUBLE PRECISION,
    "stock_note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'rangement',

    CONSTRAINT "material_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formulas" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "facets" JSONB,
    "adjustments" JSONB,
    "total_volume_ml" DOUBLE PRECISION,
    "ifra_category" VARCHAR(3),
    "source" TEXT NOT NULL DEFAULT 'user',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "project_id" TEXT,
    "created_by_id" TEXT,
    "created_by_name" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "code" TEXT,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "final_version_id" TEXT,
    "root_formula_id" TEXT,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "formulas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "company" TEXT,
    "contact_first_name" TEXT,
    "contact_last_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "description" TEXT,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formula_lines" (
    "id" SERIAL NOT NULL,
    "formula_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "concentration" DOUBLE PRECISION,

    CONSTRAINT "formula_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regulations" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "continent" TEXT,
    "country" TEXT,
    "effective_from" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'in_force',
    "substance_rule" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "team_id" TEXT,

    CONSTRAINT "regulations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regulation_entries" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "max_percent" DOUBLE PRECISION,
    "detail" TEXT,
    "note" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "updated_at" TIMESTAMP(3) NOT NULL,
    "regulation_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,

    CONSTRAINT "regulation_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regulated_substances" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cas_number" TEXT,
    "aliases" JSONB,
    "note" TEXT,
    "regulation_id" TEXT NOT NULL,

    CONSTRAINT "regulated_substances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "official_sources" (
    "id" TEXT NOT NULL,
    "ref" INTEGER NOT NULL,
    "jurisdiction" TEXT NOT NULL,
    "organisation" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "usage" TEXT,

    CONSTRAINT "official_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regulation_sources" (
    "regulation_id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,

    CONSTRAINT "regulation_sources_pkey" PRIMARY KEY ("regulation_id","source_id")
);

-- CreateTable
CREATE TABLE "stability_tests" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "condition_label" TEXT,
    "base" TEXT NOT NULL DEFAULT 'alcohol',
    "container" TEXT,
    "start_date" TIMESTAMP(3) NOT NULL,
    "deadline" TIMESTAMP(3),
    "checkpoints" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "conclusion" TEXT,
    "notes" TEXT,
    "created_by_name" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "formula_id" TEXT,
    "material_id" TEXT,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "stability_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_observations" (
    "id" TEXT NOT NULL,
    "day" INTEGER,
    "observed_at" TIMESTAMP(3) NOT NULL,
    "odor" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "appearance" TEXT NOT NULL,
    "ph" DOUBLE PRECISION,
    "viscosity" DOUBLE PRECISION,
    "peroxide_value" DOUBLE PRECISION,
    "comment" TEXT,
    "observer_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "test_id" TEXT NOT NULL,

    CONSTRAINT "stability_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_watchers" (
    "test_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "stability_watchers_pkey" PRIMARY KEY ("test_id","user_id")
);

-- CreateTable
CREATE TABLE "stability_digest_logs" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "items" INTEGER NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "stability_digest_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_daily_notes" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "content" TEXT NOT NULL,
    "author_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "test_id" TEXT NOT NULL,

    CONSTRAINT "stability_daily_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_photos" (
    "id" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_name" TEXT,
    "storage_key" TEXT,
    "data" BYTEA,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "observation_id" TEXT NOT NULL,

    CONSTRAINT "stability_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_specs" (
    "id" TEXT NOT NULL,
    "substance" TEXT NOT NULL,
    "cas_number" TEXT,
    "aliases" JSONB,
    "parameter" TEXT NOT NULL,
    "max_value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "note" TEXT,
    "source_ref" INTEGER,

    CONSTRAINT "stability_specs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facet_definitions" (
    "id" TEXT NOT NULL,
    "facet" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "examples" TEXT,
    "team_id" TEXT,

    CONSTRAINT "facet_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "olfactive_families" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_code" TEXT,
    "description" TEXT,
    "facets" JSONB NOT NULL,
    "source_url" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "olfactive_families_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "reference_perfumes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "year" INTEGER,
    "perfumer" TEXT,
    "family_code" TEXT,
    "top_notes" JSONB NOT NULL,
    "heart_notes" JSONB NOT NULL,
    "base_notes" JSONB NOT NULL,
    "description" TEXT,
    "sources" JSONB NOT NULL,
    "interpretation" JSONB NOT NULL,
    "created_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "reference_perfumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_notes" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "rating" INTEGER,
    "author_id" TEXT,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "material_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "material_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blind_tests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "user_name" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "score" DOUBLE PRECISION,
    "facet_score" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "team_id" TEXT NOT NULL,

    CONSTRAINT "blind_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "countries" (
    "name" TEXT NOT NULL,
    "iso_numeric" TEXT,
    "continent" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'country',

    CONSTRAINT "countries_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "webhook_url" TEXT,
    "webhook_secret" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    "team_id" TEXT NOT NULL,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formulation_requests" (
    "id" TEXT NOT NULL,
    "external_ref" TEXT,
    "requester_name" TEXT NOT NULL,
    "requester_email" TEXT NOT NULL,
    "perfume_name" TEXT,
    "description" TEXT NOT NULL,
    "for_client" BOOLEAN NOT NULL DEFAULT false,
    "client_company" TEXT,
    "client_first_name" TEXT,
    "client_last_name" TEXT,
    "client_email" TEXT,
    "client_phone" TEXT,
    "project_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "assigned_to_id" TEXT,
    "assigned_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "client_id" TEXT,
    "project_id" TEXT,
    "formula_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "api_key_id" TEXT,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "formulation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "next_attempt_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_id" TEXT NOT NULL,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formula_notes" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "author_id" TEXT,
    "formula_id" TEXT NOT NULL,

    CONSTRAINT "formula_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formula_messages" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentions" JSONB NOT NULL,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "author_id" TEXT,
    "root_formula_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "formula_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "formula_id" TEXT,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stability_results" (
    "id" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "condition_label" TEXT,
    "conclusion" TEXT NOT NULL,
    "worst_grade" TEXT,
    "summary" TEXT,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "test_id" TEXT,
    "formula_id" TEXT,
    "material_id" TEXT,
    "team_id" TEXT NOT NULL,

    CONSTRAINT "stability_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_FormulaToReferencePerfume" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_FormulaToReferencePerfume_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "teams_invite_code_key" ON "teams"("invite_code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_team_id_idx" ON "users"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "materials_source_formula_id_key" ON "materials"("source_formula_id");

-- CreateIndex
CREATE UNIQUE INDEX "materials_team_id_name_key" ON "materials"("team_id", "name");

-- CreateIndex
CREATE INDEX "material_stocks_material_id_idx" ON "material_stocks"("material_id");

-- CreateIndex
CREATE INDEX "formulas_team_id_idx" ON "formulas"("team_id");

-- CreateIndex
CREATE INDEX "formulas_root_formula_id_idx" ON "formulas"("root_formula_id");

-- CreateIndex
CREATE UNIQUE INDEX "formulas_team_id_code_key" ON "formulas"("team_id", "code");

-- CreateIndex
CREATE INDEX "clients_team_id_idx" ON "clients"("team_id");

-- CreateIndex
CREATE INDEX "projects_team_id_idx" ON "projects"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_client_id_name_key" ON "projects"("client_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "regulations_code_key" ON "regulations"("code");

-- CreateIndex
CREATE INDEX "regulations_team_id_idx" ON "regulations"("team_id");

-- CreateIndex
CREATE INDEX "regulation_entries_material_id_idx" ON "regulation_entries"("material_id");

-- CreateIndex
CREATE UNIQUE INDEX "regulation_entries_regulation_id_material_id_key" ON "regulation_entries"("regulation_id", "material_id");

-- CreateIndex
CREATE UNIQUE INDEX "regulated_substances_regulation_id_name_key" ON "regulated_substances"("regulation_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "official_sources_ref_key" ON "official_sources"("ref");

-- CreateIndex
CREATE INDEX "stability_tests_team_id_idx" ON "stability_tests"("team_id");

-- CreateIndex
CREATE INDEX "stability_tests_formula_id_idx" ON "stability_tests"("formula_id");

-- CreateIndex
CREATE INDEX "stability_tests_material_id_idx" ON "stability_tests"("material_id");

-- CreateIndex
CREATE INDEX "stability_tests_campaign_id_idx" ON "stability_tests"("campaign_id");

-- CreateIndex
CREATE INDEX "stability_observations_test_id_idx" ON "stability_observations"("test_id");

-- CreateIndex
CREATE INDEX "stability_watchers_user_id_idx" ON "stability_watchers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "stability_digest_logs_user_id_date_key" ON "stability_digest_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "stability_daily_notes_test_id_date_key" ON "stability_daily_notes"("test_id", "date");

-- CreateIndex
CREATE INDEX "stability_photos_observation_id_idx" ON "stability_photos"("observation_id");

-- CreateIndex
CREATE UNIQUE INDEX "stability_specs_substance_parameter_key" ON "stability_specs"("substance", "parameter");

-- CreateIndex
CREATE UNIQUE INDEX "facet_definitions_facet_team_id_key" ON "facet_definitions"("facet", "team_id");

-- CreateIndex
CREATE INDEX "reference_perfumes_team_id_idx" ON "reference_perfumes"("team_id");

-- CreateIndex
CREATE INDEX "material_notes_material_id_idx" ON "material_notes"("material_id");

-- CreateIndex
CREATE INDEX "blind_tests_team_id_idx" ON "blind_tests"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "api_keys_team_id_idx" ON "api_keys"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "formulation_requests_formula_id_key" ON "formulation_requests"("formula_id");

-- CreateIndex
CREATE INDEX "formulation_requests_team_id_status_idx" ON "formulation_requests"("team_id", "status");

-- CreateIndex
CREATE INDEX "webhook_deliveries_status_next_attempt_at_idx" ON "webhook_deliveries"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "formula_notes_formula_id_idx" ON "formula_notes"("formula_id");

-- CreateIndex
CREATE INDEX "formula_messages_root_formula_id_created_at_idx" ON "formula_messages"("root_formula_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_idx" ON "notifications"("user_id", "read_at");

-- CreateIndex
CREATE INDEX "stability_results_team_id_idx" ON "stability_results"("team_id");

-- CreateIndex
CREATE INDEX "stability_results_formula_id_condition_idx" ON "stability_results"("formula_id", "condition");

-- CreateIndex
CREATE INDEX "stability_results_material_id_condition_idx" ON "stability_results"("material_id", "condition");

-- CreateIndex
CREATE INDEX "_FormulaToReferencePerfume_B_index" ON "_FormulaToReferencePerfume"("B");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_source_formula_id_fkey" FOREIGN KEY ("source_formula_id") REFERENCES "formulas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stocks" ADD CONSTRAINT "material_stocks_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_root_formula_id_fkey" FOREIGN KEY ("root_formula_id") REFERENCES "formulas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_lines" ADD CONSTRAINT "formula_lines_formula_id_fkey" FOREIGN KEY ("formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_lines" ADD CONSTRAINT "formula_lines_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulations" ADD CONSTRAINT "regulations_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulation_entries" ADD CONSTRAINT "regulation_entries_regulation_id_fkey" FOREIGN KEY ("regulation_id") REFERENCES "regulations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulation_entries" ADD CONSTRAINT "regulation_entries_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulated_substances" ADD CONSTRAINT "regulated_substances_regulation_id_fkey" FOREIGN KEY ("regulation_id") REFERENCES "regulations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulation_sources" ADD CONSTRAINT "regulation_sources_regulation_id_fkey" FOREIGN KEY ("regulation_id") REFERENCES "regulations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulation_sources" ADD CONSTRAINT "regulation_sources_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "official_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_tests" ADD CONSTRAINT "stability_tests_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_tests" ADD CONSTRAINT "stability_tests_formula_id_fkey" FOREIGN KEY ("formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_tests" ADD CONSTRAINT "stability_tests_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_tests" ADD CONSTRAINT "stability_tests_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_observations" ADD CONSTRAINT "stability_observations_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "stability_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_watchers" ADD CONSTRAINT "stability_watchers_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "stability_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_watchers" ADD CONSTRAINT "stability_watchers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_digest_logs" ADD CONSTRAINT "stability_digest_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_daily_notes" ADD CONSTRAINT "stability_daily_notes_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "stability_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_photos" ADD CONSTRAINT "stability_photos_observation_id_fkey" FOREIGN KEY ("observation_id") REFERENCES "stability_observations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facet_definitions" ADD CONSTRAINT "facet_definitions_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_perfumes" ADD CONSTRAINT "reference_perfumes_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_notes" ADD CONSTRAINT "material_notes_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_notes" ADD CONSTRAINT "material_notes_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blind_tests" ADD CONSTRAINT "blind_tests_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulation_requests" ADD CONSTRAINT "formulation_requests_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulation_requests" ADD CONSTRAINT "formulation_requests_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulation_requests" ADD CONSTRAINT "formulation_requests_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulation_requests" ADD CONSTRAINT "formulation_requests_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "formulation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_notes" ADD CONSTRAINT "formula_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_notes" ADD CONSTRAINT "formula_notes_formula_id_fkey" FOREIGN KEY ("formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_messages" ADD CONSTRAINT "formula_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_messages" ADD CONSTRAINT "formula_messages_root_formula_id_fkey" FOREIGN KEY ("root_formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_formula_id_fkey" FOREIGN KEY ("formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_results" ADD CONSTRAINT "stability_results_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "stability_tests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_results" ADD CONSTRAINT "stability_results_formula_id_fkey" FOREIGN KEY ("formula_id") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_results" ADD CONSTRAINT "stability_results_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stability_results" ADD CONSTRAINT "stability_results_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_FormulaToReferencePerfume" ADD CONSTRAINT "_FormulaToReferencePerfume_A_fkey" FOREIGN KEY ("A") REFERENCES "formulas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_FormulaToReferencePerfume" ADD CONSTRAINT "_FormulaToReferencePerfume_B_fkey" FOREIGN KEY ("B") REFERENCES "reference_perfumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

