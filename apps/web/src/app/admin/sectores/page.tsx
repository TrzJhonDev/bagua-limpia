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
            <h1>Sectores</h1>
            <p className="admin-subtitle">Cómo se reparten las incidencias por zona de Bagua, cuántas siguen abiertas y qué puntos de interés (mercado, hospitales, colegios) hay en cada una.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Supervisión y administración</span>
        </header>
        <AdminSectors />
      </section>
    </main>
  );
}
