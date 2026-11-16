"use client";

import { Building2, Camera, CheckCircle2, MapPinned, PhoneCall, X } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { CitizenLocationPicker } from "./citizen-location-picker";
import type { IncidentLocation, LocationSelection, LocationSource } from "./location-selection-state";

type Source = "STAFF_PHONE" | "STAFF_FIELD" | "STAFF_COUNTER";
type Category = { id: string; name: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const permittedPhotoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxPhotoBytes = 5 * 1024 * 1024;

const sources: { value: Source; label: string; hint: string; icon: typeof PhoneCall }[] = [
  { value: "STAFF_PHONE", label: "Llamada telefónica", hint: "Un vecino llamó a la municipalidad.", icon: PhoneCall },
  { value: "STAFF_FIELD", label: "Detectada en campo", hint: "El personal la vio durante su recorrido.", icon: MapPinned },
  { value: "STAFF_COUNTER", label: "Atención en ventanilla", hint: "Un vecino se acercó a la municipalidad.", icon: Building2 },
];

export function AdminStaffIncidentForm() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [source, setSource] = useState<Source>("STAFF_PHONE");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [location, setLocation] = useState<IncidentLocation | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [assignToMe, setAssignToMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ code: string; synthetic: boolean } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const formTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/admin/incidents/categories`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { categories?: Category[]; message?: string };
        if (!response.ok) throw new Error(body.message ?? "No fue posible cargar las categorías.");
        setCategories(body.categories ?? []);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible cargar las categorías.");
      });
    return () => controller.abort();
  }, []);

  function choosePhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!permittedPhotoTypes.has(file.type)) {
      setError("La fotografía debe ser JPG, PNG o WEBP.");
      return;
    }
    if (file.size > maxPhotoBytes) {
      setError("La fotografía no puede superar los 5 MB.");
      return;
    }
    setError("");
    setPhoto(file);
  }

  function updateLocation(next: LocationSelection) {
    setError("");
    setLocation(next.location);
    setLocationSource(next.source);
    setReference(next.reference);
  }

  function resetForm() {
    setCategory("");
    setDescription("");
    setReference("");
    setLocation(null);
    setLocationSource(null);
    setPhoto(null);
    setAssignToMe(false);
    if (photoInput.current) photoInput.current.value = "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    if (!category) return setError("Elige el tipo de incidencia.");
    if (description.trim().length < 10) return setError("Describe la incidencia con al menos 10 caracteres.");
    if (!location) return setError("Marca la ubicación en el mapa o búscala por dirección.");

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.set("source", source);
      formData.set("categoryId", category);
      formData.set("description", description.trim());
      if (reference.trim()) formData.set("addressReference", reference.trim());
      formData.set("location", JSON.stringify(location));
      formData.set("assignToMe", String(assignToMe));
      if (photo) formData.set("photo", photo, photo.name);
      const response = await fetch(`${apiUrl}/admin/incidents`, { method: "POST", credentials: "include", body: formData });
      const body = await response.json().catch(() => ({})) as { incident?: { code: string; synthetic: boolean }; message?: string | string[] };
      if (!response.ok || !body.incident) {
        throw new Error(Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible registrar la incidencia.");
      }
      setCreated(body.incident);
      resetForm();
      formTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible registrar la incidencia.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="staff-incident" ref={formTop}>
      {created ? (
        <div className="staff-incident-created" role="status">
          <CheckCircle2 size={24} aria-hidden="true" />
          <div>
            <strong>Incidencia {created.code} registrada.</strong>
            <p>{created.synthetic ? "Entorno de desarrollo: quedó marcada como dato de prueba." : "Ya aparece en la bandeja y en el mapa municipal."}</p>
          </div>
          <div className="staff-incident-created-actions">
            <Link className="button primary compact-button" href={`/admin/incidencias/${encodeURIComponent(created.code)}`}>Ver incidencia</Link>
            <button className="button secondary compact-button" type="button" onClick={() => setCreated(null)}>Registrar otra</button>
          </div>
        </div>
      ) : null}

      <form className="report-form staff-incident-form" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset className="staff-source">
          <legend className="field-label">¿Cómo llegó la incidencia?</legend>
          <div className="staff-source-options">
            {sources.map((option) => {
              const Icon = option.icon;
              return (
                <label key={option.value} className={source === option.value ? "is-selected" : ""}>
                  <input type="radio" name="source" value={option.value} checked={source === option.value} onChange={() => setSource(option.value)} />
                  <Icon size={20} aria-hidden="true" />
                  <span><strong>{option.label}</strong><small>{option.hint}</small></span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <label htmlFor="staff-incident-category"><span className="field-label">Tipo de incidencia</span>
          <select id="staff-incident-category" value={category} onChange={(event) => setCategory(event.target.value)} required disabled={submitting}>
            <option value="">Elige una categoría</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>

        <label htmlFor="staff-incident-description"><span className="field-label">Descripción</span>
          <textarea id="staff-incident-description" value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={2000} rows={4} required disabled={submitting}
            placeholder={source === "STAFF_PHONE" ? "Lo que contó el vecino: qué hay, desde cuándo, cualquier detalle útil." : "Qué se observa: tipo de residuo, cantidad aproximada, riesgos."} />
          <small className="staff-role-hint">No escribas nombres, teléfonos ni DNI del vecino.</small>
        </label>

        <CitizenLocationPicker
          apiBasePath="/admin/incidents"
          selection={location && locationSource ? { location, reference, source: locationSource } : null}
          localSandboxAvailable={false}
          disabled={submitting}
          onChange={updateLocation}
          onClear={() => { setLocation(null); setLocationSource(null); setReference(""); }}
        />

        <label htmlFor="staff-incident-reference"><span className="field-label">Referencia <span className="optional-label">Opcional</span></span>
          <input id="staff-incident-reference" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={300} disabled={submitting} placeholder="Ej.: esquina del mercado, frente al colegio" />
        </label>

        <div className="staff-photo">
          <span className="field-label">Fotografía <span className="optional-label">Opcional</span></span>
          {photo ? (
            <div className="staff-photo-chosen">
              <Camera size={18} aria-hidden="true" /> <span>{photo.name}</span>
              <button type="button" className="small-button" onClick={() => { setPhoto(null); if (photoInput.current) photoInput.current.value = ""; }}>
                <X size={14} aria-hidden="true" /> Quitar
              </button>
            </div>
          ) : (
            <label className="upload-box staff-upload" htmlFor="staff-incident-photo">
              <Camera aria-hidden="true" />
              <div><strong>Añadir fotografía</strong><span>JPG, PNG o WEBP de hasta 5 MB.</span></div>
            </label>
          )}
          <input ref={photoInput} className="sr-only" id="staff-incident-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => choosePhoto(event.target.files)} disabled={submitting} />
        </div>

        <label className="staff-assign-me">
          <input type="checkbox" checked={assignToMe} onChange={(event) => setAssignToMe(event.target.checked)} disabled={submitting} />
          <span><strong>Asignármela</strong><small>Marca esta opción si tú mismo la vas a atender.</small></span>
        </label>

        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <button className="button primary full" type="submit" disabled={submitting}>{submitting ? "Registrando…" : "Registrar incidencia"}</button>
      </form>
    </div>
  );
}
