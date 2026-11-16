-- PIN del ciudadano (siempre protegido, nunca en claro) y registro de aceptaciones de documentos legales.

-- AlterTable
ALTER TABLE `citizens` ADD COLUMN `pin_hash` TEXT NULL,
    ADD COLUMN `pin_set_at` DATETIME(6) NULL;

-- CreateTable
CREATE TABLE `legal_acceptances` (
    `id` CHAR(36) NOT NULL,
    `citizen_id` CHAR(36) NULL,
    `worker_id` CHAR(36) NULL,
    `document_key` VARCHAR(40) NOT NULL,
    `version` VARCHAR(40) NOT NULL,
    `content_sha256` CHAR(64) NOT NULL,
    `accepted_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `legal_acceptances_citizen_id_document_key_version_key`(`citizen_id`, `document_key`, `version`),
    UNIQUE INDEX `legal_acceptances_worker_id_document_key_version_key`(`worker_id`, `document_key`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `legal_acceptances` ADD CONSTRAINT `legal_acceptances_citizen_id_fkey` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `legal_acceptances` ADD CONSTRAINT `legal_acceptances_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Cada aceptación pertenece a exactamente un titular: un ciudadano o un trabajador.
ALTER TABLE `legal_acceptances` ADD CONSTRAINT `legal_acceptances_one_holder_check` CHECK (((`citizen_id` IS NOT NULL) + (`worker_id` IS NOT NULL)) = 1);
