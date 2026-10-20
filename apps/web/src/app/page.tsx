import { Building2, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CitizenAccessForm } from "@/components/citizen-access-form";

const benefits = [
  { icon: MapPin, title: "Ubica el problema", text: "Marca el punto exacto y agrega una referencia reconocible." },
  { icon: ShieldCheck, title: "Recibe tu código", text: "Conserva el código generado para consultar cada avance." },
  { icon: Building2, title: "Atención municipal", text: "El personal clasifica, atiende y documenta la solución." },
];

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <nav className="nav shell" aria-label="Navegación principal">
          <Link className="brand" href="/" aria-label="Bagua Limpia, inicio">
            <Image className="brand-logo" src="/images/logo-municipal-bagua.png" alt="Municipalidad Provincial de Bagua" width={62} height={56} priority />
            <span><strong>BAGUA LIMPIA</strong><small>Municipalidad Provincial de Bagua</small></span>
          </Link>
          <Link className="nav-link" href="/admin/login"><Building2 size={17} /> Acceso municipal</Link>
        </nav>
        <div className="hero-grid shell">
          <div className="hero-content">
            <div className="eyebrow"><Sparkles size={16} /> Juntos cuidamos nuestra ciudad</div>
            <h1>Tu reporte ayuda a mantener Bagua limpia.</h1>
            <p className="lead">Informa una incidencia de limpieza pública y sigue su atención desde cualquier dispositivo.</p>
            <div className="hero-art" aria-hidden="true"><Image src="/images/mascota-bagua-recicla.png" alt="" width={1166} height={1349} priority /></div>
          </div>
          <section className="access-card" aria-labelledby="citizen-access-title">
            <span className="access-label">Acceso ciudadano</span>
            <h2 id="citizen-access-title">Ingresa con tu DNI</h2>
            <p>Usaremos tus 8 dígitos para iniciar el recorrido ciudadano.</p>
            <CitizenAccessForm />
            <p className="privacy-note"><ShieldCheck size={16} /> Este acceso local no verifica tu identidad con un proveedor externo ni guarda tu DNI en este dispositivo.</p>
          </section>
        </div>
      </section>
      <section className="benefits shell" aria-labelledby="como-funciona">
        <div className="section-heading"><p className="kicker">Servicio ciudadano</p><h2 id="como-funciona">Un flujo simple y transparente</h2><p>Accede al portal local, prepara la información y revisa las funciones disponibles.</p></div>
        <div className="card-grid">
          {benefits.map(({ icon: Icon, title, text }, index) => <article className="info-card" key={title}><span className="step-number">0{index + 1}</span><span className="icon-wrap"><Icon aria-hidden="true" /></span><h3>{title}</h3><p>{text}</p></article>)}
        </div>
        <div className="service-banner"><div><p className="kicker">Gestión responsable</p><h2>La tecnología acompaña el trabajo en campo.</h2><p>Los recursos gráficos refuerzan la orientación sin reemplazar la información importante.</p></div><Image src="/images/camion-reciclaje.png" alt="Camión compactador ecológico" width={1774} height={887} /></div>
      </section>
    </main>
  );
}
