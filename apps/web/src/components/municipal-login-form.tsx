"use client";

import { LogIn } from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function MunicipalLoginForm() {
  const router = useRouter();
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(dni) || password.length < 6) { setError("Revisa el DNI y la contraseña (mínimo 6 caracteres)."); return; }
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
      router.push("/admin");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible iniciar sesión.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="lookup-form" onSubmit={submit} noValidate>
      <label htmlFor="staff-dni">DNI del personal<input id="staff-dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" /></label>
      <label htmlFor="staff-password">Contraseña<input id="staff-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Tu contraseña" /></label>
      {error && <span className="field-error" role="alert">{error}</span>}
      <button className="button primary full" type="submit" disabled={pending}><LogIn size={19} /> {pending ? "Verificando…" : "Ingresar al panel"}</button>
    </form>
  );
}
