"use client";

import { ArrowRight } from "lucide-react";
import { FormEvent, useRef, useState } from "react";

export function CitizenAccessForm() {
  const dniInput = useRef<HTMLInputElement>(null);
  const [dni, setDni] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(dni)) {
      setError("Ingresa un DNI válido de 8 dígitos.");
      requestAnimationFrame(() => dniInput.current?.focus());
      return;
    }
    setError("");
    setPending(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
      const response = await fetch(`${apiUrl}/auth/citizen/session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "No fue posible iniciar el acceso ciudadano.");
      window.location.replace("/ciudadano/inicio");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible iniciar el acceso ciudadano.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="access-form" onSubmit={submit} noValidate aria-busy={pending}>
      <label htmlFor="citizen-dni">DNI</label>
      <input ref={dniInput} id="citizen-dni" name="dni" inputMode="numeric" autoComplete="off" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} aria-describedby={error ? "citizen-dni-error" : "citizen-dni-help"} placeholder="8 dígitos" />
      <span id="citizen-dni-help" className="field-help">Solo números, sin espacios.</span>
      {error && <span id="citizen-dni-error" className="field-error" role="alert">{error}</span>}
      <button className="button primary full" type="submit" disabled={pending}>{pending ? "Ingresando…" : "Continuar"} <ArrowRight size={19} aria-hidden="true" /></button>
    </form>
  );
}
