import { validateEnvironment } from "./environment";

describe("validateEnvironment", () => {
  const authEnvironment = { AUTH_HMAC_SECRET: "test-secret-with-at-least-32-characters" };

  it("aplica valores seguros por defecto", () => {
    const result = validateEnvironment(authEnvironment);

    expect(result.DATABASE_ENABLED).toBe("false");
    expect(result.DIRECT_URL).toContain("localhost:5432/bagua_limpia_dev");
    expect(result.INCIDENT_CREATION_ENABLED).toBe("false");
    expect(result.INCIDENT_CREATION_MODE).toBe("disabled");
    expect(result.INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS).toBe("");
    expect(result.PREDICTION_MODE).toBe("disabled");
    expect(result.PREDICTION_SYSTEM_ENABLED).toBe("false");
  });

  it("permite la URL de ejemplo mientras la persistencia está desactivada", () => {
    const result = validateEnvironment({
      DATABASE_ENABLED: "false",
      ...authEnvironment,
      DATABASE_URL: "postgresql://bagua_limpia_dev:change_me@localhost:5432/bagua_limpia_dev",
    });

    expect(result.DATABASE_URL).toContain("bagua_limpia_dev");
  });

  it("rechaza habilitar la base con la contraseña de ejemplo", () => {
    expect(() =>
      validateEnvironment({
        DATABASE_ENABLED: "true",
        ...authEnvironment,
        DATABASE_URL: "postgresql://bagua_limpia_dev:change_me@localhost:5432/bagua_limpia_dev",
        DIRECT_URL: "postgresql://bagua_limpia_dev:change_me@localhost:5432/bagua_limpia_dev",
      }),
    ).toThrow("credenciales reales");
  });

  it("rechaza valores de configuración inválidos", () => {
    expect(() => validateEnvironment({ ...authEnvironment, API_PORT: "70000" })).toThrow("puerto válido");
    expect(() => validateEnvironment({ ...authEnvironment, PREDICTION_MODE: "automatic" })).toThrow("PREDICTION_MODE");
    expect(() => validateEnvironment({ ...authEnvironment, INCIDENT_CREATION_MODE: "production" })).toThrow("INCIDENT_CREATION_MODE");
    expect(() => validateEnvironment({
      ...authEnvironment,
      INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: "no-es-un-uuid",
    })).toThrow("UUID válidos");
  });

  it("normaliza la lista explícita de ciudadanos sintéticos", () => {
    const result = validateEnvironment({
      ...authEnvironment,
      INCIDENT_CREATION_MODE: "local-sandbox",
      INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: "34AC39CE-6D95-4D2D-A323-B8AC2A6F3A0E, 34ac39ce-6d95-4d2d-a323-b8ac2a6f3a0e",
    });

    expect(result.INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS).toBe("34ac39ce-6d95-4d2d-a323-b8ac2a6f3a0e");
  });

  it("rechaza un protocolo distinto de PostgreSQL", () => {
    expect(() => validateEnvironment({
      DATABASE_ENABLED: "true",
      ...authEnvironment,
      DATABASE_URL: "mysql://user:secret@db.example.com/app",
      DIRECT_URL: "mysql://user:secret@db.example.com/app",
    })).toThrow("postgresql:");
  });

  it("acepta direcciones de Neon y no permite autorizar la base remota de desarrollo en producción", () => {
    const neon = "postgresql://user:secret@ep-x-pooler.sa-east-1.aws.neon.tech/bagua_limpia_dev?sslmode=require&channel_binding=require";
    const result = validateEnvironment({
      DATABASE_ENABLED: "true",
      ...authEnvironment,
      DATABASE_URL: neon,
      DIRECT_URL: neon.replace("-pooler", ""),
      DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true",
    });
    expect(result.DEVELOPMENT_DATABASE_ALLOW_REMOTE).toBe("true");
    expect(validateEnvironment({ ...authEnvironment }).DEVELOPMENT_DATABASE_ALLOW_REMOTE).toBe("false");

    expect(() => validateEnvironment({ ...authEnvironment, NODE_ENV: "production", DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true" })).toThrow("production");
    expect(() => validateEnvironment({ ...authEnvironment, DEVELOPMENT_DATABASE_ALLOW_REMOTE: "si" })).toThrow("true o false");
  });

  it("exige un secreto HMAC robusto", () => {
    expect(() => validateEnvironment({ AUTH_HMAC_SECRET: "short" })).toThrow("32 caracteres");
  });
});
