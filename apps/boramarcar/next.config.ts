import type { NextConfig } from "next";

// O app vive em arist.eu/boramarcar: o Caddy repassa o caminho inteiro e o
// Next gera todas as URLs (páginas, assets, server actions) com esse prefixo.
// Cache Components fica desligado de propósito: ver docs/adr/011.
const nextConfig: NextConfig = {
  basePath: "/boramarcar",
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "sharp"],
  experimental: {
    // Foto de grupo vai por server action e pode ter até 5 MB (docs/adr/032); o padrão é 1 MB.
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // O botão do Google confere a origem pelo Referer: precisa de strict-origin-when-cross-origin (docs/adr/024).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
