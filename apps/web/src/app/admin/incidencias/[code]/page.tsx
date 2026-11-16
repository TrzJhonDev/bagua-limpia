import { AdminIncidentDetail } from "@/components/admin-incident-detail";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminIncidentDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const worker = await requireWorker();
  const { code } = await params;

  return (
    <main className="admin-layout">
      <AdminNavigation active="incidents" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Seguimiento operativo</p>
            <h1>Detalle de incidencia</h1>
            <p className="admin-subtitle">Revisa la información disponible y el historial municipal.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Sesión protegida</span>
        </header>
        <AdminIncidentDetail code={code} canChangeStatus={worker.role !== "OPERATOR"} currentWorkerId={worker.id} />
      </section>
    </main>
  );
}
