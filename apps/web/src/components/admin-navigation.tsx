import { BarChart3, ChartColumn, ClipboardCheck, ClipboardList, ClipboardPlus, Inbox, KeyRound, Map, Settings2, Tags, UserRound, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/logout-button";
import { readWorkerIdentity } from "@/lib/server-auth";

type AdminSection = "dashboard" | "mine" | "pending" | "incidents" | "new-incident" | "map" | "reports" | "pin-reset" | "categories" | "staff" | "settings";
type WorkerRole = "OPERATOR" | "SUPERVISOR" | "ADMIN";

const roleLabels: Record<WorkerRole, string> = { OPERATOR: "Operario", SUPERVISOR: "Supervisor", ADMIN: "Administrador" };

// «ANA TORRES RIOS» → «Ana Torres Rios». Los nombres del registro de identidad vienen en mayúsculas.
function displayName(fullName: string) {
  return fullName.toLocaleLowerCase("es-PE").replace(/(^|\s)\p{L}/gu, (match) => match.toLocaleUpperCase("es-PE"));
}

function NavLink({ href, section, active, icon, label }: { href: string; section: AdminSection; active: AdminSection; icon: ReactNode; label: string }) {
  const current = section === active;
  return (
    <Link className={`side-link${current ? " active" : ""}`} href={href} aria-current={current ? "page" : undefined}>
      {icon} {label}
    </Link>
  );
}

export async function AdminNavigation({ active, role }: { active: AdminSection; role: WorkerRole }) {
  const worker = await readWorkerIdentity();
  return (
    <aside className="sidebar">
      <Link className="admin-brand" href="/" aria-label="Bagua Limpia, volver al inicio">
        <Image src="/images/emblema-ggars.png" alt="" width={1330} height={1182} />
        <span><strong>Bagua Limpia</strong><small>Panel municipal</small></span>
      </Link>
      {worker ? (
        <p className="sidebar-user">
          <UserRound aria-hidden="true" />
          <span><strong title={displayName(worker.fullName)}>{displayName(worker.fullName)}</strong><small>{roleLabels[worker.role] ?? roleLabels[role]}</small></span>
        </p>
      ) : null}
      <nav aria-label="Panel municipal">
        <NavLink href="/admin" section="dashboard" active={active} icon={<BarChart3 aria-hidden="true" />} label="Dashboard" />
        <NavLink href="/admin/mis-incidencias" section="mine" active={active} icon={<Inbox aria-hidden="true" />} label="Mis incidencias" />
        {role !== "OPERATOR" ? (
          <NavLink href="/admin/por-confirmar" section="pending" active={active} icon={<ClipboardCheck aria-hidden="true" />} label="Por confirmar" />
        ) : null}
        <NavLink href="/admin/incidencias" section="incidents" active={active} icon={<ClipboardList aria-hidden="true" />} label="Incidencias" />
        <NavLink href="/admin/incidencias/nueva" section="new-incident" active={active} icon={<ClipboardPlus aria-hidden="true" />} label="Registrar incidencia" />
        <NavLink href="/admin/mapa" section="map" active={active} icon={<Map aria-hidden="true" />} label="Mapa" />
        {role !== "OPERATOR" ? (
          <NavLink href="/admin/reportes" section="reports" active={active} icon={<ChartColumn aria-hidden="true" />} label="Reportes" />
        ) : null}
        {role !== "OPERATOR" ? (
          <NavLink href="/admin/restablecer-pin" section="pin-reset" active={active} icon={<KeyRound aria-hidden="true" />} label="Restablecer PIN" />
        ) : null}
        {role === "ADMIN" ? (
          <>
            <NavLink href="/admin/categorias" section="categories" active={active} icon={<Tags aria-hidden="true" />} label="Categorías" />
            <NavLink href="/admin/personal" section="staff" active={active} icon={<Users aria-hidden="true" />} label="Personal" />
          </>
        ) : null}
        <NavLink href="/admin/configuracion" section="settings" active={active} icon={<Settings2 aria-hidden="true" />} label="Configuración" />
      </nav>
      <LogoutButton destination="/admin/login" />
    </aside>
  );
}
