import type { NextConfig } from "next";

// El reenvío de «/api/*» hacia la API vive en src/app/api/[...path]/route.ts (lee API_INTERNAL_URL al ejecutarse).
const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
