import Link from "next/link";
import { cookies } from "next/headers";
import {
  AdminIncidentsDashboard,
  type AdminDashboardSummary
} from "@/components/admin-incidents-dashboard";
import { AdminNavigation } from "@/components/admin-navigation";
import { formatToday } from "@/components/admin-dashboard-state";
import { serverApiUrl } from "@/lib/api-url";
import { requireWorker } from "@/lib/server-auth";

const apiUrl = serverApiUrl;
const roleLabels = { OPERATOR: "Operario", SUPERVISOR: "Supervisor", ADMIN: "Administrador" } as const;

async function loadDashboardSummary(): Promise<{
  summary: AdminDashboardSummary | null;
  error?: string;
}> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.getAll().map(({ name, value }) => `${name}=${value}`).join("; ");

  try {
    const response = await fetch(`${apiUrl}/admin/incidents/summary`, {
      headers: { cookie: cookieHeader },
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({})) as AdminDashboardSummary & { message?: string };
    if (!response.ok) {
      return { summary: null, error: body.message ?? "No fue posible consultar el resumen municipal." };
    }
    return { summary: body };
  } catch {
    return { summary: null, error: "No fue posible conectar con el servicio." };
  }
}

export default async function AdminDashboardPage() {
  const worker = await requireWorker();
  const dashboard = await loadDashboardSummary();

  return (
    <main className="admin-layout">
      <AdminNavigation active="dashboard" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <h1>Gestión de incidencias</h1>
            <p className="admin-subtitle">{formatToday()}. Estas son las incidencias del servicio y lo que espera tu atención.</p>
            <small>{worker.fullName} · {roleLabels[worker.role]}</small>
          </div>
        </header>

        <AdminIncidentsDashboard summary={dashboard.summary} error={dashboard.error} showPendingConfirmation={worker.role !== "OPERATOR"} />

        <p className="module-note">La predicción de incidencias todavía no está disponible. <Link className="text-link" href="/admin/configuracion">Ver configuración</Link></p>
      </section>
    </main>
  );
}
