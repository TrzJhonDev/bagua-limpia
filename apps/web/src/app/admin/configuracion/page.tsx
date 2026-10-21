import { BrainCircuit, CircleOff, Clock3, Database, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireAdministrator } from "@/lib/server-auth";

const predictionLabels = {
  disabled: "Desactivado",
  descriptive: "Descriptivo",
  predictive: "Predictivo"
} as const;

type PredictionMode = keyof typeof predictionLabels;

export default async function SettingsPage() {
  const worker = await requireAdministrator();
  const configuredMode = process.env.PREDICTION_MODE ?? "disabled";
  const predictionMode: PredictionMode = configuredMode in predictionLabels
    ? configuredMode as PredictionMode
    : "disabled";
  const systemEnabled = process.env.PREDICTION_SYSTEM_ENABLED === "true";

  return (
    <main className="admin-layout">
      <AdminNavigation active="settings" role={worker.role} />
      <section className="admin-main">
        <div className="settings-shell">
          <Link className="back-link" href="/admin">← Volver al panel</Link>
          <header className="page-title">
            <p className="kicker">Administración</p>
            <h1>Configuración de módulos</h1>
            <p>Consulta el estado técnico de funciones opcionales del sistema.</p>
          </header>
          <section className="settings-card" aria-labelledby="prediction-settings-heading">
          <div className="settings-icon" aria-hidden="true"><BrainCircuit /></div>
          <div className="settings-content">
            <div className="settings-title">
              <div><h2 id="prediction-settings-heading">Predicción de incidencias</h2><p>Estimación opcional de riesgo por sector y semana.</p></div>
              <span className={`mode-badge mode-${predictionMode}`}>{predictionLabels[predictionMode]}</span>
            </div>
            <dl className="settings-meta-grid">
              <div><dt>Disponibilidad técnica</dt><dd>{systemEnabled ? "Disponible" : "No disponible"}</dd></div>
              <div><dt>Modo configurado</dt><dd>{predictionLabels[predictionMode]}</dd></div>
            </dl>
            <div className="pending-notice" role="note">
              <Clock3 size={20} aria-hidden="true" />
              <div><strong>Edición pendiente</strong><p>Esta pantalla es informativa. El control desde la interfaz se incorporará en una fase posterior.</p></div>
            </div>
            <div className="requirements-list">
              <div><ShieldCheck aria-hidden="true" /><span><strong>Autorización institucional</strong><small>Debe registrarse antes de habilitar el modo predictivo.</small></span></div>
              <div><Database aria-hidden="true" /><span><strong>Datos y modelo aprobados</strong><small>La calidad y evaluación deben superar la referencia acordada.</small></span></div>
              <div><CircleOff aria-hidden="true" /><span><strong>Independencia del sistema</strong><small>Al desactivarlo, reportes, mapas e indicadores continúan operativos.</small></span></div>
            </div>
          </div>
        </section>
        </div>
      </section>
    </main>
  );
}
