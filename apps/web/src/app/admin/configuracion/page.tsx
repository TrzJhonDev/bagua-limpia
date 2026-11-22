import { BrainCircuit, CircleOff, Database, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AdminNavigation } from "@/components/admin-navigation";
import { AdminPredictionSettings } from "@/components/admin-prediction-settings";
import { requireAdministrator } from "@/lib/server-auth";

export default async function SettingsPage() {
  const worker = await requireAdministrator();

  return (
    <main className="admin-layout">
      <AdminNavigation active="settings" role={worker.role} />
      <section className="admin-main">
        <div className="settings-shell">
          <Link className="back-link" href="/admin">← Volver al panel</Link>
          <header className="page-title">
            <p className="kicker">Administración</p>
            <h1>Configuración de módulos</h1>
            <p>Activa o desactiva funciones opcionales del sistema. Cada cambio queda registrado.</p>
          </header>
          <section className="settings-card" aria-labelledby="prediction-settings-heading">
          <div className="settings-icon" aria-hidden="true"><BrainCircuit /></div>
          <div className="settings-content">
            <div className="settings-title">
              <div><h2 id="prediction-settings-heading">Predicción de incidencias</h2><p>Estimación opcional de riesgo por sector y semana.</p></div>
            </div>
            <AdminPredictionSettings />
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
