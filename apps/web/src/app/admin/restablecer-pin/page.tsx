import { AdminNavigation } from "@/components/admin-navigation";
import { AdminPinReset } from "@/components/admin-pin-reset";
import { requireSupervisor } from "@/lib/server-auth";

export default async function AdminPinResetPage() {
  const worker = await requireSupervisor();

  return (
    <main className="admin-layout">
      <AdminNavigation active="pin-reset" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Atención en ventanilla</p>
            <h1>Restablecer PIN ciudadano</h1>
            <p className="admin-subtitle">Cuando una persona olvida su PIN, genera un código de un solo uso para que elija uno nuevo desde el portal.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Supervisión y administración</span>
        </header>
        <AdminPinReset />
      </section>
    </main>
  );
}
