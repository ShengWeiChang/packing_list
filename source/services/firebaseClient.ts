/*
================================================================================
File: source/services/firebaseClient.ts
Description: Lazy Firebase Authentication initialization for development.
License: MIT (SPDX: MIT)
================================================================================
*/

import type { FirebaseOptions } from 'firebase/app';
import { getApps, initializeApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  getAuth,
  initializeAuth,
} from 'firebase/auth';

export const firebaseEnabled =
  import.meta.env.DEV && import.meta.env.VITE_FIREBASE_ENABLED === 'true';

interface FirebaseClient {
  auth: Auth;
}

const APP_NAME = 'packing-list-p2';
let client: FirebaseClient | undefined;

/** Creates a safe configuration error without embedding configuration values.
 * @returns An error recognizable by the account UI.
 */
function configurationError(): Error & { code: string } {
  return Object.assign(new Error('Firebase development configuration is unavailable or invalid.'), {
    code: 'auth/configuration-error',
  });
}

/** Initializes only the explicitly enabled development project and its Auth SDK.
 * @returns The shared persistent authentication instance.
 */
export function getFirebaseClient(): FirebaseClient {
  if (!firebaseEnabled) throw configurationError();
  if (client) return client;

  const options: FirebaseOptions = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
  if (Object.values(options).some((value) => typeof value !== 'string' || !value.trim())) {
    throw configurationError();
  }

  const emulatorSetting = import.meta.env.VITE_FIREBASE_USE_EMULATORS;
  if (emulatorSetting && emulatorSetting !== 'true' && emulatorSetting !== 'false') {
    throw configurationError();
  }
  const useEmulators = emulatorSetting === 'true';
  // Demo projects cannot access live Firebase resources. Do not mix the modes.
  if (options.projectId?.startsWith('demo-') !== useEmulators) throw configurationError();

  const existing = getApps().find((app) => app.name === APP_NAME);
  if (
    existing &&
    Object.entries(options).some(
      ([key, value]) => existing.options[key as keyof FirebaseOptions] !== value
    )
  ) {
    throw configurationError();
  }
  const app = existing ?? initializeApp(options, APP_NAME);
  const auth = existing
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: browserLocalPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      });
  if (useEmulators) {
    if (auth.emulatorConfig) {
      if (auth.emulatorConfig.host !== '127.0.0.1' || auth.emulatorConfig.port !== 9099) {
        throw configurationError();
      }
    } else {
      // The SDK's fixed footer banner obscures the bottom account control.
      // The demo-project guard above prevents this mode from using cloud data.
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      console.warn('Firebase development preview is using local emulators for a demo project.');
    }
  } else if (auth.emulatorConfig) {
    throw configurationError();
  }
  client = { auth };
  return client;
}
