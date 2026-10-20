import { BrainCircuit } from "lucide-react";
import Link from "next/link";
import { AdminIncidentsDashboard } from "@/components/admin-incidents-dashboard";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminDashboardPage() {
  const worker = await requireWorker();

  return (
    <main className="admin-layout">
      <AdminNavigation active="dashboard" />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Operación municipal</p>
            <h1>Gestión de incidencias</h1>
            <p className="admin-subtitle">Consulta el estado general y organiza la atención de reportes.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Sesión protegida</span>
        </header>

        <AdminIncidentsDashboard />

        <aside className="module-notice" aria-labelledby="prediction-module-heading">
          <div className="module-notice-icon" aria-hidden="true"><BrainCircuit size={22} /></div>
          <div>
            <p className="kicker">Módulo opcional</p>
            <h2 id="prediction-module-heading">Predicción de incidencias</h2>
            <p>La configuración permanece informativa y no interviene en esta vista operativa.</p>
          </div>
          <Link className="text-link" href="/admin/configuracion">Revisar configuración</Link>
        </aside>
      </section>
    </main>
  );
}
