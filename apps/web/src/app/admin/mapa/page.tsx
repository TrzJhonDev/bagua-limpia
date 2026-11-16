import { AdminIncidentMap } from "@/components/admin-incident-map";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminMapPage() {
  const worker = await requireWorker();

  return (
    <main className="admin-layout">
      <AdminNavigation active="map" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Vista territorial</p>
            <h1>Mapa general de incidencias</h1>
            <p className="admin-subtitle">Ubica los reportes en Bagua según su estado y categoría, y abre su seguimiento.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Consulta protegida</span>
        </header>
        <AdminIncidentMap />
      </section>
    </main>
  );
}
