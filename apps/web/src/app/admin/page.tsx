import { BrainCircuit } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  AdminIncidentsDashboard,
  type AdminDashboardSummary
} from "@/components/admin-incidents-dashboard";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireWorker } from "@/lib/server-auth";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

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
    return { summary: null, error: "No fue posible conectar con la API y MySQL." };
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
            <p className="kicker">Operación municipal</p>
            <h1>Gestión de incidencias</h1>
            <p className="admin-subtitle">Consulta el estado general y organiza la atención de reportes.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Sesión protegida</span>
        </header>

        <AdminIncidentsDashboard summary={dashboard.summary} error={dashboard.error} showPendingConfirmation={worker.role !== "OPERATOR"} />

        <aside className="module-notice" aria-labelledby="prediction-module-heading">
          <div className="module-notice-icon" aria-hidden="true"><BrainCircuit size={22} /></div>
          <div>
            <p className="kicker">Módulo opcional</p>
            <h2 id="prediction-module-heading">Predicción de incidencias</h2>
            <p>No disponible todavía. La configuración permanece informativa y no muestra predicciones.</p>
          </div>
          <Link className="text-link" href="/admin/configuracion">Revisar configuración</Link>
        </aside>
      </section>
    </main>
  );
}
