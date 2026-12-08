import { defineConfig, devices } from "@playwright/test";

/**
 * E2E (PRD §27): registrasi, deposit (gateway tiruan), checkout, tiket, admin, IDOR.
 * Butuh database kosong yang sudah dimigrasi + `pnpm e2e:seed`, lalu `pnpm e2e`.
 * Aplikasi berjalan dengan APP_ENV=development (gateway QRIS tiruan) dan HStockPlus tiruan.
 */
const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // Satu worker: TOTP anti-replay & saldo bersama membuat urutan penting.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "node tests/e2e/support/fake-hstockplus.mjs",
      url: "http://127.0.0.1:4555/",
      reuseExistingServer: !process.env.CI,
      ignoreHTTPSErrors: true,
    },
    {
      command: process.env.E2E_SERVER_CMD ?? `pnpm start --port ${port}`,
      url: `${baseURL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
