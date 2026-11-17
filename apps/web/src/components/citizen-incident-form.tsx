"use client";

import Link from "next/link";
import { Camera, CheckCircle2, FlaskConical, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { CitizenLocationPicker } from "./citizen-location-picker";
import { beginIncidentSubmission, createIncidentSubmissionState, finishIncidentSubmission } from "./incident-submission-state";
import type { IncidentLocation, LocationSelection, LocationSource } from "./location-selection-state";

const permittedPhotoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxPhotoBytes = 5 * 1024 * 1024;

type IncidentCategory = {
  id: string;
  name: string;
};

type FormErrors = {
  category?: string;
  description?: string;
  location?: string;
};

type LocalPhoto = {
  id: string;
  name: string;
  previewUrl: string;
  file: File;
};

export function CitizenIncidentForm() {
  const [categories, setCategories] = useState<IncidentCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [location, setLocation] = useState<IncidentLocation | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource | null>(null);
  const [localSandboxAvailable, setLocalSandboxAvailable] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [needsTerms, setNeedsTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [photoError, setPhotoError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [submitted, setSubmitted] = useState<{ code: string; synthetic: boolean } | null>(null);
  const confirmation = useRef<HTMLElement>(null);
  const categoryInput = useRef<HTMLSelectElement>(null);
  const descriptionInput = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const previewUrls = useRef(new Set<string>());
  const submissionState = useRef(createIncidentSubmissionState());

  useEffect(() => {
    const controller = new AbortController();

    async function loadCategories() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
        const response = await fetch(`${apiUrl}/citizen/incidents/categories`, {
          credentials: "include",
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => ({}))) as {
          categories?: IncidentCategory[];
          message?: string;
        };
        if (!response.ok) throw new Error(body.message ?? "No fue posible cargar las categorías.");
        setCategories(body.categories ?? []);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setCategoriesError(cause instanceof Error ? cause.message : "No fue posible cargar las categorías.");
        }
      } finally {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      }
    }

    async function loadLocalSandboxAvailability() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
        const response = await fetch(`${apiUrl}/citizen/incidents/local-sandbox`, {
          credentials: "include",
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => ({}))) as {
          localSandboxAvailable?: boolean;
          requiresIdentityVerification?: boolean;
          requiresTermsAcceptance?: boolean;
        };
        setLocalSandboxAvailable(response.ok && body.localSandboxAvailable === true);
        setNeedsVerification(response.ok && body.requiresIdentityVerification === true);
        setNeedsTerms(response.ok && body.requiresTermsAcceptance === true);
      } catch {
        if (!controller.signal.aborted) setLocalSandboxAvailable(false);
      }
    }

    void loadCategories();
    void loadLocalSandboxAvailability();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (submitted) confirmation.current?.focus();
  }, [submitted]);

  useEffect(
    () => () => {
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  function clearFieldError(field: keyof FormErrors) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormMessage("");
  }

  function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const file = files.item(0);
    if (!file) return;
    if (files.length > 1) {
      setPhotoError("Solo puedes adjuntar una fotografía por incidencia.");
      return;
    }
    if (!permittedPhotoTypes.has(file.type)) {
      setPhotoError("La fotografía debe ser JPG, PNG o WEBP.");
      return;
    }
    if (file.size > maxPhotoBytes) {
      setPhotoError("La fotografía no puede superar los 5 MB.");
      return;
    }
    photos.forEach((photo) => {
      URL.revokeObjectURL(photo.previewUrl);
      previewUrls.current.delete(photo.previewUrl);
    });
    const previewUrl = URL.createObjectURL(file);
    previewUrls.current.add(previewUrl);
    setPhotos([{ id: `${file.name}-${file.lastModified}-${previewUrl}`, name: file.name, previewUrl, file }]);
    setPhotoError("");
    setFormMessage("");
    if (photoInput.current) photoInput.current.value = "";
  }

  function removePhoto(id: string) {
    setPhotos((current) => {
      const photo = current.find((item) => item.id === id);
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
        previewUrls.current.delete(photo.previewUrl);
      }
      return current.filter((item) => item.id !== id);
    });
  }

  function updateLocation(next: LocationSelection) {
    setFormMessage("");
    setErrors((current) => ({ ...current, location: undefined }));
    setLocation(next.location);
    setLocationSource(next.source);
    setReference(next.reference);
  }

  async function submitIncident(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    if (!category) nextErrors.category = "Selecciona el tipo de incidencia.";
    if (!description.trim()) nextErrors.description = "Describe brevemente el problema para continuar.";
    else if (description.trim().length < 10) nextErrors.description = "Describe el problema con al menos 10 caracteres para que el equipo pueda entenderlo.";
    if (!location) nextErrors.location = "Selecciona una ubicación dentro de Bagua Chica para continuar.";

    setErrors(nextErrors);
    setFormMessage("");

    if (nextErrors.category) {
      requestAnimationFrame(() => categoryInput.current?.focus());
      return;
    }
    if (nextErrors.description) {
      requestAnimationFrame(() => descriptionInput.current?.focus());
      return;
    }
    if (nextErrors.location || !location) return;

    const payload = {
      categoryId: category,
      description: description.trim(),
      addressReference: reference.trim() || undefined,
      location,
      ...(photos[0] ? { photo: { name: photos[0].file.name, size: photos[0].file.size, type: photos[0].file.type, lastModified: photos[0].file.lastModified } } : {}),
    };
    const attempt = beginIncidentSubmission(submissionState.current, payload, () => crypto.randomUUID());
    if (!attempt.accepted || !attempt.key) return;

    submissionState.current = attempt.state;
    setSubmitting(true);
    let confirmed = false;
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
      const formData = new FormData();
      formData.set("categoryId", payload.categoryId);
      formData.set("description", payload.description);
      if (payload.addressReference) formData.set("addressReference", payload.addressReference);
      formData.set("location", JSON.stringify(payload.location));
      if (photos[0]) formData.set("photo", photos[0].file, photos[0].file.name);
      const response = await fetch(`${apiUrl}/citizen/incidents`, {
        method: "POST",
        credentials: "include",
        headers: {
          "idempotency-key": attempt.key,
        },
        body: formData,
      });
      const body = (await response.json().catch(() => ({}))) as {
        incident?: { code: string; localSandbox: boolean; synthetic?: boolean };
        message?: string | string[];
      };
      if (!response.ok || !body.incident) {
        throw new Error(Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible guardar la incidencia de prueba.");
      }

      confirmed = true;
      setFormMessage("");
      setSubmitted({ code: body.incident.code, synthetic: body.incident.synthetic !== false });
      setCategory("");
      setDescription("");
      setReference("");
      setLocation(null);
      setLocationSource(null);
      setPhotos((current) => {
        current.forEach((photo) => {
          URL.revokeObjectURL(photo.previewUrl);
          previewUrls.current.delete(photo.previewUrl);
        });
        return [];
      });
    } catch (cause) {
      setFormMessage(cause instanceof Error ? cause.message : "No fue posible guardar la incidencia de prueba.");
    } finally {
      submissionState.current = finishIncidentSubmission(submissionState.current, confirmed);
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <section className="report-form submit-success" ref={confirmation} tabIndex={-1} aria-labelledby="incident-success-title">
        <CheckCircle2 className="submit-success-icon" size={44} aria-hidden="true" />
        <h2 id="incident-success-title">{submitted.synthetic ? "Prueba guardada" : "¡Incidencia registrada!"}</h2>
        <p>Código de seguimiento</p>
        <code className="submit-success-code">{submitted.code}</code>
        {submitted.synthetic ? (
          <p className="identity-simulated" role="note">
            <FlaskConical size={16} aria-hidden="true" />
            <span>Se guardó solo en la base local de pruebas. <strong>No fue enviada al municipio.</strong></span>
          </p>
        ) : (
          <p>Guarda este código: con él puedes consultar cada avance de la atención.</p>
        )}
        <div className="submit-success-actions">
          <Link className="button primary" href={`/ciudadano/reportes/${encodeURIComponent(submitted.code)}`}>Ver mi reporte</Link>
          <button className="button secondary" type="button" onClick={() => setSubmitted(null)}>Registrar otra incidencia</button>
        </div>
      </section>
    );
  }

  return (
    <form className="report-form" noValidate onSubmit={(event) => void submitIncident(event)} aria-describedby="incident-form-status">
      {needsTerms ? (
        <p className="identity-simulated" role="note">
          <span>Los términos y el aviso de privacidad cambiaron. Para registrar incidencias, <Link className="text-link" href="/ciudadano/terminos">léelos y acéptalos</Link>.</span>
        </p>
      ) : null}
      {needsVerification ? (
        <p className="identity-simulated" role="note">
          <span>Para registrar incidencias primero debes <Link className="text-link" href="/ciudadano/identidad">validar tu DNI</Link>.</span>
        </p>
      ) : null}
      <div className="required-legend">
        <span aria-hidden="true">*</span> Campos obligatorios
      </div>

      <label htmlFor="incident-category">
        <span className="field-label">
          Tipo de incidencia{" "}
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </span>
        <select
          ref={categoryInput}
          id="incident-category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            clearFieldError("category");
          }}
          aria-invalid={Boolean(errors.category)}
          aria-describedby={errors.category ? "incident-category-error" : categoriesError ? "incident-categories-error" : undefined}
          disabled={categoriesLoading || Boolean(categoriesError)}
        >
          <option value="" disabled>
            {categoriesLoading ? "Cargando categorías…" : "Selecciona una categoría"}
          </option>
          {categories.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {categoriesError ? (
        <span id="incident-categories-error" className="field-error" role="alert">
          {categoriesError}
        </span>
      ) : null}
      {errors.category ? (
        <span id="incident-category-error" className="field-error" role="alert">
          {errors.category}
        </span>
      ) : null}

      <label htmlFor="incident-description">
        <span className="field-label">
          Describe el problema{" "}
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </span>
        <textarea
          ref={descriptionInput}
          id="incident-description"
          rows={5}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            clearFieldError("description");
          }}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? "incident-description-error" : "incident-description-help"}
          placeholder="Cuéntanos qué ocurre y agrega una referencia fácil de reconocer."
        />
      </label>
      <span id="incident-description-help" className="field-help">
        No incluyas datos personales de otras personas.
      </span>
      {errors.description ? (
        <span id="incident-description-error" className="field-error" role="alert">
          {errors.description}
        </span>
      ) : null}

      <label htmlFor="incident-reference">
        <span className="field-label">
          Referencia del lugar <span className="optional-label">Opcional</span>
        </span>
        <input
          id="incident-reference"
          value={reference}
          onChange={(event) => {
            setReference(event.target.value);
            setFormMessage("");
          }}
          placeholder="Ejemplo: frente al mercado o cerca de la plaza"
        />
      </label>

      <section className="photo-section" aria-labelledby="photos-heading">
        <div className="photo-section-heading">
          <div>
            <h2 id="photos-heading">Fotografías</h2>
            <p>Opcional. Puedes adjuntar una fotografía que ayude a identificar la incidencia.</p>
          </div>
          <span className="photo-type-note">JPG, PNG o WEBP</span>
        </div>
        <input
          ref={photoInput}
          className="sr-only"
          id="incident-photos"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => addPhotos(event.target.files)}
          aria-describedby="incident-photo-help"
        />
        <div className="upload-box">
          <Camera aria-hidden="true" />
          <div>
            <strong>Añadir fotografía</strong>
            <span id="incident-photo-help">Una imagen JPG, PNG o WEBP de hasta 5 MB.</span>
          </div>
          <button className="small-button" type="button" onClick={() => photoInput.current?.click()}>
            Seleccionar
          </button>
        </div>
        {photoError ? (
          <p className="field-error" role="alert">
            {photoError}
          </p>
        ) : null}
        <p className="selection-status" aria-live="polite">
          {photos.length ? "1 fotografía seleccionada." : "No has seleccionado una fotografía."}
        </p>
        {photos.length ? (
          <ul className="photo-preview-list" aria-label="Fotografías seleccionadas">
            {photos.map((photo) => (
              <li className="photo-preview" key={photo.id}>
                <img src={photo.previewUrl} alt={`Vista previa de ${photo.name}`} />
                <div>
                  <span title={photo.name}>{photo.name}</span>
                  <button className="photo-remove" type="button" onClick={() => removePhoto(photo.id)}>
                    <Trash2 size={16} aria-hidden="true" />
                    Retirar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <CitizenLocationPicker
        selection={location && locationSource ? { location, reference, source: locationSource } : null}
        localSandboxAvailable={localSandboxAvailable}
        disabled={submitting}
        formError={errors.location}
        onChange={updateLocation}
        onClear={() => {
          setLocation(null);
          setLocationSource(null);
          setReference("");
          setErrors((current) => ({ ...current, location: undefined }));
        }}
      />

      <button className="button primary full" type="submit" disabled={submitting}>
        {submitting ? "Guardando prueba local…" : "Registrar prueba local"}
      </button>
      <p id="incident-form-status" className="form-feedback" role="status" aria-live="polite">
        {formMessage ||
          "Este formulario solo guardará datos cuando la API esté configurada explícitamente en modo local de pruebas."}
      </p>
    </form>
  );
}
