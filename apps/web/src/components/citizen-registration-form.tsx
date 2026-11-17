"use client";

import { SecretInput } from "@/components/secret-input";
import { ArrowRight, FlaskConical } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { registrationError, toAcceptedDocuments, toggleKey, type LegalDocumentView } from "./citizen-account-state";
import { LegalConsent } from "./legal-consent";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible crear tu cuenta.";
}

export function CitizenRegistrationForm({ onHaveAccount }: { onHaveAccount: () => void }) {
  const [documents, setDocuments] = useState<LegalDocumentView[] | null>(null);
  const [documentsError, setDocumentsError] = useState("");
  const [dni, setDni] = useState("");
  const [checkDigit, setCheckDigit] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [acceptedKeys, setAcceptedKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/legal/citizen`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        setDocuments((await response.json() as { documents: LegalDocumentView[] }).documents);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setDocumentsError(cause instanceof Error ? cause.message : "No fue posible cargar los términos.");
      });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documents) return;
    const problem = registrationError({
      dni,
      checkDigit,
      pin,
      pinConfirm,
      requiredKeys: documents.map((document) => document.key),
      acceptedKeys,
    });
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`${apiUrl}/auth/citizen/register`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, checkDigit, pin, acceptedDocuments: toAcceptedDocuments(documents, acceptedKeys) }),
      });
      if (!response.ok) throw new Error(await readError(response));
      window.location.replace("/ciudadano/inicio");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible crear tu cuenta.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="access-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={pending}>
      <p className="field-help">Validaremos tu DNI y elegirás un PIN de 6 números para ingresar después.</p>

      <div className="field-row">
        <div>
          <label htmlFor="register-dni">DNI</label>
          <input id="register-dni" inputMode="numeric" autoComplete="off" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" disabled={pending} />
        </div>
        <div>
          <label htmlFor="register-check-digit">Dígito verificador</label>
          <input id="register-check-digit" autoComplete="off" maxLength={1} value={checkDigit} onChange={(event) => setCheckDigit(event.target.value.replace(/[^0-9A-Za-z]/g, "").toUpperCase())} aria-describedby="register-check-digit-help" disabled={pending} />
        </div>
      </div>
      <span id="register-check-digit-help" className="field-help">Es el número (o la letra) pequeño que aparece después del guion, junto a tu número de DNI.</span>

      <div className="field-row">
        <div>
          <label htmlFor="register-pin">PIN de 6 números</label>
          <SecretInput id="register-pin" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} aria-describedby="register-pin-help" disabled={pending} />
        </div>
        <div>
          <label htmlFor="register-pin-confirm">Repite tu PIN</label>
          <SecretInput id="register-pin-confirm" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ""))} disabled={pending} />
        </div>
      </div>
      <span id="register-pin-help" className="field-help">No uses números repetidos o seguidos, ni partes de tu DNI.</span>

      {documents ? (
        <LegalConsent documents={documents} acceptedKeys={acceptedKeys} onToggle={(key) => setAcceptedKeys((current) => toggleKey(current, key))} disabled={pending} />
      ) : documentsError ? (
        <span className="field-error" role="alert">{documentsError}</span>
      ) : (
        <span className="field-help" role="status">Cargando términos…</span>
      )}

      {error ? <span className="field-error" role="alert">{error}</span> : null}
      <button className="button primary full" type="submit" disabled={pending || !documents}>{pending ? "Creando cuenta…" : "Crear cuenta"} <ArrowRight size={19} aria-hidden="true" /></button>
      {process.env.NODE_ENV !== "production" ? (
        <p className="privacy-note"><FlaskConical size={16} aria-hidden="true" /> En desarrollo, la validación del DNI usa un servicio de pruebas y tus reportes quedan como datos de prueba.</p>
      ) : null}
      <button className="text-link access-switch" type="button" onClick={onHaveAccount}>Ya tengo cuenta: ingresar</button>
    </form>
  );
}
