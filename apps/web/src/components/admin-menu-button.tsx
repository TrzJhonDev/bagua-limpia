"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Botón del menú en pantallas pequeñas: abre y cierra el panel de navegación del menú lateral.
// En escritorio no se muestra (el menú está siempre visible).
export function AdminMenuButton() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Al navegar a otra página el menú se cierra.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const sidebar = document.getElementById("admin-sidebar");
    if (sidebar) sidebar.dataset.open = String(open);
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <button className="menu-toggle" type="button" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen((value) => !value)}>
      {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      <span>{open ? "Cerrar" : "Menú"}</span>
    </button>
  );
}
