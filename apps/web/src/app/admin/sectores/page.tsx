import { AdminNavigation } from "@/components/admin-navigation";
import { AdminSectors } from "@/components/admin-sectors";
import { requireSupervisor } from "@/lib/server-auth";

export default async function AdminSectorsPage() {
  const worker = await requireSupervisor();

  return (
    <main className="admin-layout">
      <AdminNavigation active="sectors" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <h1>Zonas y cuadras</h1>
            <p className="admin-subtitle">En qué zonas y cuadras de Bagua hay incidencias, cuántas siguen sin resolver y qué puntos de interés (mercado, hospitales, colegios) hay cerca.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Supervisión y administración</span>
        </header>
        <AdminSectors />
      </section>
    </main>
  );
}
