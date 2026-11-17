import type { NextConfig } from "next";

// Con API_INTERNAL_URL definida (por ejemplo en Vercel), la web reenvía «/api/*» a la API. Así el navegador habla
// siempre con el mismo dominio: la cookie de sesión es de primera parte y no hay problemas de CORS ni de SameSite.
// Sin esa variable (desarrollo local) no se reenvía nada y el navegador llama directamente a NEXT_PUBLIC_API_URL.
const apiInternalUrl = process.env.API_INTERNAL_URL?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return apiInternalUrl ? [{ source: "/api/:path*", destination: `${apiInternalUrl}/api/:path*` }] : [];
  },
};

export default nextConfig;
