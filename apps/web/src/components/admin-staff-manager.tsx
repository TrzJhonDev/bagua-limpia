"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, Copy, KeyRound, RefreshCw, Search, UserCheck, UserPlus, UserRoundCheck, UserRoundX, Users } from "lucide-react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { staffActions, staffStatusLabels, type StaffStatus } from "./staff-activation-state";

type WorkerRole = "OPERATOR" | "SUPERVISOR" | "ADMIN";
type StaffMember = {
  id: string;
  fullName: string;
  role: WorkerRole;
  active: boolean;
  status: StaffStatus;
  invitationExpiresAt: string | null;
  activeAssignments: number;
  createdAt: string;
};
type Preview = {
  existingWorker: { id: string; fullName: string } | null;
  person: { status: "FOUND"; fullName: string } | { status: "NOT_FOUND" | "UNAVAILABLE" | "SKIPPED" };
  provider: string;
};
type IssuedCode = { forName: string; code: string; expiresAt: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "America/Lima" });
const dateTimeFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const roleLabels: Record<WorkerRole, string> = { OPERATOR: "Operario", SUPERVISOR: "Supervisor", ADMIN: "Administrador" };
const roleDescriptions: Record<WorkerRole, string> = {
  OPERATOR: "Atiende y registra lo que tiene asignado.",
  SUPERVISOR: "Asigna responsables y confirma o devuelve trabajos.",
  ADMIN: "Además gestiona personal y categorías.",
};

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible completar la operación.";
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(`${apiUrl}/admin/workers${path}`, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<T>;
}

// Tarjeta con el código de activación: se muestra una sola vez y no se puede volver a consultar.
function ActivationCodeCard({ issued, onClose }: { issued: IssuedCode; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const card = useRef<HTMLElement>(null);

  useEffect(() => { card.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(issued.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="code-card" ref={card} aria-labelledby="code-card-heading">
      <h3 id="code-card-heading"><KeyRound size={20} aria-hidden="true" /> Código de activación para {issued.forName}</h3>
      <div className="code-card-value">
        <code aria-label={`Código ${issued.code.split("").join(" ")}`}>{issued.code}</code>
        <button className="button secondary compact-button" type="button" onClick={() => void copy()}>
          <Copy size={16} aria-hidden="true" /> {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <ol>
        <li>Entrégaselo a la persona <strong>en persona</strong> o por un canal que la municipalidad considere seguro.</li>
        <li>Debe entrar a <strong>/admin/activar</strong> con su DNI, este código y crear su propia contraseña.</li>
        <li>Vence el <strong>{dateTimeFormatter.format(new Date(issued.expiresAt))}</strong> y sirve una sola vez.</li>
      </ol>
      <p className="code-once">Se muestra solo ahora. Si lo pierdes, genera uno nuevo desde la lista.</p>
      <button className="button secondary compact-button" type="button" onClick={onClose}>Ya lo entregué</button>
    </section>
  );
}

export function AdminStaffManager({ currentWorkerId }: { currentWorkerId: string }) {
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedCode | null>(null);

  const [dni, setDni] = useState("");
  const [role, setRole] = useState<WorkerRole>("OPERATOR");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [manualName, setManualName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await fetch(`${apiUrl}/admin/workers`, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response));
      setStaff((await response.json() as { workers: StaffMember[] }).workers);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "No fue posible cargar el personal.");
      setStaff([]);
    }
  }, [attempt]);

  useEffect(() => { void load(); }, [load]);

  function resetInvite() {
    setDni("");
    setPreview(null);
    setManualName("");
    setConfirmed(false);
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setPreview(null);
    setConfirmed(false);
    if (!/^\d{8}$/.test(dni)) {
      setFeedback({ kind: "error", message: "Ingresa un DNI de 8 dígitos." });
      return;
    }
    setLookingUp(true);
    try {
      setPreview(await send<Preview>("/lookup", "POST", { dni }));
    } catch (cause) {
      setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "No fue posible consultar el DNI." });
    } finally {
      setLookingUp(false);
    }
  }

  async function invite() {
    if (!preview) return;
    setFeedback(null);
    setInviting(true);
    try {
      const validated = preview.person.status === "FOUND";
      const result = await send<{ worker: StaffMember; activationCode: string; expiresAt: string }>("", "POST", {
        dni,
        role,
        ...(validated ? {} : { fullName: manualName }),
      });
      setStaff((current) => [result.worker, ...(current ?? [])]);
      setIssued({ forName: result.worker.fullName, code: result.activationCode, expiresAt: result.expiresAt });
      resetInvite();
    } catch (cause) {
      setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "No fue posible generar la invitación." });
    } finally {
      setInviting(false);
    }
  }

  async function updateWorker(member: StaffMember, changes: { role?: WorkerRole; active?: boolean }, message: string) {
    setBusyId(member.id);
    setFeedback(null);
    try {
      const { worker } = await send<{ worker: StaffMember }>(`/${member.id}`, "PATCH", changes);
      setStaff((current) => current?.map((item) => item.id === worker.id ? worker : item) ?? [worker]);
      setFeedback({ kind: "success", message });
    } catch (cause) {
      setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "No fue posible actualizar la cuenta." });
    } finally {
      setBusyId(null);
    }
  }

  async function reissue(member: StaffMember) {
    setBusyId(member.id);
    setFeedback(null);
    try {
      const result = await send<{ activationCode: string; expiresAt: string }>(`/${member.id}/invitation`, "POST");
      setIssued({ forName: member.fullName, code: result.activationCode, expiresAt: result.expiresAt });
      setAttempt((value) => value + 1);
    } catch (cause) {
      setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "No fue posible generar el código." });
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = staff?.filter((member) => member.active).length ?? 0;
  const foundName = preview?.person.status === "FOUND" ? preview.person.fullName : null;
  const needsManualName = preview !== null && !preview.existingWorker && (preview.person.status === "UNAVAILABLE");
  const canInvite = Boolean(preview) && !preview?.existingWorker && confirmed && !inviting
    && (foundName !== null || (needsManualName && manualName.trim().length >= 3));

  return (
    <div className="admin-staff">
      <section className="admin-status-panel invite-panel" aria-labelledby="staff-create-heading">
        <div><p className="kicker">Nueva cuenta</p><h2 id="staff-create-heading"><UserPlus size={20} aria-hidden="true" /> Invitar a una persona</h2></div>
        <p className="admin-map-hint">Tú no defines su contraseña: le generas un código de activación y ella crea la suya.</p>

        <form className="invite-steps" onSubmit={(event) => void lookup(event)}>
          <label htmlFor="invite-dni"><span className="field-label">1. DNI</span>
            <input id="invite-dni" inputMode="numeric" autoComplete="off" maxLength={8} value={dni} onChange={(event) => { setDni(event.target.value.replace(/\D/g, "")); setPreview(null); setConfirmed(false); }} placeholder="8 dígitos" disabled={lookingUp || inviting} />
          </label>
          <label htmlFor="invite-role"><span className="field-label">Rol</span>
            <select id="invite-role" value={role} onChange={(event) => setRole(event.target.value as WorkerRole)} disabled={inviting}>
              {(Object.keys(roleLabels) as WorkerRole[]).map((value) => <option key={value} value={value}>{roleLabels[value]}</option>)}
            </select>
            <small className="staff-role-hint">{roleDescriptions[role]}</small>
          </label>
          <button className="button secondary compact-button" type="submit" disabled={lookingUp || inviting} style={{ alignSelf: "end" }}>
            <Search size={16} aria-hidden="true" /> {lookingUp ? "Consultando…" : "Consultar DNI"}
          </button>
        </form>

        {preview?.existingWorker ? (
          <p className="invite-warning" role="alert"><AlertTriangle size={16} aria-hidden="true" /> Ya existe una cuenta para ese DNI ({preview.existingWorker.fullName}). Usa «Nuevo código» en la lista si necesita volver a entrar.</p>
        ) : null}

        {preview && !preview.existingWorker && preview.person.status === "NOT_FOUND" ? (
          <p className="invite-warning" role="alert"><AlertTriangle size={16} aria-hidden="true" /> No se encontró ese DNI en el servicio de validación. Revisa el número.</p>
        ) : null}

        {foundName ? (
          <div className="invite-person" role="status">
            <UserCheck size={22} aria-hidden="true" />
            <div>
              <span className="field-label">2. Confirma que es la persona correcta</span>
              <strong>{foundName}</strong>
              <p>Nombre devuelto por el servicio de validación a partir del DNI.</p>
            </div>
          </div>
        ) : null}

        {needsManualName ? (
          <>
            <p className="invite-warning" role="note"><AlertTriangle size={16} aria-hidden="true" /> No se pudo validar el DNI ahora (servicio no disponible, sin proveedor o cuota agotada). Puedes continuar escribiendo el nombre completo, pero <strong>quedará registrado como no validado</strong>.</p>
            <label htmlFor="invite-name"><span className="field-label">Nombre completo (no validado)</span>
              <input id="invite-name" autoComplete="off" maxLength={160} value={manualName} onChange={(event) => setManualName(event.target.value)} disabled={inviting} />
            </label>
          </>
        ) : null}

        {preview && !preview.existingWorker && (foundName || needsManualName) ? (
          <>
            <label className="invite-confirm">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={inviting} />
              <span>Confirmo que ese DNI y ese nombre corresponden a la persona que se incorpora al servicio y que le entregaré el código en persona.</span>
            </label>
            <button className="button primary compact-button" type="button" disabled={!canInvite} onClick={() => void invite()} style={{ justifySelf: "start" }}>
              <KeyRound size={16} aria-hidden="true" /> {inviting ? "Generando…" : "3. Generar código de activación"}
            </button>
          </>
        ) : null}

        {preview && preview.provider !== "reniec-pide" && preview.provider !== "disabled" ? (
          <p className="admin-map-hint">Consulta de desarrollo ({preview.provider}): usa solo tu propio DNI o datos de prueba. Consultar el DNI de otras personas envía sus datos a un tercero.</p>
        ) : null}
      </section>

      {issued ? <ActivationCodeCard issued={issued} onClose={() => setIssued(null)} /> : null}

      <div className="category-feedback" aria-live="polite">
        {feedback?.kind === "success" ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{feedback.message}</p> : null}
        {feedback?.kind === "error" ? <p className="field-error" role="alert">{feedback.message}</p> : null}
      </div>

      <section aria-labelledby="staff-list-heading">
        <div className="section-heading-row">
          <div><p className="kicker">Equipo municipal</p><h2 id="staff-list-heading"><Users size={20} aria-hidden="true" /> Personal registrado</h2></div>
          <p className="result-count">{activeCount} activo{activeCount === 1 ? "" : "s"} de {staff?.length ?? 0}</p>
        </div>
        {staff === null ? <p className="dashboard-empty-copy" role="status">Cargando personal…</p> : null}
        {loadError ? (
          <div className="empty-results dashboard-error" role="alert">
            <AlertCircle size={24} aria-hidden="true" /><h2>No se pudo cargar el personal</h2><p>{loadError}</p>
            <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
          </div>
        ) : null}
        {staff && staff.length > 0 ? (
          <ul className="staff-list">
            {staff.map((member) => {
              const isSelf = member.id === currentWorkerId;
              const busy = busyId === member.id;
              const actions = staffActions(member.status, isSelf);
              return (
                <li key={member.id} className={member.status === "deactivated" ? "is-inactive" : ""}>
                  <div className="staff-identity">
                    <strong>{member.fullName}{isSelf ? <span className="staff-self"> (tú)</span> : null}</strong>
                    <small>
                      <span className={`staff-status staff-status-${member.status}`}>{staffStatusLabels[member.status]}</span>
                      {member.status === "invited" && member.invitationExpiresAt ? ` · el código vence el ${dateFormatter.format(new Date(member.invitationExpiresAt))}` : ""}
                      {` · desde ${dateFormatter.format(new Date(member.createdAt))} · ${member.activeAssignments} incidencia${member.activeAssignments === 1 ? "" : "s"} asignada${member.activeAssignments === 1 ? "" : "s"}`}
                    </small>
                  </div>
                  <label className="staff-role-select">
                    <span className="sr-only">Rol de {member.fullName}</span>
                    <select value={member.role} disabled={!actions.canChangeRole || busy} onChange={(event) => {
                      const next = event.target.value as WorkerRole;
                      void updateWorker(member, { role: next }, `${member.fullName} ahora es ${roleLabels[next].toLocaleLowerCase("es-PE")}.`);
                    }}>
                      {(Object.keys(roleLabels) as WorkerRole[]).map((value) => <option key={value} value={value}>{roleLabels[value]}</option>)}
                    </select>
                  </label>
                  <div className="staff-actions">
                    {actions.canIssueCode ? (
                      <button className="button secondary compact-button" type="button" disabled={busy} onClick={() => void reissue(member)}>
                        <KeyRound size={16} aria-hidden="true" /> Nuevo código
                      </button>
                    ) : null}
                    {actions.canDeactivate ? (
                      <button className="button secondary compact-button staff-deactivate" type="button" disabled={busy} onClick={() => void updateWorker(member, { active: false }, `Se desactivó la cuenta de ${member.fullName}, se cerraron sus sesiones y se anuló su código pendiente.`)}>
                        <UserRoundX size={16} aria-hidden="true" /> Desactivar
                      </button>
                    ) : null}
                    {actions.canReactivate ? (
                      <button className="button secondary compact-button" type="button" disabled={busy} onClick={() => void updateWorker(member, { active: true }, `Se reactivó la cuenta de ${member.fullName}.`)}>
                        <UserRoundCheck size={16} aria-hidden="true" /> Reactivar
                      </button>
                    ) : null}
                    {isSelf ? <small className="admin-map-hint">Tu propia cuenta no se puede modificar aquí.</small> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
