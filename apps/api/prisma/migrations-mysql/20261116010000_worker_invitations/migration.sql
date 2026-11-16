-- Códigos de activación de un solo uso para que el personal cree su propia contraseña.
-- Solo se guarda la huella del código (HMAC), nunca el código.

-- CreateTable
CREATE TABLE `worker_invitations` (
    `id` CHAR(36) NOT NULL,
    `worker_id` CHAR(36) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(6) NOT NULL,
    `used_at` DATETIME(6) NULL,
    `revoked_at` DATETIME(6) NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `worker_invitations_worker_id_used_at_revoked_at_idx`(`worker_id`, `used_at`, `revoked_at`),
    INDEX `worker_invitations_code_hash_idx`(`code_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `worker_invitations` ADD CONSTRAINT `worker_invitations_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `worker_invitations` ADD CONSTRAINT `worker_invitations_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `workers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
