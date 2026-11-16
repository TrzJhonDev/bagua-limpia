"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { toAcceptedDocuments, toggleKey, type LegalDocumentView } from "./citizen-account-state";
import { LegalConsent } from "./legal-consent";

type Status = { accepted: boolean; missing: string[] };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible completar la operación.";
}

// Pantalla para aceptar los documentos legales cuando cambió su versión.
export function CitizenTermsAcceptance() {
  const [documents, setDocuments] = useState<LegalDocumentView[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [acceptedKeys, setAcceptedKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`${apiUrl}/legal/citizen`, { cache: "no-store", signal: controller.signal }),
      fetch(`${apiUrl}/citizen/legal`, { credentials: "include", cache: "no-store", signal: controller.signal }),
    ])
      .then(async ([documentsResponse, statusResponse]) => {
        if (!documentsResponse.ok) throw new Error(await readError(documentsResponse));
        if (!statusResponse.ok) throw new Error(await readError(statusResponse));
        setDocuments((await documentsResponse.json() as { documents: LegalDocumentView[] }).documents);
        setStatus(await statusResponse.json() as Status);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible cargar los términos.");
      });
    return () => controller.abort();
  }, []);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documents) return;
    if (documents.some((document) => !acceptedKeys.includes(document.key))) {
      setError("Debes aceptar los términos de uso y el aviso de privacidad.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`${apiUrl}/citizen/legal/accept`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acceptedDocuments: toAcceptedDocuments(documents, acceptedKeys) }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setStatus(await response.json() as Status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible guardar tu aceptación.");
    } finally {
      setPending(false);
    }
  }

  if (error && !documents) return <p className="field-error" role="alert">{error}</p>;
  if (!documents || !status) return <p className="dashboard-empty-copy" role="status">Cargando…</p>;

  if (status.accepted) {
    return (
      <div className="identity-result">
        <div className="pending-notice identity-verified" role="status">
          <CheckCircle2 aria-hidden="true" />
          <div><strong>Términos al día</strong><p>Ya aceptaste la versión vigente de los términos y del aviso de privacidad.</p></div>
        </div>
        <Link className="button primary compact-button" href="/ciudadano">Registrar una incidencia</Link>
      </div>
    );
  }

  return (
    <form className="identity-form" onSubmit={(event) => void accept(event)} noValidate>
      <p className="field-help">Los documentos cambiaron. Léelos y acéptalos para seguir registrando incidencias.</p>
      <LegalConsent documents={documents} acceptedKeys={acceptedKeys} onToggle={(key) => setAcceptedKeys((current) => toggleKey(current, key))} disabled={pending} />
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="button primary compact-button" type="submit" disabled={pending}>{pending ? "Guardando…" : "Aceptar y continuar"}</button>
    </form>
  );
}
