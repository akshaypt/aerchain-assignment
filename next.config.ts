import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sql.js", "unpdf", "mammoth", "exceljs"],
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/sql.js/dist/sql-wasm.wasm"],
  },
  async redirects() {
    return [
      { source: "/rfx/:id", destination: "/events/:id", permanent: false },
      { source: "/rfx/:id/compare", destination: "/events/:id/analysis", permanent: false },
      { source: "/rfx/:id/:rest*", destination: "/events/:id", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
