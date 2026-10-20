"use client";

import { RouteErrorState } from "../../components/route-error-state";

export default function CitizenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <RouteErrorState
      title="No pudimos cargar el recorrido ciudadano"
      description="Tu información no se ha enviado. Intenta nuevamente o vuelve al inicio."
      onRetry={reset}
      backHref="/"
      backLabel="Volver al inicio"
    />
  );
}
