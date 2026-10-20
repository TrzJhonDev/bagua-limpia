"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";

type RouteErrorStateProps = {
  title: string;
  description: string;
  onRetry: () => void;
  backHref: string;
  backLabel: string;
};

export function RouteErrorState({
  title,
  description,
  onRetry,
  backHref,
  backLabel
}: RouteErrorStateProps) {
  return (
    <main className="page-bg centered route-state-page">
      <section className="route-state-card" role="alert" aria-labelledby="route-error-title">
        <AlertTriangle className="route-error-icon" aria-hidden="true" />
        <p className="kicker">No pudimos mostrar esta sección</p>
        <h1 id="route-error-title">{title}</h1>
        <p>{description}</p>
        <div className="route-state-actions">
          <button className="button primary" type="button" onClick={onRetry}>
            <RefreshCw size={18} aria-hidden="true" />
            Intentar de nuevo
          </button>
          <Link className="button secondary" href={backHref}>
            {backLabel}
          </Link>
        </div>
      </section>
    </main>
  );
}
