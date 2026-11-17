import { ChevronLeft, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { StaffActivationForm } from "@/components/staff-activation-form";

export default function StaffActivationPage() {
  return (
    <main className="staff-gate">
      <div className="staff-gate-intro"><Image src="/images/logo-municipal-bagua.png" alt="Municipalidad Provincial de Bagua" width={1327} height={1185} priority /><h1>Activa tu cuenta del personal</h1><p>Usa el código que te entregó la municipalidad para crear tu propia contraseña. Nadie más la conocerá.</p><Image className="staff-gate-mascot" src="/images/mascota-operario.png" alt="" width={1166} height={1349} priority /><div className="staff-gate-road" aria-hidden="true"><Image className="staff-gate-truck" src="/images/camion-reciclaje.png" alt="" width={1774} height={887} /></div></div>
      <div className="staff-gate-form"><div className="lookup-card"><Link className="back-link compact" href="/admin/login"><ChevronLeft size={19} aria-hidden="true" /> Volver al acceso</Link><h2>Primer ingreso</h2><p>DNI, código de activación y una contraseña nueva.</p><StaffActivationForm /><p className="prototype-note"><ShieldCheck size={16} aria-hidden="true" /> El código es de un solo uso. Si venció o lo perdiste, pide uno nuevo a un administrador.</p></div></div>
    </main>
  );
}
