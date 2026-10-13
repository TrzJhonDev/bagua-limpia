import { createDataSourceOptions, createNestDatabaseOptions } from "./database.options";

const environment = {
  enabled: false,
  poolSize: 7,
  ssl: false,
  url: "postgresql://postgres:secret@localhost:5432/bagua_limpia",
};

describe("database options", () => {
  it("nunca habilita synchronize", () => {
    const options = createDataSourceOptions(environment);

    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
    expect(options.type).toBe("postgres");
  });

  it("usa inicialización manual cuando la persistencia está desactivada", () => {
    const options = createNestDatabaseOptions(environment);

    expect(options.manualInitialization).toBe(true);
    expect(options.retryAttempts).toBe(3);
  });

  it("habilita la inicialización al activar la persistencia", () => {
    const options = createNestDatabaseOptions({ ...environment, enabled: true });

    expect(options.manualInitialization).toBe(false);
  });
});
