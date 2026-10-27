"use client";

import { AlertCircle, Camera } from "lucide-react";
import { useEffect, useState } from "react";

type PhotoState =
  { kind: "loading" } | { kind: "ready"; url: string } | { kind: "error" };

export function ProtectedIncidentPhoto({
  endpoint,
  alt,
}: {
  endpoint: string;
  alt: string;
}) {
  const [state, setState] = useState<PhotoState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void fetch(endpoint, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("photo unavailable");
        objectUrl = URL.createObjectURL(await response.blob());
        setState({ kind: "ready", url: objectUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ kind: "error" });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint]);

  if (state.kind === "loading") {
    return (
      <div className="incident-photo-state" role="status">
        <Camera aria-hidden="true" /> Cargando fotografía…
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="incident-photo-state incident-photo-error" role="alert">
        <AlertCircle aria-hidden="true" /> La fotografía no está disponible.
      </div>
    );
  }
  return <img className="incident-evidence-photo" src={state.url} alt={alt} />;
}
