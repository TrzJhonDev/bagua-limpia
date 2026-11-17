// Reenvía «/api/*» a la API (variable API_INTERNAL_URL, leída al ejecutarse, no al compilar).
// Así el navegador habla siempre con el dominio de la web: la cookie de sesión es de primera parte y no hay
// problemas de CORS ni de SameSite. En desarrollo local no se usa (el navegador llama directo a la API).
export const dynamic = "force-dynamic";

// Cabeceras que no se deben copiar tal cual entre una conexión y la otra.
const HOP_BY_HOP = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "host", "content-length"];

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const base = process.env.API_INTERNAL_URL?.trim().replace(/\/+$/, "");
  if (!base) {
    return Response.json({ message: "La web no sabe dónde está la API: falta la variable API_INTERNAL_URL." }, { status: 502 });
  }

  const { path } = await context.params;
  const target = `${base}/api/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`;

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP) headers.delete(name);

  const init: RequestInit & { duplex?: "half" } = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, init);
  } catch {
    return Response.json({ message: "No fue posible comunicarse con la API." }, { status: 502 });
  }

  // fetch ya descomprime el cuerpo: se quitan las cabeceras que describían la versión comprimida.
  const responseHeaders = new Headers(upstream.headers);
  for (const name of [...HOP_BY_HOP, "content-encoding"]) responseHeaders.delete(name);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE, proxy as OPTIONS, proxy as HEAD };
