"""Entrena el modelo de riesgo con las incidencias SINTÉTICAS de la base de desarrollo y guarda la versión como pendiente.

Uso (desde la raíz del repositorio, con el entorno virtual de services/prediction):
    services/prediction/.venv/Scripts/python services/prediction/src/train.py
    services/prediction/.venv/Scripts/python services/prediction/src/train.py --semilla 2026 --probar
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from persistence import connect, load_environment, read_training_data, save_result
from training import train_and_predict


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Entrena el modelo de riesgo de Bagua Limpia (datos sintéticos).")
    parser.add_argument("--semilla", type=int, default=2026, help="Semilla para repetir el mismo resultado.")
    parser.add_argument("--probar", action="store_true", help="Entrena y muestra las métricas sin guardar nada.")
    args = parser.parse_args(argv)

    load_environment(Path(__file__).resolve().parents[3] / ".env")
    url = os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL")
    if not url:
        print("Falta DIRECT_URL o DATABASE_URL en el .env de la raíz.", file=sys.stderr)
        return 1
    allow_remote = os.getenv("DEVELOPMENT_DATABASE_ALLOW_REMOTE", "false").lower() == "true"

    with connect(url, allow_remote) as connection:
        incidents, sectors = read_training_data(connection)
        today = (datetime.now(UTC) - timedelta(hours=5)).date()
        result = train_and_predict(incidents, sectors, today, seed=args.semilla)
        metrics = result.metrics
        chosen = metrics["modelos"][metrics["modelo_elegido"]]["prueba"]
        print(f"Incidencias usadas: {metrics['incidencias_usadas']} en {metrics['sectores']} sectores.")
        for name, data in metrics["modelos"].items():
            test = data["prueba"]
            tag = " (referencia, no se elige)" if data.get("referencia") else ""
            print(f"  {name}{tag}: PR-AUC entren. {data['entrenamiento']['pr_auc']} | valid. {data['validacion']['pr_auc']} | prueba {test['pr_auc']}; exactitud prueba {test['exactitud']} (base {test['exactitud_base']}), F1 {test['f1']} -> {data['diagnostico']['estado']}")
        print(f"Modelo elegido: {metrics['modelo_elegido']} (umbral {metrics['umbral']}; línea base PR-AUC {metrics['linea_base_pr_auc']}; F1 en prueba {chosen['f1']}).")
        if args.probar:
            print("Modo de prueba: no se guardó nada.")
            return 0
        version = save_result(connection, result)
        print(f"Versión guardada: {version} (pendiente de aprobación en el panel, /admin/prediccion).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
