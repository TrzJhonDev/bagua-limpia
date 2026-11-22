"""Entrenamiento del modelo de riesgo de acumulación por sector y semana (lógica pura, sin base de datos).

Pregunta que responde: «dado lo ocurrido hasta esta semana, ¿cuál es la probabilidad de que el sector tenga al menos
una incidencia la semana siguiente?». Es un apoyo a la decisión humana, no una orden.

Con datos sintéticos el modelo solo aprende las reglas con las que se generaron esos datos; no describe a Bagua.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

LIMA_OFFSET = timedelta(hours=5)  # Lima no usa horario de verano
WARMUP_WEEKS = 12
FIXED_HOLIDAYS = {(1, 1), (5, 1), (6, 29), (7, 28), (7, 29), (8, 30), (10, 8), (11, 1), (12, 8), (12, 9), (12, 25)}

FEATURES = [
    "inc_semana",
    "inc_4s",
    "inc_12s",
    "estacion_sin",
    "estacion_cos",
    "feriado",
    "mercados",
    "hospitales",
    "terminales",
    "colegios",
]
FEATURE_LABELS = {
    "inc_semana": "Incidencias de la última semana",
    "inc_4s": "Incidencias de las últimas 4 semanas",
    "inc_12s": "Incidencias de las últimas 12 semanas",
    "estacion_sin": "Época del año (lluvias)",
    "estacion_cos": "Época del año (lluvias)",
    "feriado": "Semana con feriado",
    "mercados": "Mercado en el sector",
    "hospitales": "Hospitales en el sector",
    "terminales": "Terminal terrestre en el sector",
    "colegios": "Colegios en el sector",
}
RISK_HIGH, RISK_MEDIUM, RISK_LOW = "ALTO", "MEDIO", "BAJO"


@dataclass
class TrainingResult:
    version_suffix: str
    algorithm: str
    metrics: dict
    predictions: list[dict]
    trained_from: datetime
    trained_to: datetime


def to_lima(instants: pd.Series) -> pd.Series:
    """Convierte instantes UTC a hora de Lima (sin zona, para agrupar por día)."""
    return (pd.to_datetime(instants, utc=True) - LIMA_OFFSET).dt.tz_localize(None)


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def is_holiday_week(monday: date) -> bool:
    return any(((monday + timedelta(days=offset)).month, (monday + timedelta(days=offset)).day) in FIXED_HOLIDAYS for offset in range(7))


def season_features(monday: date) -> tuple[float, float]:
    angle = 2 * math.pi * (monday.isocalendar().week - 1) / 52
    return math.sin(angle), math.cos(angle)


def poi_columns(sectors: pd.DataFrame) -> pd.DataFrame:
    """Cuenta los puntos de interés de cada sector a partir del GeoJSON guardado en la base."""
    rows = []
    for _, sector in sectors.iterrows():
        counts = ((sector["boundary"] or {}).get("properties") or {}).get("poiCounts") or {}
        rows.append(
            {
                "sector_id": sector["id"],
                "mercados": int(counts.get("mercado", 0)),
                "hospitales": int(counts.get("hospital", 0)),
                "terminales": int(counts.get("terminal", 0)),
                "colegios": int(counts.get("colegio", 0)),
            }
        )
    return pd.DataFrame(rows)


def weekly_panel(incidents: pd.DataFrame, sectors: pd.DataFrame, today: date) -> pd.DataFrame:
    """Una fila por sector y semana completa, con los conteos acumulados hasta esa semana y el objetivo de la siguiente."""
    if incidents.empty:
        raise ValueError("No hay incidencias para entrenar.")
    local = incidents.assign(day=to_lima(incidents["created_at"]).dt.date)
    local["monday"] = local["day"].map(week_start)
    last_complete = week_start(today) - timedelta(days=7)
    first = local["monday"].min()
    mondays = [first + timedelta(days=7 * n) for n in range(((last_complete - first).days // 7) + 1)]
    if len(mondays) < WARMUP_WEEKS + 30:
        raise ValueError("El historial es demasiado corto: se necesitan al menos 42 semanas completas.")

    counts = local.groupby(["sector_id", "monday"]).size().rename("n").reset_index()
    pois = poi_columns(sectors)
    frames = []
    for sector_id in sectors["id"]:
        series = counts[counts["sector_id"] == sector_id].set_index("monday")["n"].reindex(mondays, fill_value=0).astype(float)
        frame = pd.DataFrame({"monday": mondays, "n": series.to_numpy()})
        frame["sector_id"] = sector_id
        frame["inc_semana"] = frame["n"]
        frame["inc_4s"] = frame["n"].rolling(4, min_periods=1).sum()
        frame["inc_12s"] = frame["n"].rolling(12, min_periods=1).sum()
        frame["next_n"] = frame["n"].shift(-1)
        frames.append(frame)
    panel = pd.concat(frames, ignore_index=True)

    targets = panel["monday"].map(lambda monday: monday + timedelta(days=7))
    panel["target_monday"] = targets
    seasons = targets.map(season_features)
    panel["estacion_sin"] = [pair[0] for pair in seasons]
    panel["estacion_cos"] = [pair[1] for pair in seasons]
    panel["feriado"] = targets.map(is_holiday_week).astype(int)
    panel = panel.merge(pois, on="sector_id", how="left")
    panel["y"] = (panel["next_n"] >= 1).astype(float).where(panel["next_n"].notna())
    return panel


def chronological_split(panel: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """70 % / 15 % / 15 % de las semanas, en orden cronológico (nunca se mezcla el futuro con el pasado)."""
    labeled = panel.dropna(subset=["y"])
    weeks = sorted(labeled["monday"].unique())[WARMUP_WEEKS:]
    train_end, valid_end = int(len(weeks) * 0.70), int(len(weeks) * 0.85)
    train_weeks, valid_weeks, test_weeks = set(weeks[:train_end]), set(weeks[train_end:valid_end]), set(weeks[valid_end:])
    return (
        labeled[labeled["monday"].isin(train_weeks)],
        labeled[labeled["monday"].isin(valid_weeks)],
        labeled[labeled["monday"].isin(test_weeks)],
    )


RF_GRID = [(depth, leaf) for depth in (3, 4, 6, 8) for leaf in (5, 10, 20, 40)]
RF_REGULARIZED = "Random Forest"
RF_UNLIMITED = "Random Forest sin límite de profundidad"  # solo referencia: muestra qué es el sobreajuste
LOGISTIC = "Regresión logística"


LR_GRID = (0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0)


def build_models(seed: int, params: dict | None = None) -> dict[str, object]:
    params = params or {}
    depth, leaf = params.get("rf", (3, 5))
    return {
        LOGISTIC: make_pipeline(StandardScaler(), LogisticRegression(C=params.get("lr_c", 1.0), max_iter=1000, random_state=seed)),
        RF_REGULARIZED: RandomForestClassifier(
            n_estimators=300, max_depth=depth, min_samples_leaf=leaf, oob_score=True, random_state=seed, n_jobs=1
        ),
        RF_UNLIMITED: RandomForestClassifier(n_estimators=300, min_samples_leaf=5, oob_score=True, random_state=seed, n_jobs=1),
    }


def tune_random_forest(train: pd.DataFrame, valid: pd.DataFrame, seed: int) -> tuple[tuple[int, int], list[dict]]:
    """Elige profundidad y tamaño mínimo de hoja con la PR-AUC de VALIDACIÓN (nunca con la prueba)."""
    results = []
    for depth, leaf in RF_GRID:
        model = RandomForestClassifier(n_estimators=300, max_depth=depth, min_samples_leaf=leaf, random_state=seed, n_jobs=1)
        model.fit(train[FEATURES], train["y"])
        train_score = average_precision_score(train["y"], model.predict_proba(train[FEATURES])[:, 1])
        valid_score = average_precision_score(valid["y"], model.predict_proba(valid[FEATURES])[:, 1])
        results.append(
            {
                "profundidad": depth,
                "hoja_minima": leaf,
                "pr_auc_entrenamiento": round(float(train_score), 3),
                "pr_auc_validacion": round(float(valid_score), 3),
            }
        )
    best = max(results, key=lambda row: row["pr_auc_validacion"])
    return (best["profundidad"], best["hoja_minima"]), results


def best_threshold(y_true: np.ndarray, scores: np.ndarray) -> float:
    """Umbral que maximiza F1 en validación (no en prueba)."""
    best, best_f1 = 0.5, -1.0
    for threshold in np.unique(np.round(scores, 3)):
        f1 = f1_score(y_true, scores >= threshold, zero_division=0)
        if f1 > best_f1:
            best, best_f1 = float(threshold), f1
    return best


def evaluate(y_true: np.ndarray, scores: np.ndarray, threshold: float) -> dict:
    predicted = scores >= threshold
    tn, fp, fn, tp = confusion_matrix(y_true, predicted, labels=[0, 1]).ravel()
    return {
        "umbral": round(threshold, 3),
        "exactitud": round(float(accuracy_score(y_true, predicted)), 3),
        "exactitud_base": round(float(max(np.mean(y_true), 1 - np.mean(y_true))), 3),
        "exactitud_balanceada": round(float(balanced_accuracy_score(y_true, predicted)), 3),
        "brier": round(float(brier_score_loss(y_true, scores)), 3),
        "precision": round(float(precision_score(y_true, predicted, zero_division=0)), 3),
        "recall": round(float(recall_score(y_true, predicted, zero_division=0)), 3),
        "f1": round(float(f1_score(y_true, predicted, zero_division=0)), 3),
        "pr_auc": round(float(average_precision_score(y_true, scores)), 3),
        "roc_auc": round(float(roc_auc_score(y_true, scores)), 3) if len(set(y_true)) > 1 else None,
        "vp": int(tp),
        "fp": int(fp),
        "fn": int(fn),
        "vn": int(tn),
    }


def tune_logistic(train: pd.DataFrame, valid: pd.DataFrame, seed: int) -> tuple[float, list[dict]]:
    """Elige la fuerza de regularización (C menor = modelo más simple) con la PR-AUC de VALIDACIÓN."""
    results = []
    for c in LR_GRID:
        model = make_pipeline(StandardScaler(), LogisticRegression(C=c, max_iter=1000, random_state=seed))
        model.fit(train[FEATURES], train["y"])
        results.append(
            {
                "C": c,
                "pr_auc_entrenamiento": round(float(average_precision_score(train["y"], model.predict_proba(train[FEATURES])[:, 1])), 3),
                "pr_auc_validacion": round(float(average_precision_score(valid["y"], model.predict_proba(valid[FEATURES])[:, 1])), 3),
            }
        )
    # Ante empates se prefiere el modelo más simple (C menor): el que menos puede memorizar.
    best = max(results, key=lambda row: (row["pr_auc_validacion"], -row["C"]))
    return best["C"], results


def _fold_summary(scores: list[float]) -> dict:
    return {
        "media": round(float(np.mean(scores)), 3) if scores else None,
        "desviacion": round(float(np.std(scores)), 3) if scores else None,
        "pliegues": [round(score, 3) for score in scores],
    }


def cross_validation(name: str, seed: int, params: dict, labeled: pd.DataFrame) -> dict:
    """Dos comprobaciones de que el modelo generaliza en vez de memorizar.

    - temporal: entrena con el pasado y prueba con el tramo siguiente, cinco veces (ventana creciente).
    - sectores no vistos: entrena con unos sectores y prueba con sectores que nunca vio.
    """
    weeks = sorted(labeled["monday"].unique())[WARMUP_WEEKS:]
    chunks = np.array_split(np.array(weeks, dtype=object), 6)
    temporal: list[float] = []
    for fold in range(1, 6):
        past = set(np.concatenate(chunks[:fold]).tolist())
        future = set(chunks[fold].tolist())
        train, test = labeled[labeled["monday"].isin(past)], labeled[labeled["monday"].isin(future)]
        if train["y"].nunique() < 2 or test["y"].nunique() < 2:
            continue
        model = build_models(seed, params)[name]
        model.fit(train[FEATURES], train["y"])
        temporal.append(float(average_precision_score(test["y"], model.predict_proba(test[FEATURES])[:, 1])))

    by_sector: list[float] = []
    usable = labeled[labeled["monday"].isin(set(weeks))]
    sectors_available = usable["sector_id"].nunique()
    splits = GroupKFold(n_splits=min(5, sectors_available)).split(usable, groups=usable["sector_id"]) if sectors_available >= 2 else []
    for train_index, test_index in splits:
        train, test = usable.iloc[train_index], usable.iloc[test_index]
        if train["y"].nunique() < 2 or test["y"].nunique() < 2:
            continue
        model = build_models(seed, params)[name]
        model.fit(train[FEATURES], train["y"])
        by_sector.append(float(average_precision_score(test["y"], model.predict_proba(test[FEATURES])[:, 1])))
    return {"temporal": _fold_summary(temporal), "sectores_no_vistos": _fold_summary(by_sector)}


LEARNING_FRACTIONS = (0.15, 0.3, 0.45, 0.6, 0.8, 1.0)
CALIBRATION_EDGES = (0.0, 0.1, 0.2, 0.35, 0.5, 0.75, 1.0001)


def learning_curve(name: str, seed: int, params: dict, train: pd.DataFrame, valid: pd.DataFrame) -> list[dict]:
    """PR-AUC en entrenamiento y en validación al crecer el historial usado (semanas más antiguas primero).

    Si ambas curvas suben y se acercan, el modelo aprende; si la de entrenamiento queda muy por encima de la de
    validación hay sobreajuste; si ambas quedan bajas, subajuste.
    """
    weeks = sorted(train["monday"].unique())
    points = []
    for fraction in LEARNING_FRACTIONS:
        cutoff = weeks[max(int(len(weeks) * fraction), 2) - 1]
        subset = train[train["monday"] <= cutoff]
        if subset["y"].nunique() < 2:
            continue
        model = build_models(seed, params)[name]
        model.fit(subset[FEATURES], subset["y"])
        points.append(
            {
                "filas": len(subset),
                "entrenamiento": round(float(average_precision_score(subset["y"], model.predict_proba(subset[FEATURES])[:, 1])), 3),
                "validacion": round(float(average_precision_score(valid["y"], model.predict_proba(valid[FEATURES])[:, 1])), 3),
            }
        )
    return points


def diagnose_fit(train_pr_auc: float, valid_pr_auc: float, baseline: float) -> dict:
    """Diagnóstico simple y explicable a partir de la brecha entre entrenamiento y validación (PR-AUC)."""
    gap = round(train_pr_auc - valid_pr_auc, 3)
    if train_pr_auc < baseline + 0.15:
        state, message = "SUBAJUSTE", "El modelo rinde poco incluso con los datos con que se entrenó: es demasiado simple o faltan variables útiles."
    elif gap > 0.25:
        state, message = "SOBREAJUSTE_ALTO", "Rinde mucho mejor con lo que ya vio que con datos nuevos: memoriza el historial en lugar de generalizar."
    elif gap > 0.10:
        state, message = "SOBREAJUSTE_MODERADO", "Hay una brecha apreciable entre entrenamiento y validación: generaliza, pero con cierta memorización."
    else:
        state, message = "AJUSTE_ADECUADO", "El rendimiento en entrenamiento y en validación es parecido: el modelo generaliza a datos nuevos."
    return {"estado": state, "brecha_pr_auc": gap, "mensaje": message}


def calibration_table(y_true: np.ndarray, scores: np.ndarray) -> list[dict]:
    """Probabilidad estimada frente a frecuencia observada, por tramos."""
    rows = []
    for low, high in pairwise(CALIBRATION_EDGES):
        mask = (scores >= low) & (scores < high)
        if mask.sum() == 0:
            continue
        rows.append(
            {
                "desde": low,
                "hasta": min(high, 1.0),
                "filas": int(mask.sum()),
                "probabilidad_media": round(float(scores[mask].mean()), 3),
                "frecuencia_observada": round(float(y_true[mask].mean()), 3),
            }
        )
    return rows


def hyperparameters(model: object) -> dict:
    estimator = model[-1] if hasattr(model, "steps") else model
    keep = ("n_estimators", "max_depth", "min_samples_leaf", "max_features", "C", "penalty", "max_iter")
    return {key: value for key, value in estimator.get_params().items() if key in keep}


def raw_importances(model: object) -> np.ndarray:
    estimator = model[-1] if hasattr(model, "steps") else model
    values = np.abs(estimator.coef_[0]) if hasattr(estimator, "coef_") else estimator.feature_importances_
    total = float(values.sum())
    return values / total if total > 0 else values


def grouped_importance(importances: np.ndarray) -> list[dict]:
    totals: dict[str, float] = {}
    for name, value in zip(FEATURES, importances, strict=True):
        label = FEATURE_LABELS[name]
        totals[label] = totals.get(label, 0.0) + float(value)
    return [{"factor": label, "importancia": round(value, 4)} for label, value in sorted(totals.items(), key=lambda item: -item[1])]


def risk_level(probability: float, threshold: float) -> str:
    """ALTO: más probable que no (50 % o más). MEDIO: sobre el umbral de decisión del modelo. BAJO: por debajo."""
    if probability >= max(threshold, 0.5):
        return RISK_HIGH
    return RISK_MEDIUM if probability >= threshold else RISK_LOW


def top_factors(row: pd.Series, train: pd.DataFrame, importances: np.ndarray, limit: int = 3) -> list[dict]:
    """Factores que más empujan el riesgo de este sector (asociación, no causa)."""
    means, stds = train[FEATURES].mean(), train[FEATURES].std(ddof=0)
    scored = []
    for position, name in enumerate(FEATURES):
        std = float(stds[name])
        if std == 0:
            continue
        correlation = float(np.corrcoef(train[name], train["y"])[0, 1]) if train[name].nunique() > 1 else 0.0
        push = float(importances[position]) * ((float(row[name]) - float(means[name])) / std) * (1 if correlation >= 0 else -1)
        if push > 0:
            scored.append((push, name))
    scored.sort(reverse=True)
    merged: dict[str, float] = {}
    for push, name in scored:
        merged[FEATURE_LABELS[name]] = merged.get(FEATURE_LABELS[name], 0.0) + push
    return [{"factor": label, "peso": round(weight, 4)} for label, weight in sorted(merged.items(), key=lambda item: -item[1])[:limit]]


def train_and_predict(incidents: pd.DataFrame, sectors: pd.DataFrame, today: date, seed: int = 2026, synthetic: bool = True) -> TrainingResult:
    panel = weekly_panel(incidents, sectors, today)
    train, valid, test = chronological_split(panel)
    for name, part in (("entrenamiento", train), ("validación", valid), ("prueba", test)):
        if part["y"].nunique() < 2:
            raise ValueError(f"La partición de {name} no tiene positivos y negativos: faltan datos para evaluar.")

    rf_params, rf_search = tune_random_forest(train, valid, seed)
    lr_c, lr_search = tune_logistic(train, valid, seed)
    params = {"rf": rf_params, "lr_c": lr_c}
    candidates: dict[str, dict] = {}
    baseline = float(train["y"].mean())
    for name, model in build_models(seed, params).items():
        model.fit(train[FEATURES], train["y"])
        train_scores = model.predict_proba(train[FEATURES])[:, 1]
        valid_scores = model.predict_proba(valid[FEATURES])[:, 1]
        threshold = best_threshold(valid["y"].to_numpy(), valid_scores)
        test_scores = model.predict_proba(test[FEATURES])[:, 1]
        train_metrics = evaluate(train["y"].to_numpy(), train_scores, threshold)
        valid_metrics = evaluate(valid["y"].to_numpy(), valid_scores, threshold)
        entry = {
            "umbral": threshold,
            "pr_auc_validacion": round(float(average_precision_score(valid["y"], valid_scores)), 3),
            "entrenamiento": train_metrics,
            "validacion": valid_metrics,
            "prueba": evaluate(test["y"].to_numpy(), test_scores, threshold),
            "diagnostico": diagnose_fit(train_metrics["pr_auc"], valid_metrics["pr_auc"], baseline),
            "curva_aprendizaje": learning_curve(name, seed, params, train, valid),
            "calibracion_prueba": calibration_table(test["y"].to_numpy(), test_scores),
            "validacion_cruzada": cross_validation(name, seed, params, pd.concat([train, valid, test])),
            "hiperparametros": hyperparameters(model),
        }
        if name == RF_UNLIMITED:
            entry["referencia"] = True  # no participa en la elección del modelo
        if hasattr(model, "oob_score_"):
            entry["exactitud_oob"] = round(float(model.oob_score_), 3)
        candidates[name] = entry
    eligible = [key for key in candidates if not candidates[key].get("referencia")]
    selected = max(eligible, key=lambda key: candidates[key]["pr_auc_validacion"])
    threshold = candidates[selected]["umbral"]

    # El modelo elegido se vuelve a ajustar con todo el historial etiquetado antes de predecir la semana próxima.
    labeled = pd.concat([train, valid, test])
    final = build_models(seed, params)[selected]
    final.fit(labeled[FEATURES], labeled["y"])
    importances = raw_importances(final)

    last_complete = week_start(today) - timedelta(days=7)
    current = panel[panel["monday"] == last_complete]
    target_start = last_complete + timedelta(days=7)
    probabilities = final.predict_proba(current[FEATURES])[:, 1]
    predictions = []
    for (_, row), probability in zip(current.iterrows(), probabilities, strict=True):
        predictions.append(
            {
                "sector_id": row["sector_id"],
                "target_start": target_start,
                "target_end": target_start + timedelta(days=6),
                "probability": round(float(probability), 5),
                "risk_level": risk_level(float(probability), threshold),
                "factors": top_factors(row, labeled, importances),
                "data_quality": {
                    "semanas_historial": int(panel["monday"].nunique()),
                    "incidencias_ultimas_12_semanas": int(row["inc_12s"]),
                    "sintetico": synthetic,
                },
            }
        )

    positives = labeled["y"].mean()
    metrics = {
        "synthetic": synthetic,
        "semilla": seed,
        "objetivo": "Al menos una incidencia en el sector durante la semana siguiente",
        "modelo_elegido": selected,
        "criterio_de_eleccion": "Mayor PR-AUC en validación",
        "umbral": threshold,
        "linea_base_pr_auc": round(float(positives), 3),
        "particion": {
            "entrenamiento": {"filas": len(train), "semanas": int(train["monday"].nunique())},
            "validacion": {"filas": len(valid), "semanas": int(valid["monday"].nunique())},
            "prueba": {"filas": len(test), "semanas": int(test["monday"].nunique()), "positivos": int(test["y"].sum())},
        },
        "incidencias_usadas": len(incidents),
        "sectores": len(sectors),
        "modelos": candidates,
        "busqueda_random_forest": rf_search,
        "busqueda_logistica": lr_search,
        "regularizacion_logistica": {"C": lr_c},
        "random_forest_elegido": {"profundidad": rf_params[0], "hoja_minima": rf_params[1]},
        "importancia_factores": grouped_importance(importances),
        "advertencia": (
            "Entrenado con datos sintéticos: solo refleja las reglas del generador, no el comportamiento real de Bagua."
            if synthetic
            else "Entrenado con datos reales; requiere aprobación humana antes de usarse."
        ),
    }
    start = pd.Timestamp(panel["monday"].min()).to_pydatetime().replace(tzinfo=UTC)
    end = datetime.combine(last_complete + timedelta(days=6), datetime.min.time(), tzinfo=UTC)
    return TrainingResult(
        version_suffix="rl" if selected == LOGISTIC else "rf",
        algorithm=f"{selected} (scikit-learn)",
        metrics=metrics,
        predictions=predictions,
        trained_from=start,
        trained_to=end,
    )
