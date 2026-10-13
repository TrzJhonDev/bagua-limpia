import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service";
import { HealthService } from "./health.service";

function createService(enabled: boolean, ping: () => Promise<void>) {
  const config = {
    get: (key: string) => (key === "DATABASE_ENABLED" ? String(enabled) : undefined),
  } as unknown as ConfigService;
  const prisma = { ping } as unknown as PrismaService;
  return new HealthService(config, prisma);
}

describe("HealthService", () => {
  it("informa que la persistencia está desactivada sin intentar conectarse", async () => {
    let called = false;
    const ping = async () => { called = true; };
    const result = await createService(false, ping).check();

    expect(result.database.status).toBe("disabled");
    expect(called).toBe(false);
  });

  it("comprueba PostgreSQL cuando está habilitado", async () => {
    let called = false;
    const ping = async () => { called = true; };
    const result = await createService(true, ping).check();

    expect(result.database.status).toBe("available");
    expect(called).toBe(true);
  });

  it("responde de forma controlada cuando PostgreSQL no está disponible", async () => {
    const ping = async () => { throw new Error("connection refused"); };

    await expect(createService(true, ping).check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
