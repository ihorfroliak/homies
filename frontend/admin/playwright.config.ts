import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3106);
const BASE_URL = `http://localhost:${PORT}`;

/** Runs a production build against the real API with the synthetic seed. Desktop only (DESIGN-001 §2). */
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  // Private data on every screen: nothing is recorded, not even synthetic.
  use: { baseURL: BASE_URL, locale: "pl-PL", timezoneId: "Europe/Warsaw", trace: "off", screenshot: "off", video: "off" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url: `${BASE_URL}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { HOMIES_WEB_ENV: "development" },
  },
});
