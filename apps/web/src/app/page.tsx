import { ArrowRight, Building2, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";

const benefits = [
  { icon: MapPin, title: "Ubicación precisa", text: "Señala en el mapa dónde ocurre la incidencia." },
  { icon: ShieldCheck, title: "Seguimiento claro", text: "Conserva tu código para consultar el avance." },
  { icon: Building2, title: "Atención municipal", text: "La municipalidad recibe y organiza cada reporte." },
];

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <nav className="nav shell" aria-label="Navegación principal">
          <Link className="brand" href="/" aria-label="Bagua Limpia, inicio">
            <span className="brand-mark">BL</span>
            <span>BAGUA LIMPIA</span>
          </Link>
          <Link className="nav-link" href="/admin">Acceso municipal</Link>
        </nav>

        <div className="hero-content shell">
          <div className="eyebrow"><Sparkles size={16} /> Juntos cuidamos nuestra ciudad</div>
          <h1>Reportar una incidencia ahora es más sencillo.</h1>
          <p className="lead">
            Informa sobre acumulación de residuos, ubica el lugar y realiza el seguimiento desde cualquier dispositivo.
          </p>
          <div className="actions">
            <Link className="button primary" href="/ciudadano">
              Reportar incidencia <ArrowRight size={20} />
            </Link>
            <Link className="button secondary" href="/ciudadano/reportes">Consultar reporte</Link>
          </div>
        </div>
      </section>

      <section className="benefits shell" aria-labelledby="como-funciona">
        <div className="section-heading">
          <p className="kicker">Servicio ciudadano</p>
          <h2 id="como-funciona">Una ruta clara en cada paso</h2>
        </div>
        <div className="card-grid">
          {benefits.map(({ icon: Icon, title, text }) => (
            <article className="info-card" key={title}>
              <span className="icon-wrap"><Icon aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
