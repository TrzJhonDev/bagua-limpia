import { AlertTriangle, BarChart3, CheckCircle2, Clock3, Map, Settings2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { requireWorker } from "@/lib/server-auth";

const stats = [
  { label: "Total", value: "—", icon: BarChart3, tone: "blue" },
  { label: "Pendientes", value: "—", icon: Clock3, tone: "amber" },
  { label: "En proceso", value: "—", icon: AlertTriangle, tone: "violet" },
  { label: "Resueltos", value: "—", icon: CheckCircle2, tone: "green" },
];

export default async function AdminDashboardPage() {
  const worker = await requireWorker();
  const predictionMode = process.env.PREDICTION_MODE ?? "disabled";
  return (
    <main className="admin-layout"><aside className="sidebar">
      <Link className="admin-brand" href="/"><Image src="/images/emblema-ggars.png" alt="Emblema de gestión ambiental" width={1330} height={1182} /><span><strong>Bagua Limpia</strong><small>Panel municipal</small></span></Link>
      <nav aria-label="Panel municipal"><Link className="side-link active" href="/admin"><BarChart3 /> Dashboard</Link><span className="side-link disabled"><Map /> Mapa</span><Link className="side-link" href="/admin/configuracion"><Settings2 /> Configuración</Link></nav>
      <LogoutButton destination="/admin/login" />
    </aside><section className="admin-main">
      <header className="admin-header"><div><p className="kicker">Panel municipal</p><h1>Resumen de incidencias</h1><small>{worker.fullName} · {worker.role}</small></div><span className="status-pill">Sesión protegida</span></header>
      <div className="stats-grid">{stats.map(({ label, value, icon: Icon, tone }) => <article className="stat-card" key={label}><span className={`stat-icon ${tone}`}><Icon /></span><div><span>{label}</span><strong>{value}</strong></div></article>)}</div>
      <div className="admin-grid"><section className="panel"><div className="panel-heading"><div><p className="kicker">Operación</p><h2>Reportes recientes</h2></div></div><div className="empty-state admin-empty"><Image src="/images/mascota-operario.png" alt="Mascota ambiental del personal de limpieza" width={1166} height={1349} /><div><h3>Aún no hay datos conectados</h3><p>Los reportes aparecerán aquí después de activar la persistencia.</p></div></div></section>
      <aside className="panel feature-panel"><p className="kicker">Módulos</p><h2>Predicción</h2><span className={`mode-badge mode-${predictionMode}`}>{predictionMode}</span><p>El módulo inicia desactivado y no condiciona el funcionamiento del sistema.</p><Link className="text-link" href="/admin/configuracion">Ver configuración</Link></aside></div>
    </section></main>
  );
}
