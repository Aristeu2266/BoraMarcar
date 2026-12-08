import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
    globalSetup: ["tests/global-setup.ts"],
    // Os testes de domínio usam o mesmo banco de teste: um arquivo por vez.
    fileParallelism: false,
    env: {
      TZ: "UTC",
    },
  },
});
