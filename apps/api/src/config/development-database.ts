/**
 * Protección de la base de datos de DESARROLLO.
 *
 * Los datos sintéticos, las cuentas de prueba y las limpiezas solo pueden tocar una base que sea,
 * sin lugar a dudas, de desarrollo. Una base de producción nunca debe cumplir estas condiciones:
 *  1. NODE_ENV=development.
 *  2. La base de datos se llama exactamente `bagua_limpia_dev`.
 *  3. Si el servidor no es local (por ejemplo Neon), hay que autorizarlo expresamente con
 *     DEVELOPMENT_DATABASE_ALLOW_REMOTE=true. Esa variable no se admite con NODE_ENV=production.
 */
export const DEVELOPMENT_DATABASE_NAME = "bagua_limpia_dev";

const POSTGRES_PROTOCOLS = ["postgresql:", "postgres:"];
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];

export type DevelopmentDatabaseOptions = { allowRemote: boolean };

export function developmentDatabaseOptionsFromEnvironment(environment: NodeJS.ProcessEnv = process.env): DevelopmentDatabaseOptions {
  return { allowRemote: environment.DEVELOPMENT_DATABASE_ALLOW_REMOTE?.trim().toLowerCase() === "true" };
}

/** Devuelve por qué la dirección NO es de la base de desarrollo, o null si lo es. */
export function developmentDatabaseProblem(connectionString: string, options: DevelopmentDatabaseOptions): string | null {
  let target: URL;
  try {
    target = new URL(connectionString);
  } catch {
    return "DATABASE_URL no es una dirección de PostgreSQL válida.";
  }
  if (!POSTGRES_PROTOCOLS.includes(target.protocol)) {
    return "DATABASE_URL debe ser una dirección de PostgreSQL (postgresql://).";
  }
  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ""));
  if (databaseName !== DEVELOPMENT_DATABASE_NAME) {
    return `La base de datos debe llamarse ${DEVELOPMENT_DATABASE_NAME}.`;
  }
  if (!LOCAL_HOSTS.includes(target.hostname) && !options.allowRemote) {
    return "El servidor de la base de datos no es local. Para usarlo en desarrollo establece DEVELOPMENT_DATABASE_ALLOW_REMOTE=true.";
  }
  return null;
}

export function isDevelopmentDatabaseUrl(connectionString: string, options: DevelopmentDatabaseOptions) {
  return developmentDatabaseProblem(connectionString, options) === null;
}

export function assertDevelopmentDatabase(nodeEnvironment: string | undefined, connectionString: string, options: DevelopmentDatabaseOptions) {
  if (nodeEnvironment !== "development") {
    throw new Error("Esta operación solo puede ejecutarse con NODE_ENV=development.");
  }
  const problem = developmentDatabaseProblem(connectionString, options);
  if (problem) throw new Error(`Esta operación solo puede ejecutarse contra la base de desarrollo. ${problem}`);
}

// «servidor/base» sin usuario, contraseña ni parámetros: seguro para mostrar en pantalla.
export function describeDatabaseTarget(connectionString: string) {
  try {
    const target = new URL(connectionString);
    return `${target.hostname}${target.port ? `:${target.port}` : ""}${target.pathname}`;
  } catch {
    return "(dirección no válida)";
  }
}
