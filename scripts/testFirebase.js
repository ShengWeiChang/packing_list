import { spawnSync } from 'node:child_process';
import process from 'node:process';

// Fail closed: this runner must never use production Firebase resources.
if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
  process.env.GCLOUD_PROJECT !== 'demo-packinglist-p2'
) {
  throw new Error('Run with the demo Firebase Emulator configuration.');
}
const browser = [
  'node_modules/@playwright/test/cli.js',
  'test',
  '--config',
  'playwright.firebase.config.js',
];
for (const { args, mode } of [
  {
    args: [
      '--test',
      '--test-concurrency=1',
      'tests/firebase-tests/accountChecklist.rules.test.js',
      'tests/firebase-tests/providerLink.auth.test.js',
      'tests/firebase-tests/accountFieldConcurrency.test.js',
    ],
  },
  { args: browser },
  { args: [...browser, '--project=chromium'], mode: 'account' },
  { args: [...browser, '--project=chromium'], mode: 'production' },
]) {
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, PACKING_LIST_FIREBASE_TEST_MODE: mode ?? '' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
process.stdout.write('Firebase development verification passed.\n');
