from datetime import UTC, date, datetime, timedelta

import numpy as np
import pandas as pd
import pytest

from persistence import libpq_url
from training import (
    FEATURES,
    WARMUP_WEEKS,
    chronological_split,
    is_holiday_week,
    risk_level,
    train_and_predict,
    weekly_panel,
)

TODAY = date(2026, 11, 21)  # sábado


def make_sectors(count: int = 4) -> pd.DataFrame:
    return pd.DataFrame(
        [
            {
                "id": f"s{index}",
                "name": f"Cuadrante {index}",
                "boundary": {"properties": {"poiCounts": {"mercado": 1 if index == 0 else 0, "hospital": 0, "terminal": 0, "colegio": index}}},
            }
            for index in range(count)
        ]
    )


def make_incidents(weeks: int = 90, seed: int = 1) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    start = datetime(2026, 11, 16, tzinfo=UTC) - timedelta(weeks=weeks)
    rows = []
    for week in range(weeks):
        for sector in range(4):
            # El sector 0 (con mercado) acumula casi todas las semanas; los demás, rara vez.
            rate = 0.8 if sector == 0 else 0.15
            for _ in range(rng.poisson(rate)):
                rows.append({"sector_id": f"s{sector}", "created_at": start + timedelta(weeks=week, days=int(rng.integers(0, 7)), hours=12)})
    return pd.DataFrame(rows)


def test_weekly_panel_has_one_row_per_sector_and_week_and_no_label_for_the_last_week():
    panel = weekly_panel(make_incidents(), make_sectors(), TODAY)
    assert panel.groupby("sector_id").size().nunique() == 1
    last = panel["monday"].max()
    assert last == date(2026, 11, 9)  # última semana completa antes de la del 16 de noviembre
    assert panel[panel["monday"] == last]["y"].isna().all()
    assert panel.dropna(subset=["y"])["y"].isin([0.0, 1.0]).all()


def test_chronological_split_never_mixes_future_into_the_past():
    train, valid, test = chronological_split(weekly_panel(make_incidents(), make_sectors(), TODAY))
    assert train["monday"].max() < valid["monday"].min()
    assert valid["monday"].max() < test["monday"].min()
    assert len(train) > len(valid) > 0 and len(test) > 0
    assert train["monday"].nunique() > WARMUP_WEEKS


def test_training_ranks_the_busy_sector_first_and_is_reproducible():
    first = train_and_predict(make_incidents(), make_sectors(), TODAY, seed=7)
    second = train_and_predict(make_incidents(), make_sectors(), TODAY, seed=7)
    assert [p["probability"] for p in first.predictions] == [p["probability"] for p in second.predictions]
    best = max(first.predictions, key=lambda p: p["probability"])
    assert best["sector_id"] == "s0"
    assert first.metrics["synthetic"] is True
    assert set(first.metrics["modelos"]) == {"Regresión logística", "Random Forest", "Random Forest sin límite de profundidad"}
    assert first.metrics["modelo_elegido"] in {"Regresión logística", "Random Forest"}
    for model in first.metrics["modelos"].values():
        assert {"entrenamiento", "validacion", "prueba", "diagnostico", "curva_aprendizaje", "calibracion_prueba"} <= set(model)
        assert model["diagnostico"]["estado"] in {"SUBAJUSTE", "AJUSTE_ADECUADO", "SOBREAJUSTE_MODERADO", "SOBREAJUSTE_ALTO"}
    assert len(first.metrics["busqueda_random_forest"]) == 16
    assert len(first.metrics["busqueda_logistica"]) == 7
    for model in first.metrics["modelos"].values():
        assert {"temporal", "sectores_no_vistos"} == set(model["validacion_cruzada"])
    assert first.predictions[0]["target_start"] == date(2026, 11, 16)
    assert first.predictions[0]["target_end"] == date(2026, 11, 22)
    assert {p["risk_level"] for p in first.predictions} <= {"ALTO", "MEDIO", "BAJO"}
    assert abs(sum(item["importancia"] for item in first.metrics["importancia_factores"]) - 1) < 0.01
    assert len(FEATURES) == 10


def test_fit_diagnosis_flags_overfitting_and_underfitting():
    from training import diagnose_fit

    assert diagnose_fit(0.95, 0.55, 0.2)["estado"] == "SOBREAJUSTE_ALTO"
    assert diagnose_fit(0.75, 0.60, 0.2)["estado"] == "SOBREAJUSTE_MODERADO"
    assert diagnose_fit(0.60, 0.57, 0.2)["estado"] == "AJUSTE_ADECUADO"
    assert diagnose_fit(0.30, 0.28, 0.2)["estado"] == "SUBAJUSTE"


def test_short_history_is_rejected():
    with pytest.raises(ValueError, match="demasiado corto"):
        weekly_panel(make_incidents(weeks=20), make_sectors(), TODAY)


def test_holiday_week_and_risk_levels():
    assert is_holiday_week(date(2026, 7, 27))
    assert not is_holiday_week(date(2026, 3, 2))
    assert risk_level(0.6, 0.2) == "ALTO"
    assert risk_level(0.5, 0.6) == "BAJO"  # por debajo del umbral del modelo
    assert risk_level(0.3, 0.2) == "MEDIO"
    assert risk_level(0.1, 0.2) == "BAJO"


def test_libpq_url_drops_prisma_only_parameters():
    url = libpq_url("postgresql://u:p@host/db?sslmode=require&pgbouncer=true&schema=public&channel_binding=require")
    assert "pgbouncer" not in url and "schema" not in url
    assert "sslmode=require" in url and "channel_binding=require" in url
