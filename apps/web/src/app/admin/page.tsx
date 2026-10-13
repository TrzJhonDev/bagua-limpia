import { AlertTriangle, BarChart3, CheckCircle2, Clock3, Map, Settings2 } from "lucide-react";
import Link from "next/link";

const stats = [
  { label: "Total", value: "—", icon: BarChart3, tone: "blue" },
  { label: "Pendientes", value: "—", icon: Clock3, tone: "amber" },
  { label: "En proceso", value: "—", icon: AlertTriangle, tone: "violet" },
  { label: "Resueltos", value: "—", icon: CheckCircle2, tone: "green" },
];

export default function AdminDashboardPage() {
  const predictionMode = process.env.PREDICTION_MODE ?? "disabled";

  return (
    <main className="admin-layout">
      <aside className="sidebar">
        <Link className="brand" href="/"><span className="brand-mark">BL</span><span>BAGUA LIMPIA</span></Link>
        <nav aria-label="Panel municipal">
          <Link className="side-link active" href="/admin"><BarChart3 /> Dashboard</Link>
          <span className="side-link disabled"><Map /> Mapa</span>
          <Link className="side-link" href="/admin/configuracion"><Settings2 /> Configuración</Link>
        </nav>
      </aside>
      <section className="admin-main">
        <header className="admin-header"><div><p className="kicker">Panel municipal</p><h1>Resumen de incidencias</h1></div><span className="status-pill">Entorno inicial</span></header>
        <div className="stats-grid">
          {stats.map(({ label, value, icon: Icon, tone }) => (
            <article className="stat-card" key={label}><span className={`stat-icon ${tone}`}><Icon /></span><div><span>{label}</span><strong>{value}</strong></div></article>
          ))}
        </div>
        <div className="admin-grid">
          <section className="panel"><div className="panel-heading"><div><p className="kicker">Operación</p><h2>Reportes recientes</h2></div></div><div className="empty-state"><Clock3 /><h3>Aún no hay datos conectados</h3><p>Los reportes aparecerán aquí después de activar la persistencia.</p></div></section>
          <aside className="panel feature-panel"><p className="kicker">Módulos</p><h2>Predicción</h2><span className={`mode-badge mode-${predictionMode}`}>{predictionMode}</span><p>El módulo inicia desactivado y no condiciona el funcionamiento del sistema.</p><Link className="text-link" href="/admin/configuracion">Ver configuración</Link></aside>
        </div>
      </section>
    </main>
  );
}
