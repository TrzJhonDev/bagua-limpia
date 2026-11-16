import type { ConfigService } from "@nestjs/config";
import { AuthCryptoService } from "./auth-crypto.service";

function cryptoWithSecret(secret: string) {
  return new AuthCryptoService({ getOrThrow: () => secret } as unknown as ConfigService);
}

describe("PIN ciudadano en AuthCryptoService", () => {
  const crypto = cryptoWithSecret("a".repeat(40));

  it("verifica el PIN correcto y rechaza uno distinto", async () => {
    const pinHash = await crypto.hashPin("12345678", "408517");

    await expect(crypto.verifyPin(pinHash, "12345678", "408517")).resolves.toBe(true);
    await expect(crypto.verifyPin(pinHash, "12345678", "408518")).resolves.toBe(false);
  });

  it("el mismo PIN solo sirve para el DNI con el que se creó", async () => {
    const pinHash = await crypto.hashPin("12345678", "408517");
    await expect(crypto.verifyPin(pinHash, "87654321", "408517")).resolves.toBe(false);
  });

  it("no guarda el PIN en claro y produce un hash distinto cada vez", async () => {
    const first = await crypto.hashPin("12345678", "408517");
    const second = await crypto.hashPin("12345678", "408517");

    expect(first).toMatch(/^\$argon2id\$/);
    expect(first).not.toContain("408517");
    expect(first).not.toBe(second);
  });

  it("sin el secreto del servidor, una base filtrada no permite verificar el PIN", async () => {
    const pinHash = await crypto.hashPin("12345678", "408517");
    await expect(cryptoWithSecret("b".repeat(40)).verifyPin(pinHash, "12345678", "408517")).resolves.toBe(false);
  });

  it("una cuenta sin PIN nunca verifica, sin revelarlo por el tiempo de respuesta", async () => {
    await expect(crypto.verifyPin(null, "12345678", "408517")).resolves.toBe(false);
    await expect(crypto.verifyPin(undefined, "12345678", "408517")).resolves.toBe(false);
  });
});
