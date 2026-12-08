import { defineConfig, devices } from "@playwright/test";

/**
 * Testes ponta a ponta. Por padrão sobem o app com `npm start` (rode `npm run build` antes)
 * usando o banco do DATABASE_URL. Para testar a stack do Docker Compose:
 *   E2E_BASE_URL=http://localhost/boramarcar ADMIN_PASSWORD=... npm run test:e2e
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000/boramarcar";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: baseURL.endsWith("/") ? baseURL : `${baseURL}/`,
    trace: "retain-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    // Permite usar um Chromium já instalado na máquina (PW_CHROMIUM_PATH).
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "celular", use: { ...devices["Pixel 7"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node scripts/setup.mjs && npm start",
        url: "http://localhost:3000/boramarcar/entrar",
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
