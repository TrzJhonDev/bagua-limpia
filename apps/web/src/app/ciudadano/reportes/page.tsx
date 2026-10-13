import { Search } from "lucide-react";
import Link from "next/link";

export default function TrackingPage() {
  return (
    <main className="page-bg centered">
      <section className="lookup-card">
        <Link className="brand centered-brand" href="/"><span className="brand-mark">BL</span><span>BAGUA LIMPIA</span></Link>
        <p className="kicker">Seguimiento</p>
        <h1>Consulta tu reporte</h1>
        <p>Ingresa el código entregado al registrar la incidencia.</p>
        <form className="lookup-form">
          <label>Código del reporte<input placeholder="Ejemplo: BL-2026-000001" /></label>
          <button className="button primary full" type="submit"><Search size={19} /> Consultar estado</button>
        </form>
      </section>
    </main>
  );
}
