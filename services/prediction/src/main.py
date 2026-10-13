"""Punto de entrada del componente predictivo opcional de Bagua Limpia."""

from __future__ import annotations

import os
from enum import StrEnum


class PredictionMode(StrEnum):
    DISABLED = "disabled"
    DESCRIPTIVE = "descriptive"
    PREDICTIVE = "predictive"


def configured_mode() -> PredictionMode:
    if os.getenv("PREDICTION_SYSTEM_ENABLED", "false").lower() != "true":
        return PredictionMode.DISABLED

    raw_mode = os.getenv("PREDICTION_MODE", PredictionMode.DISABLED.value).lower()
    try:
        return PredictionMode(raw_mode)
    except ValueError:
        return PredictionMode.DISABLED


def main() -> int:
    mode = configured_mode()
    if mode is PredictionMode.DISABLED:
        print("Predicción desactivada. No se ejecutará procesamiento analítico.")
        return 0
    if mode is PredictionMode.DESCRIPTIVE:
        print("Modo descriptivo activo. Se generarán únicamente indicadores históricos.")
        return 0

    print("Modo predictivo solicitado. Falta conectar el repositorio y un modelo aprobado.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
