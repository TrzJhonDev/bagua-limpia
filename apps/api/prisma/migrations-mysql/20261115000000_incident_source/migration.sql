-- Canal de entrada de cada incidencia y, si la registró el personal, quién lo hizo.
-- Las incidencias existentes quedan con source = 'CITIZEN'.

-- AlterTable
ALTER TABLE `incidents` ADD COLUMN `reported_by_worker_id` CHAR(36) NULL,
    ADD COLUMN `source` ENUM('CITIZEN', 'STAFF_PHONE', 'STAFF_FIELD', 'STAFF_COUNTER') NOT NULL DEFAULT 'CITIZEN';

-- AddForeignKey
ALTER TABLE `incidents` ADD CONSTRAINT `incidents_reported_by_worker_id_fkey` FOREIGN KEY (`reported_by_worker_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
