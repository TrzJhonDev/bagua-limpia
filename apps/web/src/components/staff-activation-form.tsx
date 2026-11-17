"use client";

import { SecretInput } from "@/components/secret-input";
import { KeyRound } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import type { LegalDocumentView } from "./citizen-account-state";
import { toAcceptedDocuments, toggleKey } from "./citizen-account-state";
import { LegalConsent } from "./legal-consent";
import { activationError, formatCodeInput, normalizeCodeInput } from "./staff-activation-state";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible activar la cuenta.";
}

export function StaffActivationForm() {
  const [documents, setDocuments] = useState<LegalDocumentView[] | null>(null);
  const [documentsError, setDocumentsError] = useState("");
  const [dni, setDni] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [acceptedKeys, setAcceptedKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/legal/staff`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        setDocuments((await response.json() as { documents: LegalDocumentView[] }).documents);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setDocumentsError(cause instanceof Error ? cause.message : "No fue posible cargar los compromisos.");
      });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documents) return;
    const problem = activationError({
      dni,
      code,
      password,
      passwordConfirm,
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
      const response = await fetch(`${apiUrl}/auth/worker/activate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, code: normalizeCodeInput(code), password, acceptedDocuments: toAcceptedDocuments(documents, acceptedKeys) }),
      });
      if (!response.ok) throw new Error(await readError(response));
      window.location.replace("/admin");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible activar la cuenta.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="lookup-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={pending}>
      <label htmlFor="activate-dni">DNI del personal
        <input id="activate-dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" disabled={pending} />
      </label>
      <label htmlFor="activate-code">Código de activación
        <input id="activate-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={11} value={code} onChange={(event) => setCode(formatCodeInput(event.target.value))} aria-describedby="activate-code-help" placeholder="ABCDE-FGHJK" className="activation-code-input" disabled={pending} />
        <span id="activate-code-help" className="field-help">Te lo entregó la municipalidad en persona. Es de un solo uso y vence a las 72 horas.</span>
      </label>
      <label htmlFor="activate-password">Crea tu contraseña
        <SecretInput id="activate-password" autoComplete="new-password" maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="activate-password-help" disabled={pending} />
        <span id="activate-password-help" className="field-help">Entre 12 y 128 caracteres. Puede ser una frase. No uses tu DNI.</span>
      </label>
      <label htmlFor="activate-password-confirm">Repite tu contraseña
        <SecretInput id="activate-password-confirm" autoComplete="new-password" maxLength={128} value={passwordConfirm} onChange={(event) => setPasswordConfirm(event.target.value)} disabled={pending} />
      </label>

      {documents ? (
        <LegalConsent documents={documents} acceptedKeys={acceptedKeys} onToggle={(key) => setAcceptedKeys((current) => toggleKey(current, key))} disabled={pending} />
      ) : documentsError ? (
        <span className="field-error" role="alert">{documentsError}</span>
      ) : (
        <span className="field-help" role="status">Cargando compromisos…</span>
      )}

      {error ? <span className="field-error" role="alert">{error}</span> : null}
      <button className="button primary full" type="submit" disabled={pending || !documents}><KeyRound size={19} aria-hidden="true" /> {pending ? "Activando…" : "Activar mi cuenta"}</button>
    </form>
  );
}
