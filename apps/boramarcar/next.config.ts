import type { NextConfig } from "next";

// O app vive em arist.eu/boramarcar: o Caddy repassa o caminho inteiro e o
// Next gera todas as URLs (páginas, assets, server actions) com esse prefixo.
// Cache Components fica desligado de propósito: ver docs/adr/011.
const nextConfig: NextConfig = {
  basePath: "/boramarcar",
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2"],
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
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
