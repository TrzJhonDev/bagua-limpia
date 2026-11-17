"use client";

import { AlertTriangle, Copy, KeyRound } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { staffPinResetError } from "./citizen-account-state";

type Issued = { code: string; expiresAt: string; ttlHours: number };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateTimeFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible generar el código.";
}

// El código se muestra una sola vez: no se puede volver a consultar, solo generar otro.
function ResetCodeCard({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const card = useRef<HTMLElement>(null);

  useEffect(() => { card.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(issued.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="code-card" ref={card} aria-labelledby="pin-reset-code-heading">
      <h3 id="pin-reset-code-heading"><KeyRound size={20} aria-hidden="true" /> Código para restablecer el PIN</h3>
      <div className="code-card-value">
        <code aria-label={`Código ${issued.code.replace("-", "").split("").join(" ")}`}>{issued.code}</code>
        <button className="button secondary compact-button" type="button" onClick={() => void copy()}>
          <Copy size={16} aria-hidden="true" /> {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <ol>
        <li>Entrégaselo a la persona <strong>en ventanilla</strong>, no por mensajes ni llamadas.</li>
        <li>Debe entrar al portal, elegir «¿Olvidaste tu PIN?» y escribir su DNI, este código y un PIN nuevo.</li>
        <li>Vence el <strong>{dateTimeFormatter.format(new Date(issued.expiresAt))}</strong> y sirve una sola vez.</li>
      </ol>
      <p className="code-once">Se muestra solo ahora. Si lo pierdes, genera uno nuevo: el anterior deja de servir.</p>
      <button className="button secondary compact-button" type="button" onClick={onClose}>Ya lo entregué</button>
    </section>
  );
}

export function AdminPinReset() {
  const [dni, setDni] = useState("");
  const [identityChecked, setIdentityChecked] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = staffPinResetError(dni, identityChecked);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`${apiUrl}/admin/citizen-pin-resets`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, identityChecked }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setIssued(await response.json() as Issued);
      setDni("");
      setIdentityChecked(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible generar el código.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="invite-panel">
      <section className="admin-status-panel invite-panel" aria-labelledby="pin-reset-heading">
        <h2 id="pin-reset-heading">Restablecer el PIN de una persona</h2>
        <p className="admin-subtitle">Pide a la persona su DNI físico y comprueba que la foto y el número correspondan a quien tienes enfrente. El código solo se genera si ya tiene una cuenta ciudadana.</p>
        <form className="access-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={pending}>
          <label htmlFor="pin-reset-dni">DNI de la persona</label>
          <input id="pin-reset-dni" inputMode="numeric" autoComplete="off" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" disabled={pending} />
          <label className="invite-confirm" htmlFor="pin-reset-checked">
            <input id="pin-reset-checked" type="checkbox" checked={identityChecked} onChange={(event) => setIdentityChecked(event.target.checked)} disabled={pending} />
            <span>Verifiqué el DNI físico de la persona y coincide con quien se presentó.</span>
          </label>
          {error ? <span className="field-error" role="alert">{error}</span> : null}
          <button className="button primary" type="submit" disabled={pending}>{pending ? "Generando…" : "Generar código"}</button>
        </form>
        <p className="invite-warning"><AlertTriangle size={16} aria-hidden="true" /> Cada código queda registrado con tu nombre en la bitácora de auditoría. Nunca lo generes sin ver el documento de la persona.</p>
      </section>
      {issued ? <ResetCodeCard issued={issued} onClose={() => setIssued(null)} /> : null}
    </div>
  );
}
