import { CitizenTopbar } from "@/components/citizen-topbar";
import { ChevronLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CitizenIncidentForm } from "@/components/citizen-incident-form";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenReportPage() {
  await requireCitizen();
  return (
    <>
    <CitizenTopbar />
    <main className="page-bg"><div className="form-shell wide-form-shell">
      <Link className="back-link" href="/ciudadano/inicio"><ChevronLeft size={20} /> Volver al portal</Link>
      <div className="form-layout"><div>
        <div className="page-title"><p className="kicker">Nuevo reporte</p><h1>¿Qué está sucediendo?</h1><p>Completa la información para que el equipo municipal pueda revisar la incidencia.</p></div>
        <CitizenIncidentForm />
      </div><aside className="form-guide"><Image src="/images/mascota-reporte.png" alt="Mascota de Bagua clasificando residuos reciclables" width={1166} height={1349} /><h2>Ayúdanos con datos claros</h2><p>Una foto nítida y una ubicación precisa permiten atender el reporte con mayor rapidez.</p></aside></div>
    </div></main>
    </>
  );
}
