import { AdminNavigation } from "@/components/admin-navigation";
import { AdminStaffIncidentForm } from "@/components/admin-staff-incident-form";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminNewIncidentPage() {
  const worker = await requireWorker();

  return (
    <main className="admin-layout">
      <AdminNavigation active="new-incident" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Registro municipal</p>
            <h1>Registrar incidencia</h1>
            <p className="admin-subtitle">Para reportes que llegan por teléfono o ventanilla, o que el personal detecta en campo.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Queda a tu nombre</span>
        </header>
        <AdminStaffIncidentForm />
      </section>
    </main>
  );
}
