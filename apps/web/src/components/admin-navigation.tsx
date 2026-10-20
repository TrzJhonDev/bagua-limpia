import { BarChart3, Map, Settings2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";

type AdminSection = "dashboard" | "settings";

export function AdminNavigation({ active }: { active: AdminSection }) {
  return (
    <aside className="sidebar">
      <Link className="admin-brand" href="/" aria-label="Bagua Limpia, volver al inicio">
        <Image src="/images/emblema-ggars.png" alt="" width={1330} height={1182} />
        <span><strong>Bagua Limpia</strong><small>Panel municipal</small></span>
      </Link>
      <nav aria-label="Panel municipal">
        <Link className={`side-link${active === "dashboard" ? " active" : ""}`} href="/admin" aria-current={active === "dashboard" ? "page" : undefined}><BarChart3 aria-hidden="true" /> Dashboard</Link>
        <span className="side-link disabled" aria-disabled="true" title="El mapa estará disponible en una siguiente fase"><Map aria-hidden="true" /> Mapa</span>
        <Link className={`side-link${active === "settings" ? " active" : ""}`} href="/admin/configuracion" aria-current={active === "settings" ? "page" : undefined}><Settings2 aria-hidden="true" /> Configuración</Link>
      </nav>
      <LogoutButton destination="/admin/login" />
    </aside>
  );
}
