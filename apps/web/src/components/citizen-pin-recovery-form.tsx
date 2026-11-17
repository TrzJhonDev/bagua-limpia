"use client";

import { SecretInput } from "@/components/secret-input";
import { ArrowRight, Info } from "lucide-react";
import { FormEvent, useState } from "react";
import { normalizeResetCode, pinResetError } from "./citizen-account-state";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export function CitizenPinRecoveryForm({ onBack }: { onBack: () => void }) {
  const [dni, setDni] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = pinResetError({ dni, code, pin, pinConfirm });
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`${apiUrl}/auth/citizen/pin-reset`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, code: normalizeResetCode(code), pin }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible cambiar tu PIN.");
      window.location.replace("/ciudadano/inicio");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible cambiar tu PIN.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="access-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={pending}>
      <p className="field-help"><Info size={14} aria-hidden="true" /> Para cambiar tu PIN acude a la <strong>ventanilla de la Municipalidad</strong> con tu DNI. El personal te dará un código de un solo uso.</p>

      <div className="field-row">
        <div>
          <label htmlFor="reset-dni">DNI</label>
          <input id="reset-dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" disabled={pending} />
        </div>
        <div>
          <label htmlFor="reset-code">Código</label>
          <input id="reset-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="10 caracteres" disabled={pending} />
        </div>
      </div>

      <div className="field-row">
        <div>
          <label htmlFor="reset-pin">PIN nuevo</label>
          <SecretInput id="reset-pin" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} aria-describedby="reset-pin-help" disabled={pending} />
        </div>
        <div>
          <label htmlFor="reset-pin-confirm">Repite tu PIN</label>
          <SecretInput id="reset-pin-confirm" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ""))} disabled={pending} />
        </div>
      </div>
      <span id="reset-pin-help" className="field-help">6 números. No uses números repetidos o seguidos, ni partes de tu DNI.</span>

      {error ? <span className="field-error" role="alert">{error}</span> : null}
      <button className="button primary full" type="submit" disabled={pending}>{pending ? "Cambiando…" : "Cambiar mi PIN"} <ArrowRight size={19} aria-hidden="true" /></button>
      <button className="text-link access-switch" type="button" onClick={onBack}>Volver a ingresar</button>
    </form>
  );
}
