import { AdminIncidentManager } from "@/components/admin-incident-manager";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminIncidentsPage() {
  const worker = await requireWorker();

  return (
    <main className="admin-layout">
      <AdminNavigation active="incidents" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Bandeja municipal</p>
            <h1>Incidencias registradas</h1>
            <p className="admin-subtitle">Consulta reportes reales, aplica filtros y abre su seguimiento operativo.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Consulta protegida</span>
        </header>
        <AdminIncidentManager />
      </section>
    </main>
  );
}
