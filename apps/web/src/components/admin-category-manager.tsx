"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CheckCircle2, Pencil, Plus, Power, RefreshCw, Trash2, X } from "lucide-react";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

type AdminCategory = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  incidentCount: number;
};

type ApiError = { message?: string | string[] };

async function responseMessage(response: Response) {
  const body = await response.json().catch(() => ({})) as ApiError;
  if (Array.isArray(body.message)) return body.message.join(" ");
  return body.message ?? "No fue posible completar la operación.";
}

export function AdminCategoryManager() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/categories`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const body = await response.json() as { categories: AdminCategory[] };
      setCategories(body.categories);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible cargar las categorías.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  async function request(path: string, init: RequestInit) {
    const response = await fetch(`${apiUrl}${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...init.headers },
    });
    if (!response.ok) throw new Error(await responseMessage(response));
    return response;
  }

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingId("create");
    setError("");
    setMessage("");
    try {
      await request("/admin/categories", {
        method: "POST",
        body: JSON.stringify({ name: createName, description: createDescription }),
      });
      setCreateName("");
      setCreateDescription("");
      setMessage("Categoría creada. Ya está disponible para el formulario ciudadano.");
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible crear la categoría.");
    } finally {
      setPendingId(null);
    }
  }

  function startEditing(category: AdminCategory) {
    setEditingId(category.id);
    setEditName(category.name);
    setEditDescription(category.description ?? "");
    setError("");
    setMessage("");
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>, category: AdminCategory) {
    event.preventDefault();
    setPendingId(category.id);
    setError("");
    setMessage("");
    try {
      await request(`/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editName, description: editDescription }),
      });
      setEditingId(null);
      setMessage("Categoría actualizada. El código interno se mantuvo sin cambios.");
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible actualizar la categoría.");
    } finally {
      setPendingId(null);
    }
  }

  async function toggleCategory(category: AdminCategory) {
    setPendingId(category.id);
    setError("");
    setMessage("");
    try {
      await request(`/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !category.active }),
      });
      setMessage(category.active
        ? "Categoría desactivada. Ya no aparecerá en el formulario ciudadano."
        : "Categoría activada. Volverá a aparecer en el formulario ciudadano.");
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible cambiar la categoría.");
    } finally {
      setPendingId(null);
    }
  }

  async function deleteCategory(category: AdminCategory) {
    if (!window.confirm(`¿Eliminar la categoría “${category.name}”? Esta acción no se puede deshacer.`)) {
      return;
    }
    setPendingId(category.id);
    setError("");
    setMessage("");
    try {
      await request(`/admin/categories/${category.id}`, { method: "DELETE" });
      setMessage("Categoría sin incidencias eliminada correctamente.");
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible eliminar la categoría.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="category-manager">
      <section className="category-create-card" aria-labelledby="new-category-heading">
        <div>
          <p className="kicker">Nueva categoría</p>
          <h2 id="new-category-heading">Añadir al catálogo oficial</h2>
          <p>El sistema generará un código UUID estable. Después solo podrás editar la etiqueta y descripción.</p>
        </div>
        <form className="category-form" onSubmit={createCategory}>
          <label htmlFor="category-name">
            <span className="field-label">Etiqueta pública</span>
            <input
              id="category-name"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              minLength={2}
              maxLength={100}
              required
              placeholder="Ejemplo: Poda y residuos vegetales"
            />
          </label>
          <label htmlFor="category-description">
            <span className="field-label">Descripción <span className="optional-label">Opcional</span></span>
            <textarea
              id="category-description"
              value={createDescription}
              onChange={(event) => setCreateDescription(event.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Indica cuándo debe utilizarse esta categoría."
            />
          </label>
          <button className="button primary compact-button" disabled={pendingId !== null} type="submit">
            <Plus size={18} aria-hidden="true" />
            {pendingId === "create" ? "Creando…" : "Crear categoría"}
          </button>
        </form>
      </section>

      <div className="category-feedback" aria-live="polite">
        {message ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{message}</p> : null}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>

      <section aria-labelledby="category-list-heading">
        <div className="section-heading-row">
          <div>
            <p className="kicker">Catálogo MySQL</p>
            <h2 id="category-list-heading">Categorías registradas</h2>
          </div>
          <button className="button secondary compact-button" type="button" onClick={() => void loadCategories()} disabled={loading || pendingId !== null}>
            <RefreshCw size={17} aria-hidden="true" /> Actualizar
          </button>
        </div>

        {loading ? <p className="dashboard-empty-copy" role="status">Cargando categorías oficiales…</p> : null}
        {!loading && !error && categories.length === 0 ? (
          <p className="dashboard-empty-copy">Todavía no hay categorías registradas.</p>
        ) : null}

        {!loading && categories.length > 0 ? (
          <div className="category-admin-list">
            {categories.map((category) => (
              <article className="category-admin-card" key={category.id}>
                <header className="category-admin-heading">
                  <div>
                    <span className={`category-state ${category.active ? "active" : "inactive"}`}>
                      {category.active ? "Activa" : "Inactiva"}
                    </span>
                    <h3>{category.name}</h3>
                  </div>
                  <span className="category-usage">{category.incidentCount} incidencia{category.incidentCount === 1 ? "" : "s"}</span>
                </header>

                <dl className="category-code">
                  <dt>Código interno estable</dt>
                  <dd><code>{category.code}</code></dd>
                </dl>

                {editingId === category.id ? (
                  <form className="category-form category-edit-form" onSubmit={(event) => void saveCategory(event, category)}>
                    <label htmlFor={`edit-name-${category.id}`}>
                      <span className="field-label">Etiqueta pública</span>
                      <input id={`edit-name-${category.id}`} value={editName} onChange={(event) => setEditName(event.target.value)} minLength={2} maxLength={100} required />
                    </label>
                    <label htmlFor={`edit-description-${category.id}`}>
                      <span className="field-label">Descripción <span className="optional-label">Opcional</span></span>
                      <textarea id={`edit-description-${category.id}`} value={editDescription} onChange={(event) => setEditDescription(event.target.value)} maxLength={1000} rows={3} />
                    </label>
                    <div className="category-actions">
                      <button className="button primary compact-button" type="submit" disabled={pendingId !== null}>Guardar cambios</button>
                      <button className="button secondary compact-button" type="button" onClick={() => setEditingId(null)} disabled={pendingId !== null}><X size={17} aria-hidden="true" /> Cancelar</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="category-description">{category.description ?? "Sin descripción."}</p>
                    <div className="category-actions">
                      <button className="button secondary compact-button" type="button" onClick={() => startEditing(category)} disabled={pendingId !== null}><Pencil size={17} aria-hidden="true" /> Editar</button>
                      <button className="button secondary compact-button" type="button" onClick={() => void toggleCategory(category)} disabled={pendingId !== null}><Power size={17} aria-hidden="true" /> {category.active ? "Desactivar" : "Activar"}</button>
                      <button
                        className="button danger-button compact-button"
                        type="button"
                        onClick={() => void deleteCategory(category)}
                        disabled={pendingId !== null || category.incidentCount > 0}
                        title={category.incidentCount > 0 ? "No se puede eliminar porque está vinculada a incidencias." : "Eliminar categoría sin incidencias"}
                      >
                        <Trash2 size={17} aria-hidden="true" /> Eliminar
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
