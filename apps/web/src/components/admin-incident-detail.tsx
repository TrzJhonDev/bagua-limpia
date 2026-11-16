"use client";

import { AlertCircle, ArrowLeft, CheckCircle2, Clock3, LockKeyhole, MapPinned, RefreshCw } from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import { ProtectedIncidentPhoto } from "./protected-incident-photo";
import { AdminIncidentNextStep } from "./admin-incident-next-step";
import { restrictMapToServiceArea, toLatLngBounds, type ServiceAreaBounds } from "./map-service-area";
import {
  AdminAssignmentPanel,
  AdminInterventionsPanel,
  type AssignmentHistoryEntry,
  type IncidentAssignment,
  type IncidentIntervention,
} from "./admin-incident-operations";
import { MIN_REJECTION_REASON_LENGTH, statusChangeBlocker, type ClosureRequirements } from "./incident-operations-state";

type IncidentStatus = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED" | "REJECTED" | "REOPENED";
type HistoryEvent = {
  id: string;
  previousStatus: IncidentStatus | null;
  status: IncidentStatus;
  observation: string | null;
  audience: "PUBLIC" | "INTERNAL";
  changedAt: string;
  worker: { fullName: string; role: string } | null;
};
type AdminIncident = {
  code: string;
  category: { id: string; name: string };
  sector: string | null;
  description: string;
  status: IncidentStatus;
  location: {
    latitude: number;
    longitude: number;
    reference: string | null;
    synthetic: boolean;
    mappable: boolean;
    resolvedAddress: { displayName: string; street: string | null; houseNumber: string | null; neighborhood: string | null } | null;
  };
  map: { tileUrl: string; attribution: string; maxZoom: number };
  serviceArea?: { bounds: ServiceAreaBounds };
  createdAt: string;
  updatedAt: string;
  allowedTransitions: IncidentStatus[];
  history: HistoryEvent[];
  photo: { available: boolean };
  assignment: IncidentAssignment | null;
  assignmentHistory: AssignmentHistoryEntry[];
  interventions: IncidentIntervention[];
  requirements: ClosureRequirements;
  source: "CITIZEN" | "STAFF_PHONE" | "STAFF_FIELD" | "STAFF_COUNTER";
  reportedBy: string | null;
  pendingConfirmation: boolean;
  returnedToOperator: { at: string; note: string | null } | null;
};

const sourceLabels: Record<AdminIncident["source"], string> = {
  CITIZEN: "Portal ciudadano",
  STAFF_PHONE: "Llamada telefónica",
  STAFF_FIELD: "Detectada en campo",
  STAFF_COUNTER: "Atención en ventanilla",
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const statusLabels: Record<IncidentStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });

async function responseMessage(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible completar la operación.";
}

function AdminIncidentLocationMap({ incident }: { incident: AdminIncident }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);

  useEffect(() => {
    let cancelled = false;
    let releaseRestriction: (() => void) | null = null;
    void import("leaflet").then((L) => {
      if (cancelled || !container.current || map.current) return;
      const position: [number, number] = [incident.location.latitude, incident.location.longitude];
      const bounds = incident.serviceArea ? toLatLngBounds(L, incident.serviceArea.bounds) : undefined;
      const instance = L.map(container.current, { zoomControl: true, dragging: true, minZoom: 13, ...(bounds ? { maxBounds: bounds, maxBoundsViscosity: 1 } : {}) }).setView(position, 17);
      if (bounds) releaseRestriction = restrictMapToServiceArea(instance, bounds);
      L.tileLayer(incident.map.tileUrl, {
        attribution: incident.map.attribution,
        maxZoom: incident.map.maxZoom,
        noWrap: true,
        ...(bounds ? { bounds } : {}),
      }).addTo(instance);
      const icon = L.divIcon({
        className: "bagua-map-marker",
        html: '<img class="bagua-map-marker-image" src="/images/pin-camion.png" alt="" aria-hidden="true" />',
        iconSize: [76, 38],
        iconAnchor: [38, 37],
      });
      L.marker(position, { icon, title: "Ubicación registrada", interactive: false }).addTo(instance);
      map.current = instance;
    });
    return () => {
      cancelled = true;
      releaseRestriction?.();
      map.current?.remove();
      map.current = null;
    };
  }, [incident]);

  return <div className="admin-incident-map" ref={container} aria-label="Mapa de la ubicación registrada" />;
}

export function AdminIncidentDetail({ code, canChangeStatus, currentWorkerId }: { code: string; canChangeStatus: boolean; currentWorkerId: string }) {
  const [incident, setIncident] = useState<AdminIncident | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [nextStatus, setNextStatus] = useState("");
  const [publicObservation, setPublicObservation] = useState("");
  const [internalObservation, setInternalObservation] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/incidents/${encodeURIComponent(code)}`, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(await responseMessage(response));
      const body = await response.json() as { incident: AdminIncident };
      setIncident(body.incident);
      setNextStatus(body.incident.allowedTransitions[0] ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible consultar la incidencia.");
    } finally {
      setLoading(false);
    }
  }, [attempt, code]);

  useEffect(() => { void load(); }, [load]);

  async function updateStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nextStatus) return;
    setPending(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`${apiUrl}/admin/incidents/${encodeURIComponent(code)}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          publicObservation,
          internalObservation: internalObservation || undefined,
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const body = await response.json() as { incident: AdminIncident };
      setIncident(body.incident);
      setNextStatus(body.incident.allowedTransitions[0] ?? "");
      setPublicObservation("");
      setInternalObservation("");
      setSuccess("Estado actualizado. El seguimiento ciudadano ya refleja el evento público.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible actualizar el estado.");
    } finally {
      setPending(false);
    }
  }

  function applyOperationUpdate(updated: AdminIncident) {
    setIncident(updated);
    setNextStatus(updated.allowedTransitions[0] ?? "");
  }

  if (loading) return <p className="dashboard-empty-copy" role="status">Cargando detalle de la incidencia…</p>;
  if (!incident) {
    return (
      <div className="empty-results dashboard-error" role="alert">
        <AlertCircle size={24} aria-hidden="true" /><h2>No se pudo abrir la incidencia</h2><p>{error}</p>
        <div className="route-state-actions">
          <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
          <Link className="button secondary compact-button" href="/admin/incidencias">Volver a la bandeja</Link>
        </div>
      </div>
    );
  }

  const blocker = statusChangeBlocker(nextStatus, incident.requirements);
  const rejecting = nextStatus === "REJECTED";

  return (
    <div className="admin-incident-detail">
      <Link className="text-link" href="/admin/incidencias"><ArrowLeft size={17} aria-hidden="true" /> Volver a incidencias</Link>

      <AdminIncidentNextStep incident={incident} canManage={canChangeStatus} currentWorkerId={currentWorkerId} onUpdated={applyOperationUpdate} />

      <section className="admin-incident-summary" aria-labelledby="admin-incident-code">
        <div className="citizen-report-detail-heading">
          <div><span>Código público</span><h2 id="admin-incident-code">{incident.code}</h2></div>
          <span className={`status-badge status-${incident.status.toLowerCase()}`}>{statusLabels[incident.status]}</span>
        </div>
        <dl className="admin-incident-meta">
          <div><dt>Categoría</dt><dd>{incident.category.name}</dd></div>
          <div><dt>Sector</dt><dd>{incident.sector ?? "No asignado"}</dd></div>
          <div><dt>Registrada</dt><dd>{dateFormatter.format(new Date(incident.createdAt))}</dd></div>
          <div><dt>Actualizada</dt><dd>{dateFormatter.format(new Date(incident.updatedAt))}</dd></div>
          <div><dt>Canal</dt><dd>{sourceLabels[incident.source] ?? incident.source}{incident.reportedBy ? ` · registró ${incident.reportedBy}` : ""}</dd></div>
        </dl>
        <div className="citizen-report-description"><h3>Descripción</h3><p>{incident.description}</p></div>
        <div className="admin-incident-location">
          <MapPinned aria-hidden="true" />
          <div><h3>Ubicación registrada</h3>
            {incident.location.synthetic ? <span className="synthetic-location-badge">Registro sintético de prueba</span> : null}
            {incident.location.reference || incident.location.resolvedAddress?.displayName ? (
              <p><strong>Dirección o referencia:</strong> {incident.location.reference ?? incident.location.resolvedAddress?.displayName}</p>
            ) : (
              <p>Ubicación sin dirección legible disponible.</p>
            )}
            {incident.location.resolvedAddress?.street ? <p><strong>Vía:</strong> {incident.location.resolvedAddress.street}{incident.location.resolvedAddress.houseNumber ? ` ${incident.location.resolvedAddress.houseNumber}` : ""}</p> : null}
            {incident.location.resolvedAddress?.neighborhood ? <p><strong>Barrio o sector geográfico:</strong> {incident.location.resolvedAddress.neighborhood}</p> : null}
            {incident.location.mappable ? (
              <small>Coordenadas: {incident.location.latitude.toFixed(6)}, {incident.location.longitude.toFixed(6)}</small>
            ) : (
              <small>Coordenadas sintéticas: {incident.location.latitude}, {incident.location.longitude}. No representan un punto real.</small>
            )}
          </div>
        </div>
        {incident.location.mappable ? <AdminIncidentLocationMap incident={incident} /> : null}
      </section>

      {incident.photo.available ? (
        <section className="incident-photo-panel" aria-labelledby="admin-incident-photo-heading">
          <h2 id="admin-incident-photo-heading">Fotografía de la incidencia</h2>
          <ProtectedIncidentPhoto endpoint={`${apiUrl}/admin/incidents/${encodeURIComponent(incident.code)}/photo`} alt={`Fotografía adjunta a la incidencia ${incident.code}`} />
        </section>
      ) : null}

      <AdminAssignmentPanel incident={incident} canManage={canChangeStatus} onUpdated={applyOperationUpdate} />
      <AdminInterventionsPanel incident={incident} canManage={canChangeStatus} currentWorkerId={currentWorkerId} onUpdated={applyOperationUpdate} />

      <section className="admin-status-panel" aria-labelledby="change-status-heading">
        <div><p className="kicker">Flujo municipal</p><h2 id="change-status-heading">Cambiar estado</h2></div>
        {!canChangeStatus ? (
          <div className="pending-notice"><LockKeyhole aria-hidden="true" /><div><strong>Consulta de solo lectura</strong><p>Solo supervisores y administradores pueden cambiar el estado.</p></div></div>
        ) : incident.allowedTransitions.length === 0 ? (
          <p className="dashboard-empty-copy">Este estado no tiene una transición posterior disponible.</p>
        ) : (
          <form className="admin-status-form" onSubmit={updateStatus}>
            <label htmlFor="incident-next-status"><span className="field-label">Nuevo estado</span>
              <select id="incident-next-status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} required>
                {incident.allowedTransitions.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
              </select>
            </label>
            <label htmlFor="incident-public-note"><span className="field-label">Actualización pública</span>
              <textarea id="incident-public-note" value={publicObservation} onChange={(event) => setPublicObservation(event.target.value)} minLength={3} maxLength={500} rows={3} required placeholder="Mensaje que verá el ciudadano en su cronología." />
            </label>
            <label htmlFor="incident-internal-note">
              <span className="field-label">{rejecting ? "Motivo del rechazo" : "Nota interna"} <span className="optional-label">{rejecting ? "Obligatorio, no se muestra al ciudadano" : "Opcional"}</span></span>
              <textarea id="incident-internal-note" value={internalObservation} onChange={(event) => setInternalObservation(event.target.value)} minLength={rejecting ? MIN_REJECTION_REASON_LENGTH : undefined} maxLength={1000} rows={3} required={rejecting} placeholder={rejecting ? "Ej.: el punto está en propiedad privada; corresponde al propietario." : "Información operativa que no se mostrará al ciudadano."} />
            </label>
            {blocker ? <p className="admin-map-note admin-map-note-warning status-blocker" role="note"><AlertCircle size={16} aria-hidden="true" /> {blocker}</p> : null}
            <button className="button primary compact-button" type="submit" disabled={pending || Boolean(blocker)}>{pending ? "Actualizando…" : "Registrar cambio"}</button>
          </form>
        )}
        <div className="category-feedback" aria-live="polite">
          {success ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{success}</p> : null}
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </div>
      </section>

      <section className="admin-incident-history" aria-labelledby="admin-history-heading">
        <div className="section-heading-row"><div><p className="kicker">Auditoría operativa</p><h2 id="admin-history-heading">Historial completo</h2></div></div>
        {incident.history.length ? <ol>{incident.history.map((event) => (
          <li key={event.id}>
            <Clock3 size={19} aria-hidden="true" />
            <div>
              <div className="admin-history-heading"><strong>{event.previousStatus ? `${statusLabels[event.previousStatus]} → ${statusLabels[event.status]}` : statusLabels[event.status]}</strong><span className={`history-audience ${event.audience.toLowerCase()}`}>{event.audience === "PUBLIC" ? "Público" : "Interno"}</span></div>
              <time dateTime={event.changedAt}>{dateFormatter.format(new Date(event.changedAt))}</time>
              {event.observation ? <p>{event.observation}</p> : null}
              {event.worker ? <small>Responsable: {event.worker.fullName} · {event.worker.role}</small> : null}
            </div>
          </li>
        ))}</ol> : <p className="dashboard-empty-copy">Todavía no hay eventos de seguimiento.</p>}
      </section>
    </div>
  );
}
