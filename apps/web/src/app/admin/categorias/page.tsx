import { AdminCategoryManager } from "@/components/admin-category-manager";
import { AdminNavigation } from "@/components/admin-navigation";
import { requireAdministrator } from "@/lib/server-auth";

export default async function AdminCategoriesPage() {
  const worker = await requireAdministrator();

  return (
    <main className="admin-layout">
      <AdminNavigation active="categories" role={worker.role} />
      <section className="admin-main">
        <header className="admin-header">
          <div>
            <p className="kicker">Catálogo municipal</p>
            <h1>Gestión de categorías</h1>
            <p className="admin-subtitle">
              Publica las etiquetas oficiales que utiliza el formulario ciudadano.
            </p>
            <small>{worker.fullName} · {worker.role}</small>
          </div>
          <span className="status-pill">Solo administradores</span>
        </header>

        <AdminCategoryManager />
      </section>
    </main>
  );
}
