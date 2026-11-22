import { resolvePredictionStatus, type StoredPredictionSetting } from "./prediction-status";

const stored = (overrides: Partial<StoredPredictionSetting> = {}): StoredPredictionSetting => ({
  mode: "PREDICTIVE",
  institutionApproved: true,
  changeReason: "Demostración para la sustentación",
  changedAt: new Date("2026-11-21T20:00:00Z"),
  changedByName: "Administrador",
  ...overrides,
});

describe("estado del módulo de predicción", () => {
  it("sin configuración guardada rige el entorno y por defecto está desactivado", () => {
    const status = resolvePredictionStatus({ systemEnabled: false, mode: "predictive" }, null);
    expect(status).toMatchObject({ source: "environment", effectiveMode: "disabled", available: false });
    expect(resolvePredictionStatus({ systemEnabled: true, mode: "predictive" }, null)).toMatchObject({ effectiveMode: "predictive", available: true });
    expect(resolvePredictionStatus({ systemEnabled: true, mode: "otro" }, null).effectiveMode).toBe("disabled");
  });

  it("la configuración guardada manda sobre el entorno cuando tiene autorización institucional", () => {
    const status = resolvePredictionStatus({ systemEnabled: false, mode: undefined }, stored());
    expect(status).toMatchObject({ source: "database", configuredMode: "predictive", effectiveMode: "predictive", available: true, changedBy: "Administrador" });
  });

  it("sin autorización institucional el módulo queda desactivado aunque el modo esté elegido", () => {
    const status = resolvePredictionStatus({ systemEnabled: true, mode: "predictive" }, stored({ institutionApproved: false }));
    expect(status).toMatchObject({ configuredMode: "predictive", effectiveMode: "disabled", available: false });
  });

  it("el modo descriptivo está disponible pero no es predictivo", () => {
    expect(resolvePredictionStatus({ systemEnabled: false, mode: undefined }, stored({ mode: "DESCRIPTIVE" }))).toMatchObject({ effectiveMode: "descriptive", available: true });
  });

  it("desactivar desde la base apaga el módulo aunque el entorno lo active", () => {
    expect(resolvePredictionStatus({ systemEnabled: true, mode: "predictive" }, stored({ mode: "DISABLED", institutionApproved: false })).available).toBe(false);
  });
});
