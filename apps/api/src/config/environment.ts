export type PredictionMode = "disabled" | "descriptive" | "predictive";
export type IncidentCreationMode = "disabled" | "local-sandbox" | "verified-citizens";
export type IdentityVerificationProviderName = "disabled" | "simulated" | "apisperu" | "reniec-pide";

export interface ValidatedEnvironment extends NodeJS.ProcessEnv {
  API_PORT: string;
  AUTH_HMAC_SECRET: string;
  AUTH_MAX_ATTEMPTS: string;
  AUTH_WINDOW_MINUTES: string;
  DATABASE_ENABLED: "true" | "false";
  DATABASE_URL: string;
  DIRECT_URL: string;
  DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true" | "false";
  AUTH_COOKIE_SECURE: "true" | "false";
  INCIDENT_CREATION_ENABLED: "true" | "false";
  INCIDENT_CREATION_MODE: IncidentCreationMode;
  INCIDENT_IDEMPOTENCY_TTL_HOURS: string;
  INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: string;
  IDENTITY_VERIFICATION_PROVIDER: IdentityVerificationProviderName;
  APISPERU_TOKEN: string;
  APISPERU_BASE_URL: string;
  APISPERU_MONTHLY_QUOTA: string;
  GEOCODING_SEARCH_URL: string;
  MAP_TILE_URL: string;
  NODE_ENV: "development" | "test" | "production";
  PREDICTION_MODE: PredictionMode;
  PREDICTION_SYSTEM_ENABLED: "true" | "false";
  SESSION_COOKIE_NAME: string;
  SESSION_TTL_MINUTES: string;
  TRUST_PROXY_HOPS: string;
  WEB_ORIGIN: string;
}

const predictionModes = new Set<PredictionMode>(["disabled", "descriptive", "predictive"]);
const incidentCreationModes = new Set<IncidentCreationMode>(["disabled", "local-sandbox", "verified-citizens"]);
const identityProviders = new Set<IdentityVerificationProviderName>(["disabled", "simulated", "apisperu", "reniec-pide"]);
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

function parseNonNegativeInteger(value: string | undefined, fallback: number, name: string): string {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} debe ser un entero igual o mayor que cero.`);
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
    "postgresql://bagua_limpia_dev:change_me@localhost:5432/bagua_limpia_dev",
    "DATABASE_URL",
    ["postgresql:", "postgres:"],
  );
  const directUrl = parseUrl(
    env.DIRECT_URL,
    "postgresql://bagua_limpia_dev:change_me@localhost:5432/bagua_limpia_dev",
    "DIRECT_URL",
    ["postgresql:", "postgres:"],
  );
  if (databaseEnabled === "true") {
    if (new URL(databaseUrl).password === "change_me" || new URL(directUrl).password === "change_me") {
      throw new Error("DATABASE_URL y DIRECT_URL deben usar credenciales reales antes de habilitar MySQL.");
    }
  }

  const predictionMode = (env.PREDICTION_MODE ?? "disabled") as PredictionMode;
  if (!predictionModes.has(predictionMode)) {
    throw new Error("PREDICTION_MODE debe ser disabled, descriptive o predictive.");
  }

  const incidentCreationMode = (env.INCIDENT_CREATION_MODE ?? "disabled") as IncidentCreationMode;
  if (!incidentCreationModes.has(incidentCreationMode)) {
    throw new Error("INCIDENT_CREATION_MODE debe ser disabled, local-sandbox o verified-citizens.");
  }
  const sandboxCitizenIds = (env.INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (sandboxCitizenIds.some((value) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value))) {
    throw new Error("INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS debe contener UUID válidos separados por comas.");
  }

  const nodeEnvironment = env.NODE_ENV ?? "development";
  if (!nodeEnvironments.has(nodeEnvironment)) {
    throw new Error("NODE_ENV debe ser development, test o production.");
  }

  // Autoriza usar un servidor remoto (Neon) como base de DESARROLLO: nunca puede combinarse con producción.
  const allowRemoteDevelopmentDatabase = parseBoolean(env.DEVELOPMENT_DATABASE_ALLOW_REMOTE, false, "DEVELOPMENT_DATABASE_ALLOW_REMOTE");
  if (allowRemoteDevelopmentDatabase === "true" && nodeEnvironment === "production") {
    throw new Error("DEVELOPMENT_DATABASE_ALLOW_REMOTE=true no está permitido con NODE_ENV=production.");
  }

  const identityProvider = (env.IDENTITY_VERIFICATION_PROVIDER?.trim() || "disabled") as IdentityVerificationProviderName;
  if (!identityProviders.has(identityProvider)) {
    throw new Error("IDENTITY_VERIFICATION_PROVIDER debe ser disabled, simulated, apisperu o reniec-pide.");
  }
  // El proveedor simulado nunca puede usarse fuera de desarrollo o pruebas.
  if (identityProvider === "simulated" && nodeEnvironment === "production") {
    throw new Error("IDENTITY_VERIFICATION_PROVIDER=simulated no está permitido con NODE_ENV=production.");
  }

  // apisperu es un servicio de terceros sin garantía de validez oficial: solo para desarrollo.
  if (identityProvider === "apisperu" && nodeEnvironment === "production") {
    throw new Error("IDENTITY_VERIFICATION_PROVIDER=apisperu no está permitido con NODE_ENV=production.");
  }
  const apisPeruToken = env.APISPERU_TOKEN?.trim() ?? "";
  if (identityProvider === "apisperu" && (apisPeruToken.length < 20 || /^(change_me|replace_with)/.test(apisPeruToken))) {
    // El mensaje nunca incluye el valor configurado.
    throw new Error("APISPERU_TOKEN debe contener el token real de apisperu.com antes de usar ese proveedor.");
  }

  const authSecret = env.AUTH_HMAC_SECRET?.trim() ?? "";
  if (authSecret.length < 32 || authSecret.startsWith("replace_with")) {
    throw new Error("AUTH_HMAC_SECRET debe contener al menos 32 caracteres aleatorios.");
  }

  const cookieName = env.SESSION_COOKIE_NAME?.trim() || "bagua_session";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cookieName)) {
    throw new Error("SESSION_COOKIE_NAME contiene caracteres no permitidos.");
  }

  return {
    ...env,
    API_PORT: parsePort(env.API_PORT, 3001, "API_PORT"),
    AUTH_HMAC_SECRET: authSecret,
    AUTH_MAX_ATTEMPTS: parsePositiveInteger(env.AUTH_MAX_ATTEMPTS, 5, "AUTH_MAX_ATTEMPTS"),
    AUTH_WINDOW_MINUTES: parsePositiveInteger(env.AUTH_WINDOW_MINUTES, 15, "AUTH_WINDOW_MINUTES"),
    DATABASE_ENABLED: databaseEnabled,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
    DEVELOPMENT_DATABASE_ALLOW_REMOTE: allowRemoteDevelopmentDatabase,
    AUTH_COOKIE_SECURE: parseBoolean(env.AUTH_COOKIE_SECURE, false, "AUTH_COOKIE_SECURE"),
    INCIDENT_CREATION_ENABLED: parseBoolean(
      env.INCIDENT_CREATION_ENABLED,
      false,
      "INCIDENT_CREATION_ENABLED",
    ),
    INCIDENT_CREATION_MODE: incidentCreationMode,
    INCIDENT_IDEMPOTENCY_TTL_HOURS: parsePositiveInteger(
      env.INCIDENT_IDEMPOTENCY_TTL_HOURS,
      24,
      "INCIDENT_IDEMPOTENCY_TTL_HOURS",
    ),
    INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: [...new Set(sandboxCitizenIds)].join(","),
    IDENTITY_VERIFICATION_PROVIDER: identityProvider,
    APISPERU_TOKEN: apisPeruToken,
    APISPERU_BASE_URL: parseUrl(env.APISPERU_BASE_URL, "https://dniruc.apisperu.com", "APISPERU_BASE_URL", ["https:"]),
    APISPERU_MONTHLY_QUOTA: parseNonNegativeInteger(env.APISPERU_MONTHLY_QUOTA, 1000, "APISPERU_MONTHLY_QUOTA"),
    GEOCODING_SEARCH_URL: parseUrl(
      env.GEOCODING_SEARCH_URL,
      "https://nominatim.openstreetmap.org/search",
      "GEOCODING_SEARCH_URL",
      ["https:"],
    ),
    MAP_TILE_URL: parseUrl(
      env.MAP_TILE_URL,
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      "MAP_TILE_URL",
      ["https:"],
    ),
    NODE_ENV: nodeEnvironment as ValidatedEnvironment["NODE_ENV"],
    PREDICTION_MODE: predictionMode,
    PREDICTION_SYSTEM_ENABLED: parseBoolean(env.PREDICTION_SYSTEM_ENABLED, false, "PREDICTION_SYSTEM_ENABLED"),
    SESSION_COOKIE_NAME: cookieName,
    SESSION_TTL_MINUTES: parsePositiveInteger(env.SESSION_TTL_MINUTES, 480, "SESSION_TTL_MINUTES"),
    TRUST_PROXY_HOPS: parseNonNegativeInteger(env.TRUST_PROXY_HOPS, 0, "TRUST_PROXY_HOPS"),
    WEB_ORIGIN: parseUrl(env.WEB_ORIGIN, "http://localhost:3000", "WEB_ORIGIN", ["http:", "https:"]),
  };
}
