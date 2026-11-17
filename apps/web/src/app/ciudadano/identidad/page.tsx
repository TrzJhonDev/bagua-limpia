import { CitizenTopbar } from "@/components/citizen-topbar";
import Link from "next/link";
import { CitizenIdentityVerification } from "@/components/citizen-identity-verification";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenIdentityPage() {
  await requireCitizen();

  return (
    <>
    <CitizenTopbar />
    <main className="page-bg centered identity-page">
      <section className="lookup-card">
        <Link className="back-link compact" href="/ciudadano/inicio">← Volver al portal</Link>
        <p className="kicker">Validación de DNI</p>
        <h1>Valida tu DNI</h1>
        <p>Para registrar incidencias, la municipalidad necesita validar tu DNI.</p>
        <CitizenIdentityVerification />
      </section>
    </main>
    </>
  );
}
