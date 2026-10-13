"use client";

import { LogIn } from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function MunicipalLoginForm() {
  const router = useRouter();
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(dni) || password.length < 6) { setError("Revisa el DNI y la contraseña (mínimo 6 caracteres)."); return; }
    setError("");
    router.push("/admin");
  }
  return (
    <form className="lookup-form" onSubmit={submit} noValidate>
      <label htmlFor="staff-dni">DNI del personal<input id="staff-dni" inputMode="numeric" autoComplete="username" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} placeholder="8 dígitos" /></label>
      <label htmlFor="staff-password">Contraseña<input id="staff-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Tu contraseña" /></label>
      {error && <span className="field-error" role="alert">{error}</span>}
      <button className="button primary full" type="submit"><LogIn size={19} /> Ingresar al panel</button>
    </form>
  );
}
