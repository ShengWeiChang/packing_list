import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/firebase-tests',
  testMatch: '**/*.spec.js',
  retries: 0,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
    env: {
      VITE_FIREBASE_ENABLED: 'true',
      VITE_FIREBASE_USE_EMULATORS: 'true',
      VITE_FIREBASE_API_KEY: 'demo-key',
      VITE_FIREBASE_PROJECT_ID: 'demo-packinglist-p2',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-packinglist-p2.firebaseapp.com',
      VITE_FIREBASE_APP_ID: 'demo-app',
    },
  },
});
