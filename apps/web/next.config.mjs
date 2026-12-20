import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  transpilePackages: ["@oracle/contracts", "@oracle/shared"],
  async rewrites() {
    const apiUrl = process.env.API_URL ?? "http://localhost:8080";
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiUrl}/api/v1/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      { source: "/app/dashboard", destination: "/", permanent: false },
      { source: "/app/analyses", destination: "/", permanent: false },
      { source: "/app/analyses/:id", destination: "/app/analysis/:id", permanent: false },
      { source: "/app/analyses/:id/:view", destination: "/app/analysis/:id", permanent: false },
      { source: "/app/decisions/new", destination: "/", permanent: false },
      { source: "/app/decisions/:id", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
