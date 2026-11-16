import { redirect } from "next/navigation";
import { AdminNavigation } from "@/components/admin-navigation";
import { AdminPendingConfirmation } from "@/components/admin-pending-confirmation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminPendingConfirmationPage() {
  const worker = await requireWorker();
  if (worker.role === "OPERATOR") redirect("/admin/mis-incidencias");

  return (
    <main className="admin-layout">
      <AdminNavigation active="pending" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Supervisión</p>
            <h1>Por confirmar</h1>
            <p className="admin-subtitle">Trabajos que el responsable reportó como terminados. Revisa cada uno y ciérralo o devuélvelo.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Control de calidad</span>
        </header>
        <AdminPendingConfirmation />
      </section>
    </main>
  );
}
