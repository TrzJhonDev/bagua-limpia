import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const PREDICTION_MODES = ["disabled", "descriptive", "predictive"] as const;
type PredictionMode = (typeof PREDICTION_MODES)[number];

@Injectable()
export class FeatureFlagsService {
  constructor(private readonly config: ConfigService) {}

  getPredictionStatus() {
    const technicalSwitch = this.config.get<string>("PREDICTION_SYSTEM_ENABLED") === "true";
    const configuredMode = this.parseMode(this.config.get<string>("PREDICTION_MODE"));
    const effectiveMode: PredictionMode = technicalSwitch ? configuredMode : "disabled";

    return {
      feature: "prediction",
      technicalSwitch,
      configuredMode,
      effectiveMode,
      available: effectiveMode !== "disabled",
      message:
        effectiveMode === "disabled"
          ? "El componente predictivo está desactivado. El sistema principal continúa operativo."
          : "El componente analítico está disponible según la configuración institucional.",
    };
  }

  private parseMode(value?: string): PredictionMode {
    return PREDICTION_MODES.includes(value as PredictionMode)
      ? (value as PredictionMode)
      : "disabled";
  }
}
