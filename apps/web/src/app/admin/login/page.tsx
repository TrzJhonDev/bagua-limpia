import { ChevronLeft, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { MunicipalLoginForm } from "@/components/municipal-login-form";

export default function MunicipalLoginPage() {
  return (
    <main className="page-bg centered login-page"><section className="login-layout">
      <div className="login-identity"><Image src="/images/logo-municipal-bagua.png" alt="Municipalidad Provincial de Bagua" width={1327} height={1185} priority /><p className="kicker">Uso institucional</p><h1>Acceso del personal municipal</h1><p>Este espacio está separado del recorrido ciudadano y requiere credenciales del personal autorizado.</p></div>
      <div className="lookup-card"><Link className="back-link compact" href="/"><ChevronLeft size={19} aria-hidden="true" /> Volver al inicio</Link><h2>Ingresa tus credenciales</h2><p>DNI del trabajador y contraseña institucional.</p><MunicipalLoginForm /><p className="field-help"><Link className="text-link" href="/admin/activar">¿Primera vez? Activa tu cuenta con tu código</Link></p><p className="prototype-note"><ShieldCheck size={16} aria-hidden="true" /> La sesión y los permisos se validan de forma segura antes de mostrar el panel.</p></div>
    </section></main>
  );
}
