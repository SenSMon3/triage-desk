import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 30_000,
  use: {
    channel: process.env.DESK_BROWSER,
    headless: true,
    locale: 'en-US',
    viewport: { width: 1366, height: 820 },
  },
  webServer: {
    command: 'java -jar ../target/triage-desk.jar --server.port=18313 --spring.datasource.url=jdbc:h2:mem:ui --triage.model.base-url=',
    url: 'http://127.0.0.1:18313/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
