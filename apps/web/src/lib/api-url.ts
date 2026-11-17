// Dirección de la API vista desde el SERVIDOR de Next (componentes de servidor).
// - En desarrollo no hace falta nada: usa NEXT_PUBLIC_API_URL o http://localhost:3001/api.
// - En Vercel, el navegador llama a «/api» (la web la reenvía a la API, ver src/app/api/[...path]/route.ts) y el servidor de Next
//   necesita la dirección completa de la API: se define con API_INTERNAL_URL (sin «/api» al final).
export const serverApiUrl = process.env.API_INTERNAL_URL
  ? `${process.env.API_INTERNAL_URL.replace(/\/+$/, "")}/api`
  : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api");
