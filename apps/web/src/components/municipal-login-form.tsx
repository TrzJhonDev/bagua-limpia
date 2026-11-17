"use client";

import { SecretInput } from "@/components/secret-input";
import { LogIn } from "lucide-react";
import { FormEvent, useRef, useState } from "react";

export function MunicipalLoginForm() {
  const dniInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(dni) || password.length < 8) {
      setError("Revisa el DNI y la contraseña institucional.");
      requestAnimationFrame(() => (!/^\d{8}$/.test(dni) ? dniInput.current : passwordInput.current)?.focus());
      return;
    }
    setError("");
    setPending(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
      const response = await fetch(`${apiUrl}/auth/worker/session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, password }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "No fue posible iniciar sesión.");
      window.location.replace("/admin");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible iniciar sesión.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="lookup-form" onSubmit={submit} noValidate aria-busy={pending}>
      <label htmlFor="staff-dni">DNI del personal<input ref={dniInput} id="staff-dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} aria-describedby={error ? "staff-login-error" : undefined} placeholder="8 dígitos" /></label>
      <label htmlFor="staff-password">Contraseña<SecretInput ref={passwordInput} id="staff-password" autoComplete="current-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? "staff-login-error" : undefined} placeholder="Tu contraseña" /></label>
      {error && <span id="staff-login-error" className="field-error" role="alert">{error}</span>}
      <button className="button primary full" type="submit" disabled={pending}><LogIn size={19} aria-hidden="true" /> {pending ? "Verificando…" : "Ingresar al panel"}</button>
    </form>
  );
}
