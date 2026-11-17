"use client";

import { ArrowRight } from "lucide-react";
import { FormEvent, useRef, useState } from "react";
import { loginError } from "./citizen-account-state";
import { CitizenPinRecoveryForm } from "./citizen-pin-recovery-form";
import { CitizenRegistrationForm } from "./citizen-registration-form";

type Mode = "login" | "register" | "recover";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

function LoginForm({ onNeedAccount, onForgotPin }: { onNeedAccount: () => void; onForgotPin: () => void }) {
  const dniInput = useRef<HTMLInputElement>(null);
  const [dni, setDni] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = loginError(dni, pin);
    if (problem) {
      setError(problem);
      requestAnimationFrame(() => dniInput.current?.focus());
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`${apiUrl}/auth/citizen/session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni, pin }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible ingresar.");
      window.location.replace("/ciudadano/inicio");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible ingresar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="access-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={pending}>
      <label htmlFor="citizen-dni">DNI</label>
      <input ref={dniInput} id="citizen-dni" name="dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} placeholder="8 dígitos" disabled={pending} />
      <label htmlFor="citizen-pin">PIN</label>
      <input id="citizen-pin" name="pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} aria-describedby={error ? "citizen-login-error" : "citizen-pin-help"} placeholder="6 números" disabled={pending} />
      <span id="citizen-pin-help" className="field-help">El PIN de 6 números que elegiste al crear tu cuenta.</span>
      {error ? <span id="citizen-login-error" className="field-error" role="alert">{error}</span> : null}
      <button className="button primary full" type="submit" disabled={pending}>{pending ? "Ingresando…" : "Ingresar"} <ArrowRight size={19} aria-hidden="true" /></button>
      <button className="text-link access-switch" type="button" onClick={onForgotPin}>¿Olvidaste tu PIN?</button>
      <button className="text-link access-switch" type="button" onClick={onNeedAccount}>¿Primera vez? Crea tu cuenta</button>
    </form>
  );
}

export function CitizenAccessForm() {
  const [mode, setMode] = useState<Mode>("login");

  return (
    <div className="citizen-access">
      <div className="access-tabs" role="tablist" aria-label="Acceso ciudadano">
        <button type="button" role="tab" id="access-tab-login" aria-selected={mode !== "register"} aria-controls="access-panel" className={mode !== "register" ? "is-active" : ""} onClick={() => setMode("login")}>Ingresar</button>
        <button type="button" role="tab" id="access-tab-register" aria-selected={mode === "register"} aria-controls="access-panel" className={mode === "register" ? "is-active" : ""} onClick={() => setMode("register")}>Crear cuenta</button>
      </div>
      <div id="access-panel" role="tabpanel" aria-labelledby={mode === "register" ? "access-tab-register" : "access-tab-login"}>
        {mode === "login" ? <LoginForm onNeedAccount={() => setMode("register")} onForgotPin={() => setMode("recover")} /> : null}
        {mode === "register" ? <CitizenRegistrationForm onHaveAccount={() => setMode("login")} /> : null}
        {mode === "recover" ? <CitizenPinRecoveryForm onBack={() => setMode("login")} /> : null}
      </div>
    </div>
  );
}
