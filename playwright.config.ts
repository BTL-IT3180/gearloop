import { defineConfig, devices } from "@playwright/test";

// Khi đặt PLAYWRIGHT_BASE_URL (job e2e-release trong CI), Playwright chạy vào
// bản phát hành đang chạy sẵn từ ảnh Docker, không tự khởi động `next dev`.
const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL?.trim() || undefined;

export default defineConfig({
  testDir: "./e2e",
  // session-expiry tự bật một dev server riêng với đồng hồ giả, nên không kiểm
  // tra được bản phát hành; spec này vẫn chạy trong job e2e thường.
  testIgnore: externalBaseURL ? ["**/session-expiry.spec.ts"] : undefined,
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: externalBaseURL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: externalBaseURL
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1",
        url: "http://127.0.0.1:3000",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-local-secret-not-for-production",
          AUTH_TRUST_HOST: process.env.AUTH_TRUST_HOST ?? "true",
        },
      },
});
