"use client";

import { ArrowRight } from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function CitizenAccessForm() {
  const router = useRouter();
  const [dni, setDni] = useState("");
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(dni)) { setError("Ingresa un DNI válido de 8 dígitos."); return; }
    setError("");
    router.push("/ciudadano/inicio");
  }
  return (
    <form className="access-form" onSubmit={submit} noValidate>
      <label htmlFor="citizen-dni">DNI</label>
      <input id="citizen-dni" name="dni" inputMode="numeric" autoComplete="off" maxLength={8} value={dni} onChange={(event) => setDni(event.target.value.replace(/\D/g, ""))} aria-describedby={error ? "citizen-dni-error" : "citizen-dni-help"} placeholder="8 dígitos" />
      <span id="citizen-dni-help" className="field-help">Solo números, sin espacios.</span>
      {error && <span id="citizen-dni-error" className="field-error" role="alert">{error}</span>}
      <button className="button primary full" type="submit">Continuar <ArrowRight size={19} /></button>
    </form>
  );
}
