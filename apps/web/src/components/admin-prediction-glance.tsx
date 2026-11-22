"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatProbability, headlineSentence, isRiskLevel, rankSectors, riskColors, riskLabels, targetLabel, type RiskLevel } from "./admin-prediction-state";

type GlanceSector = { id: string; name: string; probability: number | null; riskLevel: RiskLevel | null; history: number[] };
type Glance = { available: boolean; mode: string; target: { start: string; end: string } | null; sectors: GlanceSector[]; hasModel: boolean };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

// Resumen en el dashboard: qué sectores tienen más probabilidad de acumular residuos esta semana, en lenguaje sencillo.
export function AdminPredictionGlance() {
  const [glance, setGlance] = useState<Glance | null | "error">(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/admin/predictions/overview`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("no disponible"))))
      .then((body: { feature: { available: boolean; effectiveMode: string }; target: Glance["target"]; model: unknown; sectors: GlanceSector[] }) => {
        setGlance({
          available: body.feature.available,
          mode: body.feature.effectiveMode,
          target: body.target,
          hasModel: body.model !== null,
          sectors: body.sectors.map((sector) => ({ ...sector, riskLevel: isRiskLevel(sector.riskLevel) ? sector.riskLevel : null })),
        });
      })
      .catch(() => { if (!controller.signal.aborted) setGlance("error"); });
    return () => controller.abort();
  }, []);

  if (glance === null) return null;
  if (glance === "error" || !glance.available || glance.mode !== "predictive" || !glance.hasModel) {
    return <p className="module-note">El análisis de probabilidad por sector no está activo. <Link className="text-link" href="/admin/configuracion">Ver configuración</Link></p>;
  }

  const ranked = rankSectors(glance.sectors).filter((sector) => sector.probability !== null).slice(0, 3);
  const targetText = targetLabel(glance.target);

  return (
    <section className="ops-panel pred-glance" aria-labelledby="pred-glance-title">
      <div className="ops-panel-head">
        <h2 id="pred-glance-title"><Sparkles aria-hidden="true" size={18} /> Sectores más probables esta semana</h2>
        <Link className="text-link" href="/admin/prediccion">Ver predicción completa</Link>
      </div>
      <p className="pred-glance-lead">{headlineSentence(ranked, targetText)}</p>
      <ul className="pred-glance-list">
        {ranked.map((sector) => (
          <li key={sector.id}>
            <span className="pred-glance-dot" style={{ background: sector.riskLevel ? riskColors[sector.riskLevel] : "#8a9a90" }} aria-hidden="true" />
            <strong>{sector.name}</strong>
            <span>{sector.riskLevel ? riskLabels[sector.riskLevel] : "Sin predicción"} · {formatProbability(sector.probability)}</span>
          </li>
        ))}
      </ul>
      <small className="report-note">Datos de demostración mientras no haya incidencias reales acumuladas. Es una guía para planificar, no una orden.</small>
    </section>
  );
}
