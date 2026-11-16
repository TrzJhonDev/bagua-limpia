import Link from "next/link";
import { ClipboardPlus } from "lucide-react";
import { AdminMyIncidents } from "@/components/admin-my-incidents";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

export default async function AdminMyIncidentsPage() {
  const worker = await requireWorker();

  return (
    <main className="admin-layout">
      <AdminNavigation active="mine" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Mi trabajo</p>
            <h1>Mis incidencias</h1>
            <p className="admin-subtitle">Lo que tienes asignado, ordenado por lo que conviene atender primero.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <Link className="button primary compact-button" href="/admin/incidencias/nueva"><ClipboardPlus size={17} aria-hidden="true" /> Registrar incidencia</Link>
        </header>
        <AdminMyIncidents />
      </section>
    </main>
  );
}
