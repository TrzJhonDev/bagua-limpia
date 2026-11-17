import { CitizenTopbar } from "@/components/citizen-topbar";
import Link from "next/link";
import { CitizenTermsAcceptance } from "@/components/citizen-terms-acceptance";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenTermsPage() {
  await requireCitizen();

  return (
    <>
    <CitizenTopbar />
    <main className="page-bg centered identity-page">
      <section className="lookup-card">
        <Link className="back-link compact" href="/ciudadano/inicio">← Volver al portal</Link>
        <p className="kicker">Términos y privacidad</p>
        <h1>Acepta los términos vigentes</h1>
        <p>Necesitamos que leas y aceptes la versión actual para que puedas registrar incidencias.</p>
        <CitizenTermsAcceptance />
      </section>
    </main>
    </>
  );
}
