"""Lectura de incidencias y escritura de versiones de modelo y predicciones en PostgreSQL."""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import pandas as pd
import psycopg

from training import TrainingResult

DEVELOPMENT_DATABASE = "bagua_limpia_dev"
LIBPQ_PARAMETERS = {"sslmode", "channel_binding", "connect_timeout"}


def load_environment(path: Path) -> None:
    """Lee un .env sencillo (CLAVE=valor) sin pisar variables ya definidas."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        text = line.strip()
        if not text or text.startswith("#") or "=" not in text:
            continue
        key, _, value = text.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def libpq_url(url: str) -> str:
    """Quita parámetros que solo entiende Prisma (pgbouncer, schema, etc.) para que psycopg acepte la dirección."""
    parts = urlsplit(url)
    kept = [(key, value) for key, value in parse_qsl(parts.query) if key in LIBPQ_PARAMETERS]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(kept), ""))


def connect(url: str, allow_remote_development: bool) -> psycopg.Connection:
    connection = psycopg.connect(libpq_url(url))
    name = connection.execute("SELECT current_database()").fetchone()[0]
    if name != DEVELOPMENT_DATABASE:
        connection.close()
        raise RuntimeError(f"Por seguridad solo se entrena contra la base «{DEVELOPMENT_DATABASE}»; esta es «{name}».")
    host = urlsplit(url).hostname or ""
    if host not in {"localhost", "127.0.0.1", "::1"} and not allow_remote_development:
        connection.close()
        raise RuntimeError("La base es remota: define DEVELOPMENT_DATABASE_ALLOW_REMOTE=true para confirmarlo.")
    return connection


def read_training_data(connection: psycopg.Connection) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Solo sectores e incidencias SINTÉTICAS con sector; se excluyen las rechazadas."""
    sectors = connection.execute(
        "SELECT id, name, boundary_geojson FROM sectors WHERE is_synthetic AND active ORDER BY name"
    ).fetchall()
    sector_frame = pd.DataFrame(sectors, columns=["id", "name", "boundary"])
    incidents = connection.execute(
        "SELECT sector_id, created_at FROM incidents "
        "WHERE is_synthetic AND sector_id IS NOT NULL AND status <> 'REJECTED' ORDER BY created_at"
    ).fetchall()
    return pd.DataFrame(incidents, columns=["sector_id", "created_at"]), sector_frame


def save_result(connection: psycopg.Connection, result: TrainingResult, now: datetime | None = None) -> str:
    """Guarda la versión SIN activarla: una persona debe aprobarla en el panel."""
    now = now or datetime.now(UTC)
    stamp = (now - timedelta(hours=5)).strftime("%Y%m%d-%H%M%S")  # hora de Lima
    version = f"{result.version_suffix}-{stamp}"
    version_id = str(uuid.uuid4())
    with connection.transaction():
        connection.execute(
            "INSERT INTO model_versions (id, version, algorithm, training_started_at, training_ended_at, metrics, active) "
            "VALUES (%s, %s, %s, %s, %s, %s, false)",
            (version_id, version, result.algorithm, result.trained_from, result.trained_to, json.dumps(result.metrics)),
        )
        for prediction in result.predictions:
            connection.execute(
                "INSERT INTO predictions (id, sector_id, target_started_at, target_ended_at, probability, risk_level, "
                "model_version_id, data_quality, associated_factors) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (
                    str(uuid.uuid4()),
                    prediction["sector_id"],
                    prediction["target_start"],
                    prediction["target_end"],
                    prediction["probability"],
                    prediction["risk_level"],
                    version_id,
                    json.dumps(prediction["data_quality"]),
                    json.dumps(prediction["factors"]),
                ),
            )
    return version
