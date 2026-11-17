import { CitizenTopbar } from "@/components/citizen-topbar";
import Link from "next/link";
import { CitizenReportDetail } from "@/components/citizen-report-detail";
import { requireCitizen } from "@/lib/server-auth";

export default async function CitizenReportDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  await requireCitizen();
  const { code } = await params;

  return (
    <>
    <CitizenTopbar />
    <main className="page-bg centered tracking-page">
      <section className="lookup-card citizen-reports-card">
        <Link className="back-link compact" href="/ciudadano/reportes">← Volver a mis reportes</Link>
        <p className="kicker">Detalle del reporte</p>
        <h1>Estado y seguimiento</h1>
        <p>Consulta la información y las actualizaciones públicas registradas por el equipo municipal.</p>
        <CitizenReportDetail code={code} />
      </section>
    </main>
    </>
  );
}
