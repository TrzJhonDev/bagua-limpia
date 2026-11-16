-- Migración base de PostgreSQL (Neon).
-- Reemplaza el historial de MySQL (apps/api/prisma/migrations-mysql), que se conserva solo como referencia.
-- Primera parte: DDL generado por Prisma a partir de schema.prisma.
-- Segunda parte: lo que Prisma no puede expresar (restricciones CHECK, índice parcial y datos de referencia).

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('OPERATOR', 'SUPERVISOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "incident_status" AS ENUM ('REPORTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED');

-- CreateEnum
CREATE TYPE "feature_mode" AS ENUM ('DISABLED', 'DESCRIPTIVE', 'PREDICTIVE');

-- CreateEnum
CREATE TYPE "principal_type" AS ENUM ('CITIZEN', 'WORKER');

-- CreateEnum
CREATE TYPE "auth_scope" AS ENUM ('CITIZEN', 'WORKER');

-- CreateEnum
CREATE TYPE "incident_source" AS ENUM ('CITIZEN', 'STAFF_PHONE', 'STAFF_FIELD', 'STAFF_COUNTER');

-- CreateTable
CREATE TABLE "roles" (
    "id" CHAR(36) NOT NULL,
    "code" "user_role" NOT NULL,
    "name" VARCHAR(80) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workers" (
    "id" CHAR(36) NOT NULL,
    "dni_hash" CHAR(64) NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role_id" CHAR(36) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citizens" (
    "id" CHAR(36) NOT NULL,
    "dni_hash" CHAR(64) NOT NULL,
    "registered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(6),
    "identity_verified_at" TIMESTAMPTZ(6),
    "identity_verification_provider" VARCHAR(40),
    "pin_hash" TEXT,
    "pin_set_at" TIMESTAMPTZ(6),

    CONSTRAINT "citizens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" CHAR(36) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sectors" (
    "id" CHAR(36) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "boundary_geojson" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "sectors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" CHAR(36) NOT NULL,
    "public_code" VARCHAR(30) NOT NULL,
    "citizen_id" CHAR(36),
    "category_id" CHAR(36) NOT NULL,
    "sector_id" CHAR(36),
    "description" TEXT NOT NULL,
    "status" "incident_status" NOT NULL DEFAULT 'REPORTED',
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "address_reference" VARCHAR(300),
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "source" "incident_source" NOT NULL DEFAULT 'CITIZEN',
    "reported_by_worker_id" CHAR(36),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_submission_requests" (
    "id" CHAR(36) NOT NULL,
    "citizen_id" CHAR(36) NOT NULL,
    "idempotency_key_hash" CHAR(64) NOT NULL,
    "request_fingerprint" CHAR(64) NOT NULL,
    "incident_id" CHAR(36) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "incident_submission_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence" (
    "id" CHAR(36) NOT NULL,
    "incident_id" CHAR(36) NOT NULL,
    "object_key" TEXT NOT NULL,
    "media_type" VARCHAR(100) NOT NULL,
    "byte_size" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_history" (
    "id" CHAR(36) NOT NULL,
    "incident_id" CHAR(36) NOT NULL,
    "previous_status" "incident_status",
    "new_status" "incident_status" NOT NULL,
    "worker_id" CHAR(36),
    "observation" TEXT,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_assignments" (
    "id" CHAR(36) NOT NULL,
    "incident_id" CHAR(36) NOT NULL,
    "worker_id" CHAR(36) NOT NULL,
    "assigned_by" CHAR(36) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMPTZ(6),

    CONSTRAINT "incident_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" CHAR(36) NOT NULL,
    "incident_id" CHAR(36) NOT NULL,
    "worker_id" CHAR(36),
    "action" TEXT NOT NULL,
    "result" VARCHAR(40) NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons_learned" (
    "id" CHAR(36) NOT NULL,
    "intervention_id" CHAR(36) NOT NULL,
    "content" TEXT NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    "responsible_id" CHAR(36),
    "review_date" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lessons_learned_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_versions" (
    "id" CHAR(36) NOT NULL,
    "version" VARCHAR(80) NOT NULL,
    "algorithm" VARCHAR(120) NOT NULL,
    "training_started_at" TIMESTAMPTZ(6) NOT NULL,
    "training_ended_at" TIMESTAMPTZ(6) NOT NULL,
    "metrics" JSONB NOT NULL,
    "approved_by" CHAR(36),
    "approved_at" TIMESTAMPTZ(6),
    "active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "model_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" CHAR(36) NOT NULL,
    "sector_id" CHAR(36) NOT NULL,
    "target_started_at" DATE NOT NULL,
    "target_ended_at" DATE NOT NULL,
    "probability" DECIMAL(6,5) NOT NULL,
    "risk_level" VARCHAR(20) NOT NULL,
    "model_version_id" CHAR(36) NOT NULL,
    "data_quality" JSONB NOT NULL DEFAULT '{}',
    "associated_factors" JSONB NOT NULL DEFAULT '[]',
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_features" (
    "feature_key" VARCHAR(80) NOT NULL,
    "mode" "feature_mode" NOT NULL DEFAULT 'DISABLED',
    "institution_approved" BOOLEAN NOT NULL DEFAULT false,
    "approved_by" CHAR(36),
    "changed_by" CHAR(36),
    "change_reason" TEXT,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_features_pkey" PRIMARY KEY ("feature_key")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" CHAR(36) NOT NULL,
    "actor_id" CHAR(36),
    "event_type" VARCHAR(100) NOT NULL,
    "object_type" VARCHAR(100) NOT NULL,
    "object_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" CHAR(36) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "principal_type" "principal_type" NOT NULL,
    "citizen_id" CHAR(36),
    "worker_id" CHAR(36),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_attempts" (
    "id" CHAR(36) NOT NULL,
    "scope" "auth_scope" NOT NULL,
    "identifier_hash" CHAR(64) NOT NULL,
    "ip_hash" CHAR(64) NOT NULL,
    "successful" BOOLEAN NOT NULL,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_acceptances" (
    "id" CHAR(36) NOT NULL,
    "citizen_id" CHAR(36),
    "worker_id" CHAR(36),
    "document_key" VARCHAR(40) NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "content_sha256" CHAR(64) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_invitations" (
    "id" CHAR(36) NOT NULL,
    "worker_id" CHAR(36) NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_by" CHAR(36) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worker_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "workers_dni_hash_key" ON "workers"("dni_hash");

-- CreateIndex
CREATE UNIQUE INDEX "citizens_dni_hash_key" ON "citizens"("dni_hash");

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "sectors_name_key" ON "sectors"("name");

-- CreateIndex
CREATE UNIQUE INDEX "incidents_public_code_key" ON "incidents"("public_code");

-- CreateIndex
CREATE INDEX "incidents_status_created_at_idx" ON "incidents"("status", "created_at");

-- CreateIndex
CREATE INDEX "incident_submission_requests_expires_at_idx" ON "incident_submission_requests"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "incident_submission_requests_citizen_id_idempotency_key_has_key" ON "incident_submission_requests"("citizen_id", "idempotency_key_hash");

-- CreateIndex
CREATE INDEX "incident_assignments_incident_id_active_idx" ON "incident_assignments"("incident_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "model_versions_version_key" ON "model_versions"("version");

-- CreateIndex
CREATE INDEX "audit_events_occurred_at_idx" ON "audit_events"("occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "auth_sessions_citizen_id_revoked_at_idx" ON "auth_sessions"("citizen_id", "revoked_at");

-- CreateIndex
CREATE INDEX "auth_sessions_worker_id_revoked_at_idx" ON "auth_sessions"("worker_id", "revoked_at");

-- CreateIndex
CREATE INDEX "auth_attempts_scope_identifier_hash_attempted_at_idx" ON "auth_attempts"("scope", "identifier_hash", "attempted_at");

-- CreateIndex
CREATE INDEX "auth_attempts_ip_hash_attempted_at_idx" ON "auth_attempts"("ip_hash", "attempted_at");

-- CreateIndex
CREATE UNIQUE INDEX "legal_acceptances_citizen_id_document_key_version_key" ON "legal_acceptances"("citizen_id", "document_key", "version");

-- CreateIndex
CREATE UNIQUE INDEX "legal_acceptances_worker_id_document_key_version_key" ON "legal_acceptances"("worker_id", "document_key", "version");

-- CreateIndex
CREATE INDEX "worker_invitations_worker_id_used_at_revoked_at_idx" ON "worker_invitations"("worker_id", "used_at", "revoked_at");

-- CreateIndex
CREATE INDEX "worker_invitations_code_hash_idx" ON "worker_invitations"("code_hash");

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "citizens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_reported_by_worker_id_fkey" FOREIGN KEY ("reported_by_worker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_submission_requests" ADD CONSTRAINT "incident_submission_requests_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "citizens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_submission_requests" ADD CONSTRAINT "incident_submission_requests_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_history" ADD CONSTRAINT "incident_history_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_history" ADD CONSTRAINT "incident_history_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_assignments" ADD CONSTRAINT "incident_assignments_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "incident_assignments" ADD CONSTRAINT "incident_assignments_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_assignments" ADD CONSTRAINT "incident_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons_learned" ADD CONSTRAINT "lessons_learned_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons_learned" ADD CONSTRAINT "lessons_learned_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_features" ADD CONSTRAINT "system_features_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_features" ADD CONSTRAINT "system_features_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "citizens"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "citizens"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_invitations" ADD CONSTRAINT "worker_invitations_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_invitations" ADD CONSTRAINT "worker_invitations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ============================================================================
-- Restricciones de integridad que Prisma no puede expresar
-- ============================================================================

ALTER TABLE "incidents"
    ADD CONSTRAINT "incidents_description_length_check" CHECK (char_length("description") BETWEEN 10 AND 2000),
    ADD CONSTRAINT "incidents_latitude_check" CHECK ("latitude" BETWEEN -90 AND 90),
    ADD CONSTRAINT "incidents_longitude_check" CHECK ("longitude" BETWEEN -180 AND 180);

ALTER TABLE "evidence"
    ADD CONSTRAINT "evidence_byte_size_check" CHECK ("byte_size" > 0);

-- Una sola asignación activa por incidencia. En PostgreSQL basta un índice único parcial
-- (en MySQL se resolvía con una columna generada).
CREATE UNIQUE INDEX "incident_assignments_one_active_idx" ON "incident_assignments" ("incident_id") WHERE "active";

ALTER TABLE "model_versions"
    ADD CONSTRAINT "model_versions_training_period_check" CHECK ("training_started_at" < "training_ended_at");

ALTER TABLE "predictions"
    ADD CONSTRAINT "predictions_target_period_check" CHECK ("target_started_at" <= "target_ended_at"),
    ADD CONSTRAINT "predictions_probability_check" CHECK ("probability" BETWEEN 0 AND 1);

-- Cada sesión pertenece a exactamente un titular: un ciudadano o un trabajador.
ALTER TABLE "auth_sessions"
    ADD CONSTRAINT "auth_sessions_exactly_one_principal_check" CHECK (
        ("principal_type" = 'CITIZEN' AND "citizen_id" IS NOT NULL AND "worker_id" IS NULL)
        OR
        ("principal_type" = 'WORKER' AND "worker_id" IS NOT NULL AND "citizen_id" IS NULL)
    );

-- Cada aceptación de un documento legal pertenece a exactamente un titular.
ALTER TABLE "legal_acceptances"
    ADD CONSTRAINT "legal_acceptances_one_holder_check" CHECK ((("citizen_id" IS NOT NULL)::int + ("worker_id" IS NOT NULL)::int) = 1);

-- ============================================================================
-- Datos de referencia mínimos
-- ============================================================================

INSERT INTO "roles" ("id", "code", "name") VALUES
    (gen_random_uuid()::text, 'OPERATOR', 'Operador municipal'),
    (gen_random_uuid()::text, 'SUPERVISOR', 'Supervisor'),
    (gen_random_uuid()::text, 'ADMIN', 'Administrador');

INSERT INTO "categories" ("id", "name", "description") VALUES
    (gen_random_uuid()::text, 'Acumulación de residuos', 'Residuos acumulados en la vía o espacio público.'),
    (gen_random_uuid()::text, 'Contenedor lleno', 'Contenedor que alcanzó o superó su capacidad.'),
    (gen_random_uuid()::text, 'Residuos en la vía pública', 'Residuos dispersos que dificultan el tránsito o afectan el entorno.'),
    (gen_random_uuid()::text, 'Otro problema de limpieza', 'Incidencia de limpieza que no corresponde a las categorías anteriores.');

INSERT INTO "system_features" ("feature_key", "mode", "institution_approved", "change_reason") VALUES (
    'prediction',
    'DISABLED',
    false,
    'Desactivado por defecto hasta contar con autorización institucional y un modelo aprobado.'
);
