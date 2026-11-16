"use client";

import { FlaskConical, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type IdentityStatus = {
  verified: boolean;
  verifiedAt: string | null;
  verifiedWith: string | null;
  assurance: "dni-validated" | "identity-verified" | null;
  provider: { name: string; available: boolean; simulated: boolean; assurance: "dni-validated" | "identity-verified" };
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeStyle: "short", timeZone: "America/Lima" });

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible validar tu DNI.";
}

export function CitizenIdentityVerification() {
  const [status, setStatus] = useState<IdentityStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [dni, setDni] = useState("");
  const [checkDigit, setCheckDigit] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/auth/citizen/identity`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        setStatus(await response.json() as IdentityStatus);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : "No fue posible consultar tu estado de identidad.");
      });
    return () => controller.abort();
  }, []);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/auth/citizen/identity`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, checkDigit }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setStatus(await response.json() as IdentityStatus);
      setDni("");
      setCheckDigit("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible validar tu DNI.");
    } finally {
      setPending(false);
    }
  }

  if (loadError) return <p className="field-error" role="alert">{loadError}</p>;
  if (!status) return <p className="dashboard-empty-copy" role="status">Consultando tu estado de identidad…</p>;

  if (status.verified) {
    const simulated = status.verifiedWith === "simulated";
    // «DNI validado» confirma que el DNI existe y coincide; solo RENIEC con prueba real acredita al titular.
    const fullyVerified = status.assurance === "identity-verified";
    return (
      <div className="identity-result">
        <div className="pending-notice identity-verified" role="status">
          <ShieldCheck aria-hidden="true" />
          <div>
            <strong>{fullyVerified ? "Identidad verificada" : "DNI validado"}</strong>
            <p>{status.verifiedAt ? `${fullyVerified ? "Verificada" : "Validado"} el ${dateFormatter.format(new Date(status.verifiedAt))}.` : fullyVerified ? "Tu identidad está verificada." : "Tu DNI está validado."}</p>
          </div>
        </div>
        {simulated ? (
          <p className="identity-simulated"><FlaskConical size={16} aria-hidden="true" /> Verificación simulada del entorno de desarrollo. No tiene validez real.</p>
        ) : null}
        {!fullyVerified && !simulated ? (
          <p className="identity-simulated"><FlaskConical size={16} aria-hidden="true" /> Se confirmó que el DNI existe y que los datos coinciden con el registro. Esto no acredita que seas su titular.</p>
        ) : null}
        <Link className="button primary compact-button" href="/ciudadano">Registrar una incidencia</Link>
      </div>
    );
  }

  if (!status.provider.available) {
    return (
      <div className="pending-notice" role="status">
        <ShieldAlert aria-hidden="true" />
        <div>
          <strong>Validación todavía no disponible</strong>
          <p>La municipalidad aún no tiene una conexión autorizada con RENIEC. Mientras tanto, tu sesión permite consultar el portal, pero no acredita tu identidad.</p>
        </div>
      </div>
    );
  }

  return (
    <form className="identity-form" onSubmit={(event) => void verify(event)}>
      {status.provider.simulated ? (
        <p className="identity-simulated" role="note">
          <FlaskConical size={16} aria-hidden="true" />
          <span><strong>Simulador de desarrollo.</strong> No consulta a RENIEC. El dígito verificador correcto es el último dígito de tu DNI; el DNI 99999999 simula que el servicio no responde.</span>
        </p>
      ) : null}
      {status.provider.name === "apisperu" ? (
        <p className="identity-simulated" role="note">
          <FlaskConical size={16} aria-hidden="true" />
          <span><strong>Consulta de desarrollo.</strong> Se usa un servicio de terceros que confirma que el DNI existe y que el dígito coincide. No acredita que seas su titular.</span>
        </p>
      ) : null}
      <label htmlFor="identity-dni"><span className="field-label">Número de DNI</span>
        <input id="identity-dni" inputMode="numeric" autoComplete="off" pattern="\d{8}" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} required placeholder="El mismo con el que ingresaste" />
      </label>
      <label htmlFor="identity-check-digit"><span className="field-label">Dígito verificador</span>
        <input id="identity-check-digit" autoComplete="off" pattern="[0-9A-Za-z]" maxLength={1} value={checkDigit} onChange={(event) => setCheckDigit(event.target.value.replace(/[^0-9A-Za-z]/g, "").toUpperCase())} required />
        <small className="staff-role-hint">Es el número (o la letra) pequeño que aparece después del guion, junto a tu número de DNI.</small>
      </label>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="button primary compact-button" type="submit" disabled={pending}>{pending ? "Validando…" : "Validar DNI"}</button>
      <p className="admin-map-hint">No guardamos tu nombre ni otros datos del registro de identidad: solo la fecha en que se verificó.</p>
    </form>
  );
}
