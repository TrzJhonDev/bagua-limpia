import { BarChart3, ClipboardList, Map, Settings2, Tags } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";

type AdminSection = "dashboard" | "incidents" | "categories" | "settings";
type WorkerRole = "OPERATOR" | "SUPERVISOR" | "ADMIN";

export function AdminNavigation({ active, role }: { active: AdminSection; role: WorkerRole }) {
  return (
    <aside className="sidebar">
      <Link className="admin-brand" href="/" aria-label="Bagua Limpia, volver al inicio">
        <Image src="/images/emblema-ggars.png" alt="" width={1330} height={1182} />
        <span><strong>Bagua Limpia</strong><small>Panel municipal</small></span>
      </Link>
      <nav aria-label="Panel municipal">
        <Link className={`side-link${active === "dashboard" ? " active" : ""}`} href="/admin" aria-current={active === "dashboard" ? "page" : undefined}><BarChart3 aria-hidden="true" /> Dashboard</Link>
        <Link className={`side-link${active === "incidents" ? " active" : ""}`} href="/admin/incidencias" aria-current={active === "incidents" ? "page" : undefined}><ClipboardList aria-hidden="true" /> Incidencias</Link>
        {role === "ADMIN" ? (
          <Link className={`side-link${active === "categories" ? " active" : ""}`} href="/admin/categorias" aria-current={active === "categories" ? "page" : undefined}><Tags aria-hidden="true" /> Categorías</Link>
        ) : null}
        <span className="side-link disabled" aria-disabled="true" title="El mapa estará disponible en una siguiente fase"><Map aria-hidden="true" /> Mapa</span>
        <Link className={`side-link${active === "settings" ? " active" : ""}`} href="/admin/configuracion" aria-current={active === "settings" ? "page" : undefined}><Settings2 aria-hidden="true" /> Configuración</Link>
      </nav>
      <LogoutButton destination="/admin/login" />
    </aside>
  );
}
