import Image from "next/image";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";

export function CitizenTopbar() {
  return (
    <header className="citizen-topbar">
      <div className="shell citizen-topbar-row">
        <Link className="brand" href="/ciudadano/inicio" aria-label="Bagua Limpia, ir al portal">
          <Image className="brand-logo" src="/images/logo-municipal-bagua.png" alt="" width={62} height={56} />
          <span><strong>BAGUA LIMPIA</strong><small>Municipalidad Provincial de Bagua</small></span>
        </Link>
        <LogoutButton destination="/" className="citizen-logout" label="Cerrar acceso" />
      </div>
    </header>
  );
}
