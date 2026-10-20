import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenIdentityPage() {
  await requireCitizen();

  return (
    <main className="page-bg centered identity-page">
      <section className="lookup-card">
        <Link className="back-link compact" href="/ciudadano/inicio">← Volver al portal</Link>
        <p className="kicker">Estado de identidad</p>
        <h1>Verificación externa no configurada</h1>
        <p>La sesión actual permite utilizar el portal local, pero no acredita tu identidad ante la municipalidad.</p>
        <div className="pending-notice" role="status">
          <ShieldAlert aria-hidden="true" />
          <div>
            <strong>Identidad no verificada</strong>
            <p>No existe todavía una integración autorizada con RENIEC, SUNAT u otro proveedor confiable.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
