import { Camera, ChevronLeft, MapPinned, Send } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenReportPage() {
  await requireCitizen();
  return (
    <main className="page-bg"><div className="form-shell wide-form-shell">
      <Link className="back-link" href="/ciudadano/inicio"><ChevronLeft size={20} /> Volver al portal</Link>
      <div className="form-layout"><div>
        <div className="page-title"><p className="kicker">Nuevo reporte</p><h1>¿Qué está sucediendo?</h1><p>Completa la información para que el equipo municipal pueda revisar la incidencia.</p></div>
        <form className="report-form">
          <label>Tipo de incidencia<select defaultValue=""><option value="" disabled>Selecciona una categoría</option><option>Acumulación de residuos</option><option>Contenedor lleno</option><option>Residuos en la vía pública</option><option>Otro problema de limpieza</option></select></label>
          <label>Describe el problema<textarea rows={5} placeholder="Cuéntanos qué ocurre y agrega una referencia fácil de reconocer." /></label>
          <div className="upload-box"><Camera aria-hidden="true" /><div><strong>Añadir fotografía</strong><span>JPG, PNG o WEBP</span></div><button type="button" className="small-button">Seleccionar</button></div>
          <button className="location-button" type="button"><MapPinned aria-hidden="true" /><span><strong>Seleccionar ubicación</strong><small>Marca el punto exacto en el mapa</small></span></button>
          <button className="button primary full" type="submit"><Send size={19} /> Enviar reporte</button>
          <p className="form-note">El envío real se habilitará al conectar la API y la base de datos.</p>
        </form>
      </div><aside className="form-guide"><Image src="/images/mascota-reporte.png" alt="Mascota de Bagua clasificando residuos reciclables" width={1166} height={1349} /><h2>Ayúdanos con datos claros</h2><p>Una foto nítida y una ubicación precisa permiten atender el reporte con mayor rapidez.</p></aside></div>
    </div></main>
  );
}
