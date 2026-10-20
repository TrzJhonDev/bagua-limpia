-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(36) NOT NULL,
    `code` ENUM('OPERATOR', 'SUPERVISOR', 'ADMIN') NOT NULL,
    `name` VARCHAR(80) NOT NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `workers` (
    `id` CHAR(36) NOT NULL,
    `dni_hash` CHAR(64) NOT NULL,
    `full_name` VARCHAR(160) NOT NULL,
    `password_hash` TEXT NOT NULL,
    `role_id` CHAR(36) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `workers_dni_hash_key`(`dni_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `citizens` (
    `id` CHAR(36) NOT NULL,
    `dni_hash` CHAR(64) NOT NULL,
    `registered_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `last_activity_at` DATETIME(6) NULL,

    UNIQUE INDEX `citizens_dni_hash_key`(`dni_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `categories_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sectors` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `boundary_geojson` JSON NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `is_synthetic` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `sectors_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `incidents` (
    `id` CHAR(36) NOT NULL,
    `public_code` VARCHAR(30) NOT NULL,
    `citizen_id` CHAR(36) NULL,
    `category_id` CHAR(36) NOT NULL,
    `sector_id` CHAR(36) NULL,
    `description` TEXT NOT NULL,
    `status` ENUM('REPORTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED') NOT NULL DEFAULT 'REPORTED',
    `latitude` DECIMAL(9, 6) NOT NULL,
    `longitude` DECIMAL(9, 6) NOT NULL,
    `address_reference` VARCHAR(300) NULL,
    `is_synthetic` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `incidents_public_code_key`(`public_code`),
    INDEX `incidents_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `incidents`
    ADD CONSTRAINT `incidents_description_length_check`
        CHECK (CHAR_LENGTH(`description`) BETWEEN 10 AND 2000),
    ADD CONSTRAINT `incidents_latitude_check`
        CHECK (`latitude` BETWEEN -90 AND 90),
    ADD CONSTRAINT `incidents_longitude_check`
        CHECK (`longitude` BETWEEN -180 AND 180);

-- CreateTable
CREATE TABLE `incident_submission_requests` (
    `id` CHAR(36) NOT NULL,
    `citizen_id` CHAR(36) NOT NULL,
    `idempotency_key_hash` CHAR(64) NOT NULL,
    `request_fingerprint` CHAR(64) NOT NULL,
    `incident_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `expires_at` DATETIME(6) NOT NULL,

    INDEX `incident_submission_requests_expires_at_idx`(`expires_at`),
    UNIQUE INDEX `incident_submission_requests_citizen_id_idempotency_key_hash_key`(`citizen_id`, `idempotency_key_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `evidence` (
    `id` CHAR(36) NOT NULL,
    `incident_id` CHAR(36) NOT NULL,
    `object_key` TEXT NOT NULL,
    `media_type` VARCHAR(100) NOT NULL,
    `byte_size` BIGINT NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `evidence`
    ADD CONSTRAINT `evidence_byte_size_check` CHECK (`byte_size` > 0);

-- CreateTable
CREATE TABLE `incident_history` (
    `id` CHAR(36) NOT NULL,
    `incident_id` CHAR(36) NOT NULL,
    `previous_status` ENUM('REPORTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED') NULL,
    `new_status` ENUM('REPORTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED') NOT NULL,
    `worker_id` CHAR(36) NULL,
    `observation` TEXT NULL,
    `is_public` BOOLEAN NOT NULL DEFAULT false,
    `changed_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `incident_assignments` (
    `id` CHAR(36) NOT NULL,
    `incident_id` CHAR(36) NOT NULL,
    `worker_id` CHAR(36) NOT NULL,
    `assigned_by` CHAR(36) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `assigned_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `unassigned_at` DATETIME(6) NULL,

    INDEX `incident_assignments_incident_id_active_idx`(`incident_id`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `incident_assignments`
    ADD COLUMN `active_incident_id` CHAR(36)
        GENERATED ALWAYS AS (CASE WHEN `active` THEN `incident_id` ELSE NULL END) STORED,
    ADD UNIQUE INDEX `incident_assignments_one_active_idx` (`active_incident_id`);

-- CreateTable
CREATE TABLE `interventions` (
    `id` CHAR(36) NOT NULL,
    `incident_id` CHAR(36) NOT NULL,
    `worker_id` CHAR(36) NULL,
    `action` TEXT NOT NULL,
    `result` VARCHAR(40) NOT NULL,
    `performed_at` DATETIME(6) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lessons_learned` (
    `id` CHAR(36) NOT NULL,
    `intervention_id` CHAR(36) NOT NULL,
    `content` TEXT NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    `responsible_id` CHAR(36) NULL,
    `review_date` DATE NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `model_versions` (
    `id` CHAR(36) NOT NULL,
    `version` VARCHAR(80) NOT NULL,
    `algorithm` VARCHAR(120) NOT NULL,
    `training_started_at` DATETIME(6) NOT NULL,
    `training_ended_at` DATETIME(6) NOT NULL,
    `metrics` JSON NOT NULL,
    `approved_by` CHAR(36) NULL,
    `approved_at` DATETIME(6) NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `model_versions_version_key`(`version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `model_versions`
    ADD CONSTRAINT `model_versions_training_period_check`
        CHECK (`training_started_at` < `training_ended_at`);

-- CreateTable
CREATE TABLE `predictions` (
    `id` CHAR(36) NOT NULL,
    `sector_id` CHAR(36) NOT NULL,
    `target_started_at` DATE NOT NULL,
    `target_ended_at` DATE NOT NULL,
    `probability` DECIMAL(6, 5) NOT NULL,
    `risk_level` VARCHAR(20) NOT NULL,
    `model_version_id` CHAR(36) NOT NULL,
    `data_quality` JSON NOT NULL,
    `associated_factors` JSON NOT NULL,
    `generated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `predictions`
    ADD CONSTRAINT `predictions_target_period_check`
        CHECK (`target_started_at` <= `target_ended_at`),
    ADD CONSTRAINT `predictions_probability_check`
        CHECK (`probability` BETWEEN 0 AND 1);

-- CreateTable
CREATE TABLE `system_features` (
    `feature_key` VARCHAR(80) NOT NULL,
    `mode` ENUM('DISABLED', 'DESCRIPTIVE', 'PREDICTIVE') NOT NULL DEFAULT 'DISABLED',
    `institution_approved` BOOLEAN NOT NULL DEFAULT false,
    `approved_by` CHAR(36) NULL,
    `changed_by` CHAR(36) NULL,
    `change_reason` TEXT NULL,
    `changed_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`feature_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_events` (
    `id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NULL,
    `event_type` VARCHAR(100) NOT NULL,
    `object_type` VARCHAR(100) NOT NULL,
    `object_id` TEXT NULL,
    `metadata` JSON NOT NULL,
    `occurred_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `audit_events_occurred_at_idx`(`occurred_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `auth_sessions` (
    `id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `principal_type` ENUM('CITIZEN', 'WORKER') NOT NULL,
    `citizen_id` CHAR(36) NULL,
    `worker_id` CHAR(36) NULL,
    `expires_at` DATETIME(6) NOT NULL,
    `last_seen_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `revoked_at` DATETIME(6) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `auth_sessions_token_hash_key`(`token_hash`),
    INDEX `auth_sessions_expires_at_idx`(`expires_at`),
    INDEX `auth_sessions_citizen_id_revoked_at_idx`(`citizen_id`, `revoked_at`),
    INDEX `auth_sessions_worker_id_revoked_at_idx`(`worker_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `auth_sessions`
    ADD CONSTRAINT `auth_sessions_exactly_one_principal_check` CHECK (
        (`principal_type` = 'CITIZEN' AND `citizen_id` IS NOT NULL AND `worker_id` IS NULL)
        OR
        (`principal_type` = 'WORKER' AND `worker_id` IS NOT NULL AND `citizen_id` IS NULL)
    );

-- CreateTable
CREATE TABLE `auth_attempts` (
    `id` CHAR(36) NOT NULL,
    `scope` ENUM('CITIZEN', 'WORKER') NOT NULL,
    `identifier_hash` CHAR(64) NOT NULL,
    `ip_hash` CHAR(64) NOT NULL,
    `successful` BOOLEAN NOT NULL,
    `attempted_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `auth_attempts_scope_identifier_hash_attempted_at_idx`(`scope`, `identifier_hash`, `attempted_at`),
    INDEX `auth_attempts_ip_hash_attempted_at_idx`(`ip_hash`, `attempted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `workers` ADD CONSTRAINT `workers_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incidents` ADD CONSTRAINT `incidents_citizen_id_fkey` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incidents` ADD CONSTRAINT `incidents_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incidents` ADD CONSTRAINT `incidents_sector_id_fkey` FOREIGN KEY (`sector_id`) REFERENCES `sectors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incident_submission_requests` ADD CONSTRAINT `incident_submission_requests_citizen_id_fkey` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incident_submission_requests` ADD CONSTRAINT `incident_submission_requests_incident_id_fkey` FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `evidence` ADD CONSTRAINT `evidence_incident_id_fkey` FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incident_history` ADD CONSTRAINT `incident_history_incident_id_fkey` FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incident_history` ADD CONSTRAINT `incident_history_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
-- MySQL no permite acciones referenciales CASCADE cuando la columna base participa en una columna generada.
-- Las incidencias con asignaciones forman parte del historial y no deben eliminarse; los UUID son inmutables.
ALTER TABLE `incident_assignments` ADD CONSTRAINT `incident_assignments_incident_id_fkey` FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `incident_assignments` ADD CONSTRAINT `incident_assignments_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `incident_assignments` ADD CONSTRAINT `incident_assignments_assigned_by_fkey` FOREIGN KEY (`assigned_by`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interventions` ADD CONSTRAINT `interventions_incident_id_fkey` FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interventions` ADD CONSTRAINT `interventions_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons_learned` ADD CONSTRAINT `lessons_learned_intervention_id_fkey` FOREIGN KEY (`intervention_id`) REFERENCES `interventions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons_learned` ADD CONSTRAINT `lessons_learned_responsible_id_fkey` FOREIGN KEY (`responsible_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `model_versions` ADD CONSTRAINT `model_versions_approved_by_fkey` FOREIGN KEY (`approved_by`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `predictions` ADD CONSTRAINT `predictions_sector_id_fkey` FOREIGN KEY (`sector_id`) REFERENCES `sectors`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `predictions` ADD CONSTRAINT `predictions_model_version_id_fkey` FOREIGN KEY (`model_version_id`) REFERENCES `model_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_features` ADD CONSTRAINT `system_features_approved_by_fkey` FOREIGN KEY (`approved_by`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_features` ADD CONSTRAINT `system_features_changed_by_fkey` FOREIGN KEY (`changed_by`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
-- El CHECK de titular único es incompatible con acciones CASCADE en MySQL.
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_citizen_id_fkey` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Datos de referencia mínimos conservados de la migración PostgreSQL original.
INSERT INTO `roles` (`id`, `code`, `name`) VALUES
    (UUID(), 'OPERATOR', 'Operador municipal'),
    (UUID(), 'SUPERVISOR', 'Supervisor'),
    (UUID(), 'ADMIN', 'Administrador');

INSERT INTO `categories` (`id`, `name`, `description`) VALUES
    (UUID(), 'Acumulación de residuos', 'Residuos acumulados en la vía o espacio público.'),
    (UUID(), 'Contenedor lleno', 'Contenedor que alcanzó o superó su capacidad.'),
    (UUID(), 'Residuos en la vía pública', 'Residuos dispersos que dificultan el tránsito o afectan el entorno.'),
    (UUID(), 'Otro problema de limpieza', 'Incidencia de limpieza que no corresponde a las categorías anteriores.');

INSERT INTO `system_features` (
    `feature_key`,
    `mode`,
    `institution_approved`,
    `change_reason`
) VALUES (
    'prediction',
    'DISABLED',
    false,
    'Desactivado por defecto hasta contar con autorización institucional y un modelo aprobado.'
);
