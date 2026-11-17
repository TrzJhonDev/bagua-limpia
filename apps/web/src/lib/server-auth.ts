import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

type CitizenPrincipal = { kind: "citizen"; id: string; identityVerified: boolean };
type WorkerPrincipal = { kind: "worker"; id: string; fullName: string; role: "OPERATOR" | "SUPERVISOR" | "ADMIN" };
type Principal = CitizenPrincipal | WorkerPrincipal;

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

// Una sola consulta de sesión por solicitud, aunque la pidan la página y la barra lateral.
const readPrincipal = cache(async (): Promise<Principal | null> => {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.getAll().map(({ name, value }) => `${name}=${value}`).join("; ");
  try {
    const response = await fetch(`${apiUrl}/auth/session`, {
      headers: { cookie: cookieHeader },
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json() as { principal: Principal }).principal;
  } catch {
    return null;
  }
});

// Nombre y rol de la persona del personal con sesión (para mostrarlos en el panel), o null.
export async function readWorkerIdentity() {
  const principal = await readPrincipal();
  return principal?.kind === "worker" ? { fullName: principal.fullName, role: principal.role } : null;
}

export async function requireCitizen() {
  const principal = await readPrincipal();
  if (principal?.kind !== "citizen") redirect("/");
  return principal;
}

export async function requireWorker() {
  const principal = await readPrincipal();
  if (principal?.kind !== "worker") redirect("/admin/login");
  return principal;
}

export async function requireSupervisor() {
  const principal = await requireWorker();
  if (principal.role === "OPERATOR") redirect("/admin");
  return principal;
}

export async function requireAdministrator() {
  const principal = await requireWorker();
  if (principal.role !== "ADMIN") redirect("/admin");
  return principal;
}
