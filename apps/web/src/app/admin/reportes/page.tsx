import { AdminNavigation } from "@/components/admin-navigation";
import { AdminReports } from "@/components/admin-reports";
import { requireSupervisor } from "@/lib/server-auth";

export default async function AdminReportsPage() {
  const worker = await requireSupervisor();

  return (
    <main className="admin-layout">
      <AdminNavigation active="reports" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Gestión municipal</p>
            <h1>Métricas y reportes</h1>
            <p className="admin-subtitle">Cuántas incidencias entran, cuánto tardan en atenderse y dónde se acumulan. Exporta los datos a Excel o guarda el reporte en PDF.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Supervisión y administración</span>
        </header>
        <AdminReports />
      </section>
    </main>
  );
}
