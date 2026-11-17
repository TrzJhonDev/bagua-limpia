import { ArrowRight, Search, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CitizenTopbar } from "@/components/citizen-topbar";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenStartPage() {
  await requireCitizen();
  return (
    <main className="citizen-home">
      <div className="citizen-hero">
        <CitizenTopbar />
        <div className="shell citizen-hero-body">
          <div>
            <h1>¿Qué deseas hacer hoy?</h1>
            <p>Reporta un problema de limpieza en tu barrio o revisa cómo va uno que ya enviaste.</p>
          </div>
          <Image className="citizen-hero-mascot" src="/images/mascota-educacion.png" alt="" width={1166} height={1349} priority />
        </div>
      </div>
      <section className="shell citizen-actions" aria-label="Acciones disponibles">
        <Link className="citizen-primary" href="/ciudadano">
          <span><strong>Crear un reporte</strong><small>Describe el problema, adjunta una foto y ubícalo en el mapa.</small></span>
          <span className="cta-arrow" aria-hidden="true" />
        </Link>
        <div className="citizen-secondary">
          <Link href="/ciudadano/reportes"><Search aria-hidden="true" /><span><strong>Consultar un reporte</strong><small>Revisa el avance con tu código de seguimiento.</small></span><ArrowRight aria-hidden="true" /></Link>
          <Link href="/ciudadano/identidad"><ShieldCheck aria-hidden="true" /><span><strong>Estado de tu DNI</strong><small>Comprueba si ya está validado para reportar.</small></span><ArrowRight aria-hidden="true" /></Link>
        </div>
      </section>
    </main>
  );
}
