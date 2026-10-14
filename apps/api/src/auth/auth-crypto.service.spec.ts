import type { ConfigService } from "@nestjs/config";
import { AuthCryptoService } from "./auth-crypto.service";

describe("AuthCryptoService", () => {
  const config = {
    getOrThrow: () => "test-secret-with-at-least-32-characters",
  } as unknown as ConfigService;
  const service = new AuthCryptoService(config);

  it("protege el DNI de forma determinista sin conservar el valor original", () => {
    const first = service.protectIdentifier("12345678");
    const second = service.protectIdentifier("12345678");

    expect(first).toBe(second);
    expect(first).toHaveLength(64);
    expect(first).not.toContain("12345678");
  });

  it("genera tokens aleatorios y almacena únicamente su huella", () => {
    const first = service.createToken();
    const second = service.createToken();

    expect(first).not.toBe(second);
    expect(service.hashToken(first)).toHaveLength(64);
    expect(service.hashToken(first)).not.toBe(first);
  });

  it("protege y verifica contraseñas mediante Argon2id", async () => {
    const encoded = await service.hashPassword("Una-clave-segura-2026");

    expect(encoded).toContain("$argon2id$");
    await expect(service.verifyPassword(encoded, "Una-clave-segura-2026")).resolves.toBe(true);
    await expect(service.verifyPassword(encoded, "incorrecta")).resolves.toBe(false);
  });
});
