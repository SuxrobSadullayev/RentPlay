import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end testlar (F9): haqiqiy brauzer ishlab turgan sayt + backend + bazaga qarshi.
 * Brauzer yuklab olinmaydi — kompyuterdagi Google Chrome ishlatiladi (`channel: "chrome"`).
 *
 * Ishga tushirishdan oldin: backend va sayt ishlab turishi kerak (dev yoki production build).
 *   E2E_BASE_URL   — sayt manzili (standart http://localhost:3000)
 *   E2E_PASSWORD, E2E_RENTER_PHONE, E2E_HOST_PHONE, E2E_ADMIN_PHONE — test akkauntlari (`.env.e2e`, git'ga tushmaydi).
 *   Akkauntlar berilmasa, kirishni talab qiladigan testlar o'tkazib yuboriladi (skip), ochiq sahifalar baribir tekshiriladi.
 */
if (existsSync(".env.e2e")) process.loadEnvFile(".env.e2e");

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  // Hammasi bitta umumiy bazada ishlaydi (ijarachining kutilayotgan bronlari soni cheklangan) — ketma-ket.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    channel: "chrome",
    locale: "uz-UZ",
    timezoneId: "Asia/Tashkent",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
      dependencies: ["setup"],
    },
    {
      // Telefon o'lchami: ochiq sahifalar va menyu (Pixel 7 — Chromium dvigateli, ya'ni o'sha Chrome).
      name: "mobile",
      use: { ...devices["Pixel 7"], channel: "chrome" },
      testMatch: /public\.spec\.ts/,
    },
  ],
});
