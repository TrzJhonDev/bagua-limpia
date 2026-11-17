"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";

// Campo de PIN o contraseña con botón para mostrarlo u ocultarlo mientras se escribe.
export function SecretInput(props: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="secret-field">
      <input {...props} type={visible ? "text" : "password"} />
      <button className="secret-toggle" type="button" aria-label={visible ? "Ocultar" : "Mostrar"} aria-pressed={visible} onClick={() => setVisible((value) => !value)} disabled={props.disabled}>
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </span>
  );
}
