-- Restablecimiento del PIN ciudadano en ventanilla: código de un solo uso, solo se guarda su huella.

-- CreateTable
CREATE TABLE "citizen_pin_resets" (
    "id" CHAR(36) NOT NULL,
    "citizen_id" CHAR(36) NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_by" CHAR(36) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "citizen_pin_resets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "citizen_pin_resets_citizen_id_used_at_revoked_at_idx" ON "citizen_pin_resets"("citizen_id", "used_at", "revoked_at");

-- CreateIndex
CREATE INDEX "citizen_pin_resets_code_hash_idx" ON "citizen_pin_resets"("code_hash");

-- AddForeignKey
ALTER TABLE "citizen_pin_resets" ADD CONSTRAINT "citizen_pin_resets_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "citizens"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "citizen_pin_resets" ADD CONSTRAINT "citizen_pin_resets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
