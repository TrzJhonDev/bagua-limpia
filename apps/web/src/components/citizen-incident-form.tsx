"use client";

import { Camera, MapPinned, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";

const permittedPhotoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type IncidentCategory = {
  id: string;
  name: string;
};

type FormErrors = {
  category?: string;
  description?: string;
};

type LocalPhoto = {
  id: string;
  name: string;
  previewUrl: string;
};

export function CitizenIncidentForm() {
  const [categories, setCategories] = useState<IncidentCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [photoError, setPhotoError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const categoryInput = useRef<HTMLSelectElement>(null);
  const descriptionInput = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();

    async function loadCategories() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
        const response = await fetch(`${apiUrl}/citizen/incidents/categories`, {
          credentials: "include",
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({})) as {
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

    void loadCategories();
    return () => controller.abort();
  }, []);

  useEffect(() => () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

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

    const validFiles = Array.from(files).filter((file) => permittedPhotoTypes.has(file.type));
    const rejectedFiles = files.length - validFiles.length;

    if (rejectedFiles > 0) {
      setPhotoError("Solo puedes previsualizar fotografías JPG, PNG o WEBP.");
    } else {
      setPhotoError("");
    }

    const newPhotos = validFiles.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return {
        id: `${file.name}-${file.lastModified}-${previewUrl}`,
        name: file.name,
        previewUrl
      };
    });

    setPhotos((current) => [...current, ...newPhotos]);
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

  function reviewForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    if (!category) nextErrors.category = "Selecciona el tipo de incidencia.";
    if (!description.trim()) nextErrors.description = "Describe brevemente el problema para continuar.";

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

    setFormMessage(
      "La información está completa. Aún no se ha enviado: el registro real espera la integración de incidencias y evidencias."
    );
  }

  return (
    <form className="report-form" noValidate onSubmit={reviewForm} aria-describedby="incident-form-status">
      <div className="required-legend"><span aria-hidden="true">*</span> Campos obligatorios</div>

      <label htmlFor="incident-category">
        <span className="field-label">Tipo de incidencia <span className="required-mark" aria-hidden="true">*</span></span>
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
          <option value="" disabled>{categoriesLoading ? "Cargando categorías…" : "Selecciona una categoría"}</option>
          {categories.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
      </label>
      {categoriesError ? <span id="incident-categories-error" className="field-error" role="alert">{categoriesError}</span> : null}
      {errors.category ? <span id="incident-category-error" className="field-error" role="alert">{errors.category}</span> : null}

      <label htmlFor="incident-description">
        <span className="field-label">Describe el problema <span className="required-mark" aria-hidden="true">*</span></span>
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
      <span id="incident-description-help" className="field-help">No incluyas datos personales de otras personas.</span>
      {errors.description ? <span id="incident-description-error" className="field-error" role="alert">{errors.description}</span> : null}

      <label htmlFor="incident-reference">
        <span className="field-label">Referencia del lugar <span className="optional-label">Opcional</span></span>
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
            <p>Opcionales. Solo se previsualizan en este dispositivo y todavía no se envían.</p>
          </div>
          <span className="photo-type-note">JPG, PNG o WEBP</span>
        </div>
        <input
          ref={photoInput}
          className="sr-only"
          id="incident-photos"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(event) => addPhotos(event.target.files)}
          aria-describedby="incident-photo-help"
        />
        <div className="upload-box">
          <Camera aria-hidden="true" />
          <div><strong>Añadir fotografías</strong><span id="incident-photo-help">Selecciona imágenes desde el dispositivo.</span></div>
          <button className="small-button" type="button" onClick={() => photoInput.current?.click()}>
            Seleccionar
          </button>
        </div>
        {photoError ? <p className="field-error" role="alert">{photoError}</p> : null}
        <p className="selection-status" aria-live="polite">
          {photos.length ? `${photos.length} fotografía${photos.length === 1 ? "" : "s"} seleccionada${photos.length === 1 ? "" : "s"}.` : "No has seleccionado fotografías."}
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

      <section className="location-pending" aria-labelledby="location-heading">
        <MapPinned aria-hidden="true" />
        <div>
          <h2 id="location-heading">Ubicación en mapa</h2>
          <p>La selección de ubicación se habilitará cuando esté disponible el módulo de mapas.</p>
        </div>
      </section>

      <button className="button primary full" type="submit">Revisar información</button>
      <p id="incident-form-status" className="form-feedback" role="status" aria-live="polite">
        {formMessage || "El registro real se habilitará cuando exista una API de incidencias y una política aprobada para fotografías."}
      </p>
    </form>
  );
}
