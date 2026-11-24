import { defineConfig, devices } from '@playwright/test'

// APP_DIST: path to the built app (dist/) under test. Required.
// PW_TEST_DIR: the tests of the subject version (./tests for v2, ./tests-v1 for v1; see harness/lib/subject.mjs).
// Each worker starts its own server (see tests/fixtures.ts), so tests can run in parallel.
export default defineConfig({
  testDir: process.env.PW_TEST_DIR ?? './tests',
  fullyParallel: true,
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 4,
  retries: 0,
  forbidOnly: true,
  timeout: 20_000,
  expect: { timeout: 3_000 },
  reporter: process.env.PW_JSON_OUTPUT
    ? [['list'], ['json', { outputFile: process.env.PW_JSON_OUTPUT }]]
    : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    locale: 'ja-JP',
    // "Today" is the browser's local date. Tests pick clock times in this zone.
    timezoneId: 'Asia/Tokyo',
    trace: 'off',
    // The app under test was built in a VM. Keep the browser off the network: every request
    // goes to a proxy that nothing listens on (port 9, discard), except the loopback server.
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost,[::1]' },
    // WebRTC can send UDP outside the proxy; allow only proxied UDP (that is, none).
    launchOptions: { args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
})
