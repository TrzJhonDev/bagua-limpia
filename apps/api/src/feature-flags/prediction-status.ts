// Resuelve el estado efectivo del módulo de predicción (lógica pura).
//
// Orden de decisión:
//  1. Si la administración guardó una configuración en la base («system_features»), manda esa: el modo solo rige cuando se
//     registró la autorización institucional; sin ella, el módulo queda desactivado.
//  2. Si no hay configuración guardada, rigen las variables de entorno (interruptor técnico y modo).

export const PREDICTION_MODES = ["disabled", "descriptive", "predictive"] as const;
export type PredictionMode = (typeof PREDICTION_MODES)[number];

export type StoredPredictionSetting = {
  mode: "DISABLED" | "DESCRIPTIVE" | "PREDICTIVE";
  institutionApproved: boolean;
  changeReason: string | null;
  changedAt: Date;
  changedByName: string | null;
};

export function parsePredictionMode(value?: string): PredictionMode {
  return PREDICTION_MODES.includes(value as PredictionMode) ? (value as PredictionMode) : "disabled";
}

export function resolvePredictionStatus(env: { systemEnabled: boolean; mode: string | undefined }, stored: StoredPredictionSetting | null) {
  const fromEnvironment = env.systemEnabled ? parsePredictionMode(env.mode) : "disabled";

  if (stored) {
    const configuredMode = stored.mode.toLowerCase() as PredictionMode;
    const effectiveMode: PredictionMode = stored.institutionApproved ? configuredMode : "disabled";
    return {
      feature: "prediction",
      source: "database" as const,
      technicalSwitch: true,
      configuredMode,
      effectiveMode,
      available: effectiveMode !== "disabled",
      institutionApproved: stored.institutionApproved,
      reason: stored.changeReason,
      changedAt: stored.changedAt.toISOString(),
      changedBy: stored.changedByName,
      message: describe(effectiveMode),
    };
  }

  return {
    feature: "prediction",
    source: "environment" as const,
    technicalSwitch: env.systemEnabled,
    configuredMode: parsePredictionMode(env.mode),
    effectiveMode: fromEnvironment,
    available: fromEnvironment !== "disabled",
    institutionApproved: false,
    reason: null,
    changedAt: null,
    changedBy: null,
    message: describe(fromEnvironment),
  };
}

function describe(mode: PredictionMode) {
  return mode === "disabled"
    ? "El componente predictivo está desactivado. El sistema principal continúa operativo."
    : "El componente analítico está disponible según la configuración institucional.";
}
