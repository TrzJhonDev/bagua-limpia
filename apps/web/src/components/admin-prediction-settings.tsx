"use client";

import { ArrowRight, BarChart3, Check, CheckCircle2, PowerOff, RefreshCw, Save, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Mode = "DISABLED" | "DESCRIPTIVE" | "PREDICTIVE";
type Status = {
  source: "database" | "environment";
  configuredMode: "disabled" | "descriptive" | "predictive";
  effectiveMode: "disabled" | "descriptive" | "predictive";
  available: boolean;
  institutionApproved: boolean;
  reason: string | null;
  changedAt: string | null;
  changedBy: string | null;
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const modeLabels = { disabled: "Desactivado", descriptive: "Descriptivo", predictive: "Predictivo" } as const;
const options: { value: Mode; title: string; help: string; Icon: LucideIcon }[] = [
  { value: "DISABLED", title: "Desactivado", help: "El módulo no se muestra. Reportes, mapas e indicadores siguen funcionando.", Icon: PowerOff },
  { value: "DESCRIPTIVE", title: "Descriptivo", help: "Solo muestra lo ocurrido por sector y semana, sin probabilidades.", Icon: BarChart3 },
  { value: "PREDICTIVE", title: "Predictivo", help: "Muestra el riesgo estimado por sector. Requiere una versión de modelo aprobada.", Icon: Sparkles },
];
const REASON_MAX = 500;

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible guardar el cambio.";
}

export function AdminPredictionSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [mode, setMode] = useState<Mode>("DISABLED");
  const [approved, setApproved] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`${apiUrl}/admin/features/prediction`, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as Status;
      setStatus(body);
      setMode(body.configuredMode.toUpperCase() as Mode);
      setApproved(body.institutionApproved);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "No fue posible consultar el estado.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (mode !== "DISABLED" && !approved) return setError("Para habilitar el módulo confirma que existe autorización institucional.");
    if (reason.trim().length < 10) return setError("Escribe el motivo del cambio (al menos 10 caracteres).");
    setSaving(true);
    try {
      const response = await fetch(`${apiUrl}/admin/features/prediction`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, institutionApproved: mode !== "DISABLED" && approved, reason: reason.trim() }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setStatus(await response.json() as Status);
      setReason("");
      setNotice("Cambio guardado y registrado en la auditoría.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible guardar el cambio.");
    } finally {
      setSaving(false);
    }
  }

  if (!status) {
    return error
      ? <p className="admin-map-note-warning" role="alert">{error} <button className="compact-button" type="button" onClick={() => void load()}><RefreshCw aria-hidden="true" size={14} /> Reintentar</button></p>
      : <p className="report-empty" role="status">Cargando estado…</p>;
  }

  return (
    <form className="pred-settings" onSubmit={submit}>
      <dl className="pred-settings-status">
        <div><dt>Estado actual</dt><dd><span className={`mode-badge mode-${status.effectiveMode}`}>{modeLabels[status.effectiveMode]}</span></dd></div>
        <div><dt>Origen</dt><dd>{status.source === "database" ? "Decisión de la administración" : "Variables de entorno de la API"}</dd></div>
        {status.changedAt ? <div><dt>Último cambio</dt><dd>{dateFormatter.format(new Date(status.changedAt))}{status.changedBy ? ` · ${status.changedBy}` : ""}</dd></div> : null}
        {status.reason ? <div><dt>Motivo</dt><dd>{status.reason}</dd></div> : null}
      </dl>

      <fieldset className="pred-settings-modes">
        <legend>Modo del módulo</legend>
        <div className="pred-mode-grid">
          {options.map(({ value, title, help, Icon }) => (
            <label key={value} data-mode={value} className={mode === value ? "pred-mode is-selected" : "pred-mode"}>
              <input className="pred-mode-input" type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
              <span className="pred-mode-icon" aria-hidden="true"><Icon size={20} /></span>
              <span className="pred-mode-check" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
              <span className="pred-mode-text"><strong>{title}</strong><small>{help}</small></span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode !== "DISABLED" ? (
        <label className={approved ? "pred-consent is-checked" : "pred-consent"}>
          <input className="pred-consent-input" type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} />
          <span className="pred-consent-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
          <span className="pred-consent-text">
            <strong>Autorización institucional</strong>
            <span>Confirmo que existe autorización institucional para habilitar este módulo. Mientras los datos sean sintéticos, el módulo solo sirve para demostración.</span>
          </span>
        </label>
      ) : null}

      <label className="pred-settings-reason">
        <span>Motivo del cambio <small>{reason.length}/{REASON_MAX}</small></span>
        <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={REASON_MAX} placeholder="Ej.: Demostración del proyecto con datos sintéticos." />
      </label>

      {error ? <p className="admin-map-note-warning" role="alert">{error}</p> : null}
      {notice ? <p className="pred-notice" role="status"><CheckCircle2 aria-hidden="true" size={16} /> {notice}</p> : null}

      <div className="pred-settings-actions">
        <button className="button primary compact-button" type="submit" disabled={saving}><Save aria-hidden="true" size={16} /> {saving ? "Guardando…" : "Guardar cambio"}</button>
        {status.available ? <Link className="button secondary compact-button" href="/admin/prediccion">Ir a Predicción <ArrowRight aria-hidden="true" size={16} /></Link> : null}
      </div>
    </form>
  );
}
