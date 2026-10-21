import { assertLocalDevelopmentDatabase } from "./local-development-database";

const localUrl = "mysql://synthetic:synthetic@localhost:3306/bagua_limpia_dev";

describe("assertLocalDevelopmentDatabase", () => {
  it("acepta exclusivamente la base MySQL local de desarrollo", () => {
    expect(() => assertLocalDevelopmentDatabase("development", localUrl)).not.toThrow();
  });

  it("rechaza el entorno de producción antes de conectarse", () => {
    expect(() => assertLocalDevelopmentDatabase("production", localUrl)).toThrow(
      "NODE_ENV=development",
    );
  });

  it.each([
    "mysql://synthetic:synthetic@db.example.test:3306/bagua_limpia_dev",
    "mysql://synthetic:synthetic@localhost:3307/bagua_limpia_dev",
    "mysql://synthetic:synthetic@localhost:3306/otra_base",
    "postgresql://synthetic:synthetic@localhost:3306/bagua_limpia_dev",
  ])("rechaza un destino distinto del MySQL local autorizado", (connectionString) => {
    expect(() => assertLocalDevelopmentDatabase("development", connectionString)).toThrow(
      "localhost:3306/bagua_limpia_dev",
    );
  });
});
