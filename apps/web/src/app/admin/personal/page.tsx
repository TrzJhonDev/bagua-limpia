import { AdminNavigation } from "@/components/admin-navigation";
import { AdminStaffManager } from "@/components/admin-staff-manager";
import { requireAdministrator } from "@/lib/server-auth";

export default async function AdminStaffPage() {
  const worker = await requireAdministrator();

  return (
    <main className="admin-layout">
      <AdminNavigation active="staff" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Administración</p>
            <h1>Personal municipal</h1>
            <p className="admin-subtitle">Invita a operarios y supervisores con un código de activación de un solo uso, cambia su rol o desactiva sus cuentas cuando dejen el servicio.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Solo administradores</span>
        </header>
        <AdminStaffManager currentWorkerId={worker.id} />
      </section>
    </main>
  );
}
