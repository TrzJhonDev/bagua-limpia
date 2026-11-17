import { ChevronLeft, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { MunicipalLoginForm } from "@/components/municipal-login-form";

export default function MunicipalLoginPage() {
  return (
    <main className="staff-gate">
      <div className="staff-gate-intro"><Image src="/images/logo-municipal-bagua.png" alt="Municipalidad Provincial de Bagua" width={1327} height={1185} priority /><h1>Acceso del personal municipal</h1><p>Este espacio está separado del recorrido ciudadano y requiere credenciales del personal autorizado.</p><Image className="staff-gate-mascot" src="/images/mascota-operario.png" alt="" width={1166} height={1349} priority /><div className="staff-gate-road" aria-hidden="true"><Image className="staff-gate-truck" src="/images/camion-reciclaje.png" alt="" width={1774} height={887} /></div></div>
      <div className="staff-gate-form"><div className="lookup-card"><Link className="back-link compact" href="/"><ChevronLeft size={19} aria-hidden="true" /> Volver al inicio</Link><h2>Ingresa tus credenciales</h2><p>DNI del trabajador y contraseña institucional.</p><MunicipalLoginForm /><p className="field-help"><Link className="text-link" href="/admin/activar">¿Primera vez? Activa tu cuenta con tu código</Link></p><p className="prototype-note"><ShieldCheck size={16} aria-hidden="true" /> La sesión y los permisos se validan de forma segura antes de mostrar el panel.</p></div></div>
    </main>
  );
}
