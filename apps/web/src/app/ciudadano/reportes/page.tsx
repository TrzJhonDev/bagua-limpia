import { Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { requireCitizen } from "@/lib/server-auth";

export default async function TrackingPage() {
  await requireCitizen();
  return (
    <main className="page-bg centered tracking-page"><section className="lookup-card tracking-card">
      <Image className="tracking-mascot" src="/images/mascota-educacion.png" alt="Mascota ambiental de Bagua con material educativo" width={1166} height={1349} />
      <Link className="back-link compact" href="/ciudadano/inicio">← Volver al portal</Link><p className="kicker">Seguimiento</p><h1>Consulta tu reporte</h1><p>Ingresa el código entregado al registrar la incidencia.</p>
      <form className="lookup-form"><label>Código del reporte<input placeholder="Ejemplo: BL-2026-000001" /></label><button className="button primary full" type="submit"><Search size={19} /> Consultar estado</button></form>
    </section></main>
  );
}
