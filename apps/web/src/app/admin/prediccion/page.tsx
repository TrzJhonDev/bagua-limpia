import { AdminNavigation } from "@/components/admin-navigation";
import { AdminPrediction } from "@/components/admin-prediction";
import { requireSupervisor } from "@/lib/server-auth";

export default async function AdminPredictionPage() {
  const worker = await requireSupervisor();

  return (
    <main className="admin-layout">
      <AdminNavigation active="prediction" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <h1>Predicción de acumulación</h1>
            <p className="admin-subtitle">Qué sectores tienen más probabilidad de acumular residuos la próxima semana, para planificar rutas y recursos. Apoya la decisión de supervisión.</p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Supervisión y administración</span>
        </header>
        <AdminPrediction canApprove={worker.role === "ADMIN"} />
      </section>
    </main>
  );
}
