import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { DataSource } from "typeorm";
import { HealthService } from "./health.service";

function createService(enabled: boolean, query: (sql: string) => Promise<unknown>) {
  const config = {
    get: (key: string) => (key === "DATABASE_ENABLED" ? String(enabled) : undefined),
  } as unknown as ConfigService;
  const dataSource = { query } as unknown as DataSource;
  return new HealthService(config, dataSource);
}

describe("HealthService", () => {
  it("informa que la persistencia está desactivada sin intentar conectarse", async () => {
    let called = false;
    const query = async () => { called = true; };
    const result = await createService(false, query).check();

    expect(result.database.status).toBe("disabled");
    expect(called).toBe(false);
  });

  it("comprueba PostgreSQL cuando está habilitado", async () => {
    let receivedSql = "";
    const query = async (sql: string) => { receivedSql = sql; return [{ "?column?": 1 }]; };
    const result = await createService(true, query).check();

    expect(result.database.status).toBe("available");
    expect(receivedSql).toBe("SELECT 1");
  });

  it("responde de forma controlada cuando PostgreSQL no está disponible", async () => {
    const query = async () => { throw new Error("connection refused"); };

    await expect(createService(true, query).check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
