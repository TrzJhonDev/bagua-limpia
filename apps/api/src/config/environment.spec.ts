import { validateEnvironment } from "./environment";

describe("validateEnvironment", () => {
  const authEnvironment = { AUTH_HMAC_SECRET: "test-secret-with-at-least-32-characters" };

  it("aplica valores seguros por defecto", () => {
    const result = validateEnvironment(authEnvironment);

    expect(result.DATABASE_ENABLED).toBe("false");
    expect(result.DIRECT_URL).toContain("neon.tech");
    expect(result.PREDICTION_MODE).toBe("disabled");
    expect(result.PREDICTION_SYSTEM_ENABLED).toBe("false");
  });

  it("permite la URL de ejemplo mientras la persistencia está desactivada", () => {
    const result = validateEnvironment({
      DATABASE_ENABLED: "false",
      ...authEnvironment,
      DATABASE_URL: "postgresql://neondb_owner:change_me@ep-example-pooler.us-east-2.aws.neon.tech/neondb",
    });

    expect(result.DATABASE_URL).toContain("neondb");
  });

  it("rechaza habilitar la base con la contraseña de ejemplo", () => {
    expect(() =>
      validateEnvironment({
        DATABASE_ENABLED: "true",
        ...authEnvironment,
        DATABASE_URL: "postgresql://neondb_owner:change_me@ep-example-pooler.us-east-2.aws.neon.tech/neondb",
        DIRECT_URL: "postgresql://neondb_owner:change_me@ep-example.us-east-2.aws.neon.tech/neondb",
      }),
    ).toThrow("credenciales reales");
  });

  it("rechaza valores de configuración inválidos", () => {
    expect(() => validateEnvironment({ ...authEnvironment, API_PORT: "70000" })).toThrow("puerto válido");
    expect(() => validateEnvironment({ ...authEnvironment, PREDICTION_MODE: "automatic" })).toThrow("PREDICTION_MODE");
  });

  it("rechaza un proveedor distinto de Neon cuando la persistencia está habilitada", () => {
    expect(() => validateEnvironment({
      DATABASE_ENABLED: "true",
      ...authEnvironment,
      DATABASE_URL: "postgresql://user:secret@db.example.com/app",
      DIRECT_URL: "postgresql://user:secret@db.example.com/app",
    })).toThrow("endpoint de Neon");
  });

  it("exige un secreto HMAC robusto", () => {
    expect(() => validateEnvironment({ AUTH_HMAC_SECRET: "short" })).toThrow("32 caracteres");
  });
});
