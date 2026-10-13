import { validateEnvironment } from "./environment";

describe("validateEnvironment", () => {
  it("aplica valores seguros por defecto", () => {
    const result = validateEnvironment({});

    expect(result.DATABASE_ENABLED).toBe("false");
    expect(result.DATABASE_SSL).toBe("false");
    expect(result.PREDICTION_MODE).toBe("disabled");
    expect(result.PREDICTION_SYSTEM_ENABLED).toBe("false");
  });

  it("permite la URL de ejemplo mientras la persistencia está desactivada", () => {
    const result = validateEnvironment({
      DATABASE_ENABLED: "false",
      DATABASE_URL: "postgresql://postgres:change_me@localhost:5432/bagua_limpia",
    });

    expect(result.DATABASE_URL).toContain("bagua_limpia");
  });

  it("rechaza habilitar la base con la contraseña de ejemplo", () => {
    expect(() =>
      validateEnvironment({
        DATABASE_ENABLED: "true",
        DATABASE_URL: "postgresql://postgres:change_me@localhost:5432/bagua_limpia",
      }),
    ).toThrow("contraseña real");
  });

  it("rechaza valores de configuración inválidos", () => {
    expect(() => validateEnvironment({ API_PORT: "70000" })).toThrow("puerto válido");
    expect(() => validateEnvironment({ DATABASE_POOL_SIZE: "0" })).toThrow("entero positivo");
    expect(() => validateEnvironment({ PREDICTION_MODE: "automatic" })).toThrow("PREDICTION_MODE");
  });
});
