"use client";

import { SecretInput } from "@/components/secret-input";
import { ArrowRight } from "lucide-react";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { loginError } from "./citizen-account-state";
import { CitizenPinRecoveryForm } from "./citizen-pin-recovery-form";
import { CitizenRegistrationForm } from "./citizen-registration-form";

type Mode = "login" | "register" | "recover";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

function LoginForm({ onForgotPin }: { onForgotPin: () => void }) {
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
      <SecretInput id="citizen-pin" name="pin" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} aria-describedby={error ? "citizen-login-error" : "citizen-pin-help"} placeholder="6 números" disabled={pending} />
      <span id="citizen-pin-help" className="field-help">El PIN de 6 números que elegiste al crear tu cuenta.</span>
      {error ? <span id="citizen-login-error" className="field-error" role="alert">{error}</span> : null}
      <button className="button primary full" type="submit" disabled={pending}>{pending ? "Ingresando…" : "Ingresar"} <ArrowRight size={19} aria-hidden="true" /></button>
      <button className="text-link access-switch" type="button" onClick={onForgotPin}>¿Olvidaste tu PIN?</button>
    </form>
  );
}

type TabMode = "login" | "register";

export function CitizenAccessForm() {
  const [mode, setMode] = useState<Mode>("login");
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<Record<TabMode, HTMLButtonElement | null>>({ login: null, register: null });
  const focusPanel = useRef(false);
  const selected: TabMode = mode === "register" ? "register" : "login";

  // Cuando el cambio lo pide un enlace del formulario (por ejemplo «¿Olvidaste tu PIN?»), el foco pasa al primer
  // campo del formulario nuevo para que el teclado y los lectores de pantalla no se queden en un botón que desapareció.
  useEffect(() => {
    if (!focusPanel.current) return;
    focusPanel.current = false;
    panel.current?.querySelector<HTMLElement>("input")?.focus();
  }, [mode]);

  function goTo(next: Mode) {
    focusPanel.current = true;
    setMode(next);
  }

  // Patrón de pestañas: flechas, Inicio y Fin cambian de pestaña y solo la activa entra en el orden del Tab.
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let next: TabMode | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") next = selected === "login" ? "register" : "login";
    else if (event.key === "Home") next = "login";
    else if (event.key === "End") next = "register";
    if (!next) return;
    event.preventDefault();
    setMode(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="citizen-access">
      <div className="access-tabs" role="tablist" aria-label="Acceso ciudadano">
        <button ref={(element) => { tabs.current.login = element; }} type="button" role="tab" id="access-tab-login" aria-selected={selected === "login"} aria-controls="access-panel" tabIndex={selected === "login" ? 0 : -1} className={selected === "login" ? "is-active" : ""} onClick={() => setMode("login")} onKeyDown={onTabKeyDown}>Ingresar</button>
        <button ref={(element) => { tabs.current.register = element; }} type="button" role="tab" id="access-tab-register" aria-selected={selected === "register"} aria-controls="access-panel" tabIndex={selected === "register" ? 0 : -1} className={selected === "register" ? "is-active" : ""} onClick={() => setMode("register")} onKeyDown={onTabKeyDown}>Crear cuenta</button>
      </div>
      <div ref={panel} id="access-panel" role="tabpanel" aria-labelledby={`access-tab-${selected}`}>
        {mode === "login" ? <LoginForm onForgotPin={() => goTo("recover")} /> : null}
        {mode === "register" ? <CitizenRegistrationForm onHaveAccount={() => goTo("login")} /> : null}
        {mode === "recover" ? <CitizenPinRecoveryForm onBack={() => goTo("login")} /> : null}
      </div>
    </div>
  );
}
