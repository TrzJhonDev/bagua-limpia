import { ShieldCheck, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CitizenAccessForm } from "@/components/citizen-access-form";

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <nav className="nav shell" aria-label="Navegación principal">
          <Link className="brand" href="/" aria-label="Bagua Limpia, inicio">
            <Image className="brand-logo" src="/images/logo-municipal-bagua.png" alt="Municipalidad Provincial de Bagua" width={62} height={56} priority />
            <span><strong>BAGUA LIMPIA</strong><small>Municipalidad Provincial de Bagua</small></span>
          </Link>
        </nav>
        <div className="hero-grid shell">
          <div className="hero-content">
            <div className="eyebrow"><Sparkles size={16} /> Juntos cuidamos nuestra ciudad</div>
            <h1>Tu reporte ayuda a mantener Bagua limpia.</h1>
            <p className="lead">Informa una incidencia de limpieza pública y sigue su atención desde cualquier dispositivo.</p>
            <Link className="staff-access" href="/admin/login">
              <span className="staff-access-seal" aria-hidden="true">MPB</span>
              <span className="staff-access-text">Acceso municipal</span>
              <span className="staff-access-go" aria-hidden="true" />
            </Link>
            <div className="hero-art" aria-hidden="true"><Image src="/images/mascota-bagua-recicla.png" alt="" width={1166} height={1349} priority /></div>
          </div>
          <section className="access-card" id="acceso" aria-labelledby="citizen-access-title">
            <span className="access-label">Acceso ciudadano</span>
            <h2 id="citizen-access-title">Accede a tu cuenta</h2>
            <p>Ingresa con tu DNI y tu PIN. Si es tu primera vez, crea tu cuenta.</p>
            <CitizenAccessForm />
            <p className="privacy-note"><ShieldCheck size={16} /> Tu DNI se guarda solo de forma protegida y tu PIN nunca se guarda en claro.</p>
          </section>
        </div>
      </section>
      <section className="how shell" aria-labelledby="como-funciona">
        <div className="how-intro">
          <h2 id="como-funciona">De tu reporte a la calle limpia</h2>
          <p>Ingresa con tu DNI, cuéntanos qué ocurre y sigue la atención de tu reporte hasta su cierre.</p>
          <div className="how-prep">
            <h3>Antes de empezar</h3>
            <ul>
              <li style={{ "--i": 0 } as CSSProperties}><b>Tu DNI</b> y un PIN de 6 números que tú eliges.</li>
              <li style={{ "--i": 1 } as CSSProperties}><b>Una foto del problema</b>, si puedes: es opcional (JPG, PNG o WEBP de hasta 5 MB).</li>
              <li style={{ "--i": 2 } as CSSProperties}><b>El lugar</b>: lo marcas en el mapa o lo buscas por dirección.</li>
            </ul>
            <a className="prep-link" href="#acceso"><span>Crear mi cuenta o ingresar</span><span className="cta-arrow" aria-hidden="true" /></a>
          </div>
          <div className="how-guide">
            <Image src="/images/mascota-reporte.png" alt="" width={1166} height={1349} sizes="108px" />
            <p><strong>Te acompañamos en cada paso.</strong> Si tienes dudas, acude a la ventanilla de la municipalidad con tu DNI.</p>
          </div>
        </div>
        <ol className="route">
          <li className="route-step">
            <span className="route-node" aria-hidden="true">1</span>
            <div className="route-body">
              <h3>Ubica el problema</h3>
              <p>Marca el punto exacto y agrega una referencia reconocible.</p>
              <div className="mini-map" aria-hidden="true"><span className="map-pin"><i /></span></div>
            </div>
          </li>
          <li className="route-step">
            <span className="route-node" aria-hidden="true">2</span>
            <div className="route-body">
              <h3>Recibe tu código</h3>
              <p>Conserva el código generado para consultar cada avance.</p>
              <div className="ticket" aria-hidden="true">
                <span>Tu código de seguimiento</span>
                <strong>BL-L-2026-A05256FF-68F</strong>
                <small><b>Ejemplo</b><b>Estado: Reportada</b></small>
              </div>
            </div>
          </li>
          <li className="route-step">
            <span className="route-node" aria-hidden="true">3</span>
            <div className="route-body">
              <h3>Atención municipal</h3>
              <p>El personal clasifica, atiende y documenta la solución.</p>
              <div className="status-path" aria-hidden="true">
                <span className="is-passed">Reportada</span><i />
                <span className="is-passed">Verificada</span><i />
                <span className="is-passed">En proceso</span><i />
                <span className="is-done">Resuelta</span>
              </div>
            </div>
          </li>
        </ol>
      </section>
      <section className="close-band shell" aria-labelledby="cierre">
        <div className="close-copy">
          <h2 id="cierre">Cada reporte tiene un responsable y un cierre confirmado.</h2>
          <p>Operarios atienden, supervisión confirma y tú ves cada avance con tu código.</p>
          <ul className="close-proof">
            <li>Un responsable asignado</li>
            <li>Cada atención registrada</li>
            <li>Cierre confirmado por supervisión</li>
          </ul>
          <a className="close-cta" href="#acceso"><span>Reportar una incidencia</span><span className="cta-arrow" aria-hidden="true" /></a>
        </div>
        <div className="close-scene" aria-hidden="true">
          <Image className="close-truck" src="/images/camion-reciclaje.png" alt="" width={1774} height={887} sizes="(min-width: 951px) 500px, 90vw" />
        </div>
        <div className="close-road" aria-hidden="true" />
      </section>
      <footer className="site-footer">
        <div className="footer-grid shell">
          <div className="footer-brand">
            <Image src="/images/logo-municipal-bagua.png" alt="" width={62} height={56} sizes="52px" />
            <div>
              <strong>Municipalidad Provincial de Bagua</strong>
              <p>Bagua Limpia es la plataforma de reportes de limpieza pública.</p>
            </div>
          </div>
          <div className="footer-col">
            <h2>Atención presencial</h2>
            <p>Acude a la ventanilla de la municipalidad con tu DNI si necesitas ayuda con tu cuenta o quieres restablecer tu PIN.</p>
          </div>
          <nav className="footer-col" aria-label="Accesos">
            <h2>Accesos</h2>
            <a href="#acceso">Ciudadanía: ingresar o crear cuenta</a>
            <Link href="/admin/login">Personal municipal</Link>
          </nav>
        </div>
        <div className="footer-base shell">
          <small>© {new Date().getFullYear()} Municipalidad Provincial de Bagua. Tu DNI se guarda solo de forma protegida y tu PIN nunca se guarda en claro.</small>
        </div>
      </footer>
    </main>
  );
}
