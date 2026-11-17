import { CitizenTopbar } from "@/components/citizen-topbar";
import Image from "next/image";
import Link from "next/link";
import { CitizenReportsList } from "@/components/citizen-reports-list";
import { requireCitizen } from "@/lib/server-auth";

export default async function TrackingPage() {
  await requireCitizen();
  return (
    <>
    <CitizenTopbar />
    <main className="page-bg centered tracking-page"><section className="lookup-card citizen-reports-card">
      <div className="citizen-reports-intro">
        <div><Link className="back-link compact" href="/ciudadano/inicio">← Volver al portal</Link><p className="kicker">Seguimiento</p><h1>Mis reportes</h1><p>Consulta el estado de las incidencias asociadas a tu sesión ciudadana.</p></div>
        <Image className="citizen-reports-mascot" src="/images/mascota-educacion.png" alt="Mascota ambiental de Bagua con material educativo" width={1166} height={1349} />
      </div>
      <CitizenReportsList />
    </section></main>
    </>
  );
}
