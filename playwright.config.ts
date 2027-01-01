import { defineConfig } from '@playwright/test';

// CI uses Playwright's own Chromium with software drawing. On a Windows PC the installed Edge and its GPU are used,
// so there is nothing extra to download. SOFTWARE_GL=1 forces the CI path locally.
const software = !!process.env.CI || process.env.SOFTWARE_GL === '1';
const channel = process.env.PW_CHANNEL || (!process.env.CI && process.platform === 'win32' ? 'msedge' : undefined);

export default defineConfig({
  testDir: './e2e',
  timeout: software ? 150_000 : 60_000,
  expect: { timeout: software ? 60_000 : 15_000 },
  workers: software ? 2 : 4,
  fullyParallel: true,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: software ? { width: 800, height: 450 } : { width: 1280, height: 720 },
    channel,
    // software drawing is slow, so those runs start on Low graphics
    storageState: software ? { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'strandline_5v5_v1', value: JSON.stringify({ settings: { quality: 'low' } }) }] }] } : undefined,
    launchOptions: { args: ['--mute-audio', ...(software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])])] },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
