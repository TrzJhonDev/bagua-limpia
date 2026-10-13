export type PredictionMode = "disabled" | "descriptive" | "predictive";

export interface ValidatedEnvironment extends NodeJS.ProcessEnv {
  API_PORT: string;
  DATABASE_ENABLED: "true" | "false";
  DATABASE_POOL_SIZE: string;
  DATABASE_SSL: "true" | "false";
  DATABASE_URL: string;
  NODE_ENV: "development" | "test" | "production";
  PREDICTION_MODE: PredictionMode;
  PREDICTION_SYSTEM_ENABLED: "true" | "false";
  WEB_ORIGIN: string;
}

const predictionModes = new Set<PredictionMode>(["disabled", "descriptive", "predictive"]);
const nodeEnvironments = new Set(["development", "test", "production"]);

function parseBoolean(value: string | undefined, fallback: boolean, name: string): "true" | "false" {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return fallback ? "true" : "false";
  if (normalized !== "true" && normalized !== "false") {
    throw new Error(`${name} debe ser true o false.`);
  }
  return normalized;
}

function parsePort(value: string | undefined, fallback: number, name: string): string {
  const port = Number(value ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} debe ser un puerto válido entre 1 y 65535.`);
  }
  return String(port);
}

function parsePositiveInteger(value: string | undefined, fallback: number, name: string): string {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} debe ser un entero positivo.`);
  }
  return String(parsed);
}

function parseUrl(value: string | undefined, fallback: string, name: string, protocols: string[]): string {
  const candidate = value?.trim() || fallback;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`${name} debe ser una URL válida.`);
  }
  if (!protocols.includes(parsed.protocol)) {
    throw new Error(`${name} debe usar uno de estos protocolos: ${protocols.join(", ")}.`);
  }
  return candidate;
}

export function validateEnvironment(input: Record<string, unknown>): ValidatedEnvironment {
  const env = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === undefined ? undefined : String(value)]),
  ) as NodeJS.ProcessEnv;

  const databaseEnabled = parseBoolean(env.DATABASE_ENABLED, false, "DATABASE_ENABLED");
  const databaseUrl = parseUrl(
    env.DATABASE_URL,
    "postgresql://postgres:change_me@localhost:5432/bagua_limpia",
    "DATABASE_URL",
    ["postgresql:", "postgres:"],
  );
  if (databaseEnabled === "true" && new URL(databaseUrl).password === "change_me") {
    throw new Error("DATABASE_URL debe usar una contraseña real antes de habilitar la base de datos.");
  }

  const predictionMode = (env.PREDICTION_MODE ?? "disabled") as PredictionMode;
  if (!predictionModes.has(predictionMode)) {
    throw new Error("PREDICTION_MODE debe ser disabled, descriptive o predictive.");
  }

  const nodeEnvironment = env.NODE_ENV ?? "development";
  if (!nodeEnvironments.has(nodeEnvironment)) {
    throw new Error("NODE_ENV debe ser development, test o production.");
  }

  return {
    ...env,
    API_PORT: parsePort(env.API_PORT, 3001, "API_PORT"),
    DATABASE_ENABLED: databaseEnabled,
    DATABASE_POOL_SIZE: parsePositiveInteger(env.DATABASE_POOL_SIZE, 10, "DATABASE_POOL_SIZE"),
    DATABASE_SSL: parseBoolean(env.DATABASE_SSL, false, "DATABASE_SSL"),
    DATABASE_URL: databaseUrl,
    NODE_ENV: nodeEnvironment as ValidatedEnvironment["NODE_ENV"],
    PREDICTION_MODE: predictionMode,
    PREDICTION_SYSTEM_ENABLED: parseBoolean(env.PREDICTION_SYSTEM_ENABLED, false, "PREDICTION_SYSTEM_ENABLED"),
    WEB_ORIGIN: parseUrl(env.WEB_ORIGIN, "http://localhost:3000", "WEB_ORIGIN", ["http:", "https:"]),
  };
}
