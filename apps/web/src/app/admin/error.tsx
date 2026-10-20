"use client";

import { RouteErrorState } from "../../components/route-error-state";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <RouteErrorState
      title="El panel administrativo no está disponible"
      description="La sesión puede continuar. Intenta cargar esta sección nuevamente."
      onRetry={reset}
      backHref="/admin/login"
      backLabel="Volver al acceso"
    />
  );
}
