import { ArrowRight, ClipboardList, Search, ShieldAlert } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenStartPage() {
  await requireCitizen();
  return (
    <main className="page-bg centered citizen-start"><section className="portal-card">
      <div className="portal-copy"><LogoutButton destination="/" className="back-link compact" label="Cerrar acceso" /><p className="kicker">Portal ciudadano</p><h1>¿Qué deseas hacer?</h1><p>Registra una nueva incidencia o consulta un reporte que ya enviaste.</p><div className="portal-actions">
        <Link className="portal-option" href="/ciudadano/identidad"><span className="icon-wrap"><ShieldAlert /></span><span><strong>Estado de identidad</strong><small>Revisa si tu DNI ya está validado para reportar.</small></span><ArrowRight /></Link>
        <Link className="portal-option" href="/ciudadano"><span className="icon-wrap"><ClipboardList /></span><span><strong>Crear un reporte</strong><small>Describe el problema, adjunta una foto y ubícalo.</small></span><ArrowRight /></Link>
        <Link className="portal-option" href="/ciudadano/reportes"><span className="icon-wrap blue"><Search /></span><span><strong>Consultar un reporte</strong><small>Revisa el avance usando tu código de seguimiento.</small></span><ArrowRight /></Link>
      </div></div>
      <Image className="portal-mascot" src="/images/mascota-educacion.png" alt="Mascota ambiental de Bagua junto a un contenedor de reciclaje" width={1166} height={1349} priority />
    </section></main>
  );
}
