import { validateEnvironment } from "./environment";

describe("validateEnvironment", () => {
  const authEnvironment = { AUTH_HMAC_SECRET: "test-secret-with-at-least-32-characters" };

  it("aplica valores seguros por defecto", () => {
    const result = validateEnvironment(authEnvironment);

    expect(result.DATABASE_ENABLED).toBe("false");
    expect(result.DIRECT_URL).toContain("localhost:3306/bagua_limpia_dev");
    expect(result.INCIDENT_CREATION_ENABLED).toBe("false");
    expect(result.PREDICTION_MODE).toBe("disabled");
    expect(result.PREDICTION_SYSTEM_ENABLED).toBe("false");
  });

  it("permite la URL de ejemplo mientras la persistencia está desactivada", () => {
    const result = validateEnvironment({
      DATABASE_ENABLED: "false",
      ...authEnvironment,
      DATABASE_URL: "mysql://bagua_limpia_dev:change_me@localhost:3306/bagua_limpia_dev",
    });

    expect(result.DATABASE_URL).toContain("bagua_limpia_dev");
  });

  it("rechaza habilitar la base con la contraseña de ejemplo", () => {
    expect(() =>
      validateEnvironment({
        DATABASE_ENABLED: "true",
        ...authEnvironment,
        DATABASE_URL: "mysql://bagua_limpia_dev:change_me@localhost:3306/bagua_limpia_dev",
        DIRECT_URL: "mysql://bagua_limpia_dev:change_me@localhost:3306/bagua_limpia_dev",
      }),
    ).toThrow("credenciales reales");
  });

  it("rechaza valores de configuración inválidos", () => {
    expect(() => validateEnvironment({ ...authEnvironment, API_PORT: "70000" })).toThrow("puerto válido");
    expect(() => validateEnvironment({ ...authEnvironment, PREDICTION_MODE: "automatic" })).toThrow("PREDICTION_MODE");
  });

  it("rechaza un protocolo distinto de MySQL", () => {
    expect(() => validateEnvironment({
      DATABASE_ENABLED: "true",
      ...authEnvironment,
      DATABASE_URL: "postgresql://user:secret@db.example.com/app",
      DIRECT_URL: "postgresql://user:secret@db.example.com/app",
    })).toThrow("mysql:");
  });

  it("exige un secreto HMAC robusto", () => {
    expect(() => validateEnvironment({ AUTH_HMAC_SECRET: "short" })).toThrow("32 caracteres");
  });
});
