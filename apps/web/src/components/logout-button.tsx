"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export function LogoutButton({ destination, className = "side-link logout-link", label = "Cerrar sesión" }: { destination: string; className?: string; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await fetch(`${apiUrl}/auth/logout`, { method: "POST", credentials: "include" });
    } finally {
      router.replace(destination);
      router.refresh();
    }
  }

  return <button className={className} type="button" onClick={logout} disabled={pending}><LogOut /> {pending ? "Cerrando…" : label}</button>;
}
