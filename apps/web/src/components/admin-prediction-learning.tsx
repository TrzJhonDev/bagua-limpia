"use client";

import { useMemo, useState } from "react";
import { ApexChart } from "./apex-chart";
import { calibrationOptions, describeLearningCurve, learningCurveOptions, type CalibrationBin, type LearningPoint } from "./admin-prediction-charts";
import { accuracyVerdict, fitLabels, formatMetric, formatPercentMetric, isFitState } from "./admin-prediction-state";

export type SplitMetric = {
  umbral: number;
  exactitud?: number;
  exactitud_base?: number;
  exactitud_balanceada?: number;
  brier?: number;
  precision: number;
  recall: number;
  f1: number;
  pr_auc: number;
  roc_auc: number | null;
  vp: number;
  fp: number;
  fn: number;
  vn: number;
};
export type ModelDetail = {
  umbral: number;
  pr_auc_validacion: number;
  entrenamiento?: SplitMetric;
  validacion?: SplitMetric;
  prueba: SplitMetric;
  diagnostico?: { estado: string; brecha_pr_auc: number; mensaje: string };
  curva_aprendizaje?: LearningPoint[];
  calibracion_prueba?: CalibrationBin[];
  hiperparametros?: Record<string, unknown>;
  validacion_cruzada?: { temporal?: { media: number | null; desviacion: number | null }; sectores_no_vistos?: { media: number | null; desviacion: number | null } };
  exactitud_oob?: number;
  referencia?: boolean;
};
export type LearningMetrics = {
  models: Record<string, ModelDetail> | null;
  randomForestSearch: { profundidad: number; hoja_minima: number; pr_auc_entrenamiento: number; pr_auc_validacion: number }[];
  chosenName: string | null;
  partition: { entrenamiento: { filas: number; semanas: number }; validacion: { filas: number; semanas: number }; prueba: { filas: number; semanas: number; positivos: number } } | null;
};

const splitRows: { key: "entrenamiento" | "validacion" | "prueba"; label: string }[] = [
  { key: "entrenamiento", label: "Entrenamiento" },
  { key: "validacion", label: "Validación" },
  { key: "prueba", label: "Prueba (nunca vista)" },
];

export function AdminPredictionLearning({ metrics, baselinePrAuc }: { metrics: LearningMetrics; baselinePrAuc: number | null }) {
  const names = useMemo(() => Object.keys(metrics.models ?? {}), [metrics.models]);
  const [selected, setSelected] = useState(() => names.find((name) => name === "Random Forest") ?? names[0] ?? "");
  const detail = metrics.models?.[selected];
  const curve = detail?.curva_aprendizaje ?? [];
  const calibration = detail?.calibracion_prueba ?? [];
  const curveOptions = useMemo(() => learningCurveOptions(curve, baselinePrAuc), [curve, baselinePrAuc]);
  const calibrationChart = useMemo(() => calibrationOptions(calibration), [calibration]);

  if (!metrics.models || names.length === 0 || !detail) return null;
  const hasExtended = Boolean(detail.entrenamiento && detail.validacion && detail.diagnostico);
  const fit = detail.diagnostico && isFitState(detail.diagnostico.estado) ? fitLabels[detail.diagnostico.estado] : null;
  const test = detail.prueba;

  return (
    <section className="report-card" aria-labelledby="pred-learning-title">
      <h2 id="pred-learning-title">¿Aprende el modelo? Exactitud, sobreajuste y subajuste</h2>
      <p className="report-note">Un modelo «aprende» si rinde bien con datos que nunca vio. Aquí se mide con tres tramos en orden cronológico: entrenamiento (con lo que aprende), validación (para elegir y ajustar) y prueba (solo para informar).</p>

      <div className="pred-model-tabs" role="tablist" aria-label="Modelo a revisar">
        {names.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={name === selected} className={`admin-map-chip${name === selected ? " is-active" : ""}`} onClick={() => setSelected(name)}>
            {name}{name === metrics.chosenName ? " ✓ elegido" : metrics.models?.[name]?.referencia ? " (referencia)" : ""}
          </button>
        ))}
      </div>

      {detail.referencia ? <p className="pred-synthetic">Este Random Forest sin límite de profundidad no se usa: se entrena solo para mostrar cómo luce el sobreajuste cuando el modelo puede memorizar.</p> : null}

      {!hasExtended ? (
        <p className="report-note">Esta versión se entrenó antes de incluir estas métricas. Vuelve a entrenar para ver el diagnóstico, la curva de aprendizaje y la calibración.</p>
      ) : (
        <>
          {fit ? (
            <div className={`pred-fit pred-fit-${fit.tone}`} role="status">
              <strong>{fit.label}</strong>
              <span>{detail.diagnostico?.mensaje} Brecha entre entrenamiento y validación (PR-AUC): {formatMetric(detail.diagnostico?.brecha_pr_auc)}.</span>
            </div>
          ) : null}

          <div className="report-table-wrap">
            <table className="report-table">
              <caption className="sr-only">Métricas de {selected} por tramo de datos</caption>
              <thead>
                <tr><th scope="col">Tramo</th><th scope="col">Exactitud</th><th scope="col">Exactitud base</th><th scope="col">Exactitud balanceada</th><th scope="col">Precisión</th><th scope="col">Recall</th><th scope="col">F1</th><th scope="col">PR-AUC</th><th scope="col">ROC-AUC</th><th scope="col">Brier</th></tr>
              </thead>
              <tbody>
                {splitRows.map(({ key, label }) => {
                  const row = detail[key];
                  if (!row) return null;
                  return (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>{formatPercentMetric(row.exactitud)}</td><td>{formatPercentMetric(row.exactitud_base)}</td><td>{formatPercentMetric(row.exactitud_balanceada)}</td>
                      <td>{formatMetric(row.precision)}</td><td>{formatMetric(row.recall)}</td><td>{formatMetric(row.f1)}</td><td>{formatMetric(row.pr_auc)}</td><td>{formatMetric(row.roc_auc)}</td><td>{formatMetric(row.brier)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="pred-reading">
            {typeof test.exactitud === "number" && typeof test.exactitud_base === "number" ? (
              <li><strong>Exactitud:</strong> en la prueba acierta {formatPercentMetric(test.exactitud)} de las semanas-sector y {accuracyVerdict(test.exactitud, test.exactitud_base)} la exactitud base ({formatPercentMetric(test.exactitud_base)}, la de responder siempre «no habrá incidencia»). Con clases desbalanceadas la exactitud sola engaña: por eso se mira también precisión, recall y PR-AUC.</li>
            ) : null}
            <li><strong>PR-AUC:</strong> {formatMetric(test.pr_auc)} frente a {formatMetric(baselinePrAuc)} del azar informado. Cuanto más arriba de la línea base, más aporta el modelo.</li>
            <li><strong>Brier:</strong> error cuadrático de las probabilidades (0 es perfecto; menor es mejor).</li>
            {typeof detail.exactitud_oob === "number" ? <li><strong>Exactitud OOB:</strong> {formatPercentMetric(detail.exactitud_oob)} (estimación interna del bosque con las filas que cada árbol no vio). Suele ser optimista porque las filas de una misma semana o sector se parecen; la medida confiable es la de prueba.</li> : null}
            <li><strong>Matriz en prueba:</strong> {test.vp} aciertos de acumulación, {test.fp} falsas alarmas, {test.fn} acumulaciones no avisadas y {test.vn} aciertos de «sin incidencia».</li>
          </ul>

          <div className="report-grid">
            <div>
              <h3 className="pred-subtitle">Curva de aprendizaje</h3>
              {curve.length > 0 ? <ApexChart options={curveOptions} height={280} label={`Curva de aprendizaje de ${selected}: PR-AUC de entrenamiento y validación según la cantidad de datos`} /> : <p className="report-empty">Sin datos suficientes para la curva.</p>}
              <p className="report-note">{describeLearningCurve(curve)} Si ambas curvas suben y se juntan, el modelo aprende; si la de entrenamiento queda muy arriba, memoriza (sobreajuste); si ambas quedan bajas, es demasiado simple (subajuste).</p>
            </div>
            <div>
              <h3 className="pred-subtitle">Calibración en la prueba</h3>
              {calibration.length > 0 ? <ApexChart options={calibrationChart} height={280} label={`Calibración de ${selected}: probabilidad estimada frente a frecuencia observada`} /> : <p className="report-empty">Sin datos suficientes para la calibración.</p>}
              <p className="report-note">Si el modelo dice «30 %», ¿ocurrió cerca del 30 % de las veces? Barras parecidas indican probabilidades confiables. Los tramos con pocos casos (entre paréntesis) son poco fiables.</p>
            </div>
          </div>
        </>
      )}

      {detail.hiperparametros ? (
        <p className="report-note"><strong>Configuración:</strong> {Object.entries(detail.hiperparametros).map(([key, value]) => `${key} = ${String(value)}`).join(" · ")}</p>
      ) : null}

      {selected.startsWith("Random Forest") && metrics.randomForestSearch.length > 0 ? (
        <details className="pred-details">
          <summary>Cómo se eligió la profundidad del Random Forest ({metrics.randomForestSearch.length} combinaciones probadas)</summary>
          <p className="report-note">Se prueban varias combinaciones y se elige la de mayor PR-AUC en <em>validación</em> (nunca en prueba). Un bosque sin límite de profundidad memoriza el historial; limitar la profundidad lo obliga a generalizar.</p>
          <div className="report-table-wrap">
            <table className="report-table">
              <thead><tr><th scope="col">Profundidad</th><th scope="col">Hoja mínima</th><th scope="col">PR-AUC entrenamiento</th><th scope="col">PR-AUC validación</th><th scope="col">Brecha</th></tr></thead>
              <tbody>
                {[...metrics.randomForestSearch].sort((a, b) => b.pr_auc_validacion - a.pr_auc_validacion).map((row) => (
                  <tr key={`${row.profundidad}-${row.hoja_minima}`}>
                    <td>{row.profundidad}</td><td>{row.hoja_minima}</td><td>{formatMetric(row.pr_auc_entrenamiento)}</td><td>{formatMetric(row.pr_auc_validacion)}</td><td>{formatMetric(row.pr_auc_entrenamiento - row.pr_auc_validacion)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}

// Explica con palabras cómo se entrena y se vuelve a entrenar; es la respuesta a «¿cómo sé que predice?».
export function PredictionHowItWorks() {
  return (
    <section className="report-card" aria-labelledby="pred-how-title">
      <h2 id="pred-how-title">Cómo se entrena, se reentrena y se comprueba</h2>
      <ol className="pred-steps">
        <li><strong>Datos:</strong> cada incidencia tiene sector y fecha. Se agrupan por sector y semana (lunes a domingo, hora de Lima) y se cuenta cuántas hubo.</li>
        <li><strong>Pregunta:</strong> con lo ocurrido hasta una semana, ¿habrá al menos una incidencia en ese sector la semana siguiente? Las variables son el historial reciente (1, 4 y 12 semanas), la época del año, los feriados y los puntos de interés del sector.</li>
        <li><strong>Entrenamiento:</strong> las semanas se dividen en orden cronológico: 70 % para aprender, 15 % para validar y ajustar, 15 % para la prueba final. Nunca se mezcla el futuro con el pasado.</li>
        <li><strong>Comparación:</strong> se entrenan regresión logística y Random Forest; gana el de mayor PR-AUC en validación. El resultado se mide en la prueba, que el modelo nunca vio.</li>
        <li><strong>Reentrenamiento:</strong> «aprender con el tiempo» aquí significa volver a entrenar con todo el historial acumulado, no aprender en línea. Cada reentrenamiento crea una <em>versión nueva pendiente</em>; un administrador la revisa y la aprueba. Nada se activa solo.</li>
        <li><strong>Comprobación real:</strong> cuando termina la semana predicha, se contrasta lo previsto con lo que ocurrió (columna «Ocurrió» del ranking). Si con el tiempo los sectores de riesgo alto acumulan más que los de riesgo bajo, el modelo está sirviendo.</li>
      </ol>
      <p className="report-note">El entrenamiento se ejecuta en un equipo (no en Vercel): <code>services/prediction/.venv/Scripts/python services/prediction/src/train.py</code>. Con datos sintéticos el modelo solo aprende las reglas del generador; con incidencias reales se reentrena igual.</p>
    </section>
  );
}
