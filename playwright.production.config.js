import { defineConfig } from '@playwright/test';

// Exercise the same theme behavior against the optimized production bundle.
export default defineConfig({
  testDir: './tests/end2end-tests',
  testMatch: 'theme-switch.spec.js',
  retries: 0,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4182', browserName: 'chromium' },
  webServer: {
    command: 'npm run build && npm run serve -- --host 127.0.0.1 --port 4182 --strictPort',
    url: 'http://127.0.0.1:4182',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
