-- Estado de verificación de identidad del ciudadano. Solo fecha y proveedor:
-- no se guardan nombres ni otros datos personales devueltos por el proveedor.

-- AlterTable
ALTER TABLE `citizens` ADD COLUMN `identity_verification_provider` VARCHAR(40) NULL,
    ADD COLUMN `identity_verified_at` DATETIME(6) NULL;
