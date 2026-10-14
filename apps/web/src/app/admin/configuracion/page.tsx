import { BrainCircuit, CircleOff, Database, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { requireAdministrator } from "@/lib/server-auth";

export default async function SettingsPage() {
  await requireAdministrator();
  const predictionMode = process.env.PREDICTION_MODE ?? "disabled";
  const systemEnabled = process.env.PREDICTION_SYSTEM_ENABLED === "true";

  return (
    <main className="page-bg">
      <div className="settings-shell">
        <Link className="back-link" href="/admin">← Volver al panel</Link>
        <div className="page-title"><p className="kicker">Administración</p><h1>Configuración de módulos</h1><p>Esta sección está restringida al rol administrador.</p></div>
        <section className="settings-card">
          <div className="settings-icon"><BrainCircuit /></div>
          <div className="settings-content">
            <div className="settings-title"><div><h2>Predicción de incidencias</h2><p>Estimación opcional de riesgo por sector y semana.</p></div><span className={`mode-badge mode-${predictionMode}`}>{predictionMode}</span></div>
            <div className="requirements-list">
              <div><ShieldCheck /><span><strong>Autorización institucional</strong><small>Debe registrarse antes de habilitar el modo predictivo.</small></span></div>
              <div><Database /><span><strong>Datos y modelo aprobados</strong><small>La calidad y evaluación deben superar la referencia acordada.</small></span></div>
              <div><CircleOff /><span><strong>Independencia del sistema</strong><small>Al desactivarlo, reportes, mapas e indicadores continúan operativos.</small></span></div>
            </div>
            <p className="technical-state">Interruptor técnico: <strong>{systemEnabled ? "habilitado" : "desactivado"}</strong></p>
          </div>
        </section>
      </div>
    </main>
  );
}
