import {
  assertDevelopmentDatabase,
  describeDatabaseTarget,
  developmentDatabaseOptionsFromEnvironment,
  developmentDatabaseProblem,
  isDevelopmentDatabaseUrl,
} from "./development-database";

const local = { allowRemote: false };
const remote = { allowRemote: true };
const localUrl = "postgresql://synthetic:synthetic@localhost:5432/bagua_limpia_dev";
const neonUrl = "postgresql://usuario:secreto@ep-fresh-sun-123456-pooler.sa-east-1.aws.neon.tech/bagua_limpia_dev?sslmode=require&channel_binding=require";

describe("Base de datos de desarrollo", () => {
  it("acepta una base PostgreSQL local con el nombre de desarrollo", () => {
    expect(isDevelopmentDatabaseUrl(localUrl, local)).toBe(true);
    expect(isDevelopmentDatabaseUrl("postgres://u:p@127.0.0.1:5432/bagua_limpia_dev", local)).toBe(true);
  });

  it("una base remota (Neon) solo se acepta si se autoriza expresamente", () => {
    expect(isDevelopmentDatabaseUrl(neonUrl, local)).toBe(false);
    expect(developmentDatabaseProblem(neonUrl, local)).toMatch(/DEVELOPMENT_DATABASE_ALLOW_REMOTE/);
    expect(isDevelopmentDatabaseUrl(neonUrl, remote)).toBe(true);
  });

  it("nunca acepta otra base, ni siquiera con la autorización remota", () => {
    for (const url of [
      "postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/bagua_limpia",
      "postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/neondb",
      "postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/bagua_limpia_dev_copia",
      "postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/",
    ]) {
      expect(isDevelopmentDatabaseUrl(url, remote)).toBe(false);
    }
  });

  it("rechaza otros motores y direcciones inválidas", () => {
    expect(developmentDatabaseProblem("mysql://u:p@localhost:3306/bagua_limpia_dev", remote)).toMatch(/PostgreSQL/);
    expect(developmentDatabaseProblem("no es una url", remote)).toMatch(/válida/);
    expect(developmentDatabaseProblem("", remote)).toMatch(/válida/);
  });

  it("assertDevelopmentDatabase exige NODE_ENV=development antes que nada", () => {
    for (const environment of ["production", "test", undefined]) {
      expect(() => assertDevelopmentDatabase(environment, localUrl, local)).toThrow("NODE_ENV=development");
    }
    expect(() => assertDevelopmentDatabase("development", localUrl, local)).not.toThrow();
    expect(() => assertDevelopmentDatabase("development", neonUrl, remote)).not.toThrow();
  });

  it("assertDevelopmentDatabase explica el motivo y nunca revela la contraseña", () => {
    try {
      assertDevelopmentDatabase("development", "postgresql://usuario:secreto@ep-x.neon.tech/produccion", remote);
      throw new Error("debía fallar");
    } catch (error) {
      expect((error as Error).message).toMatch(/bagua_limpia_dev/);
      expect((error as Error).message).not.toContain("secreto");
    }
  });

  it("describe el destino sin usuario, contraseña ni parámetros", () => {
    const description = describeDatabaseTarget(neonUrl);
    expect(description).toBe("ep-fresh-sun-123456-pooler.sa-east-1.aws.neon.tech/bagua_limpia_dev");
    expect(description).not.toMatch(/secreto|usuario|sslmode/);
    expect(describeDatabaseTarget("basura")).toBe("(dirección no válida)");
  });

  it("lee la autorización remota del entorno solo con el valor exacto true", () => {
    expect(developmentDatabaseOptionsFromEnvironment({ DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true" })).toEqual({ allowRemote: true });
    expect(developmentDatabaseOptionsFromEnvironment({ DEVELOPMENT_DATABASE_ALLOW_REMOTE: " TRUE " })).toEqual({ allowRemote: true });
    for (const value of [undefined, "", "false", "1", "yes"]) {
      expect(developmentDatabaseOptionsFromEnvironment({ DEVELOPMENT_DATABASE_ALLOW_REMOTE: value })).toEqual({ allowRemote: false });
    }
  });
});
