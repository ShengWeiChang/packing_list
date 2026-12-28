/*
================================================================================
File: source/services/authService.ts
Description: Firebase SDK authentication and pending email-link recovery.
License: MIT (SPDX: MIT)
================================================================================
*/

import type { Unsubscribe, User } from 'firebase/auth';
import {
  ActionCodeURL,
  GoogleAuthProvider,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
} from 'firebase/auth';

import {
  accountPreview,
  changeSession,
  observeSession,
  popup,
  reservePopup,
  setAccountDraft,
} from './accountSession';
import { getFirebaseClient } from './firebaseClient';
import {
  clearGuestEmailAttempt,
  type GuestImportCapture,
  pruneGuestEmailAttempts,
  readGuestEmailAttempt,
  saveGuestEmailAttempt,
} from './guestImportAttempts';
import { admitGuestImport, captureGuestImport } from './guestImportSource';
import { withStorageLock } from './storageTransaction';

export const PENDING_EMAIL_KEY = 'packingListEmailForSignIn';
const IMPORT_ATTEMPT_PARAM = 'guestImportAttempt';
export type GuestImportSignIn = { uid: string; captureFailed: boolean };

/** Identify the browser-local import request from the SDK callback. */
function callbackAttempt(url: URL): string | null {
  try {
    // The emulator and hosted redirect may already have merged the continuation
    // parameters into the callback URL.
    const redirected = url.searchParams.get(IMPORT_ATTEMPT_PARAM);
    if (redirected) return redirected;
    const continuation = ActionCodeURL.parseLink(url.href)?.continueUrl;
    if (!continuation) return null;
    const target = new URL(continuation);
    return target.origin === url.origin ? target.searchParams.get(IMPORT_ATTEMPT_PARAM) : null;
  } catch {
    return null;
  }
}

let pendingGeneration = 0;
let discardedLink: string | null = null;

/** Recognizes callback context without decoding malformed input with the SDK. */
function hasEmailLinkContext(url: URL, depth = 0): boolean {
  if (url.searchParams.get('mode') === 'signIn' || url.searchParams.has('oobCode')) return true;
  if (depth >= 3) return false;
  return ['link', 'deep_link_id'].some((key) => {
    const nested = url.searchParams.get(key);
    if (!nested) return false;
    try {
      return hasEmailLinkContext(new URL(nested, url.origin), depth + 1);
    } catch {
      return false;
    }
  });
}

/** Removes credentials without making successful authentication depend on History API access. */
function discardEmailLink(): void {
  const current = new URL(window.location.href);
  if (!hasEmailLinkContext(current)) return;
  discardedLink = current.href;
  for (const key of [
    'apiKey',
    'oobCode',
    'mode',
    'continueUrl',
    'tenantId',
    'lang',
    IMPORT_ATTEMPT_PARAM,
  ]) {
    current.searchParams.delete(key);
  }
  for (const key of ['link', 'deep_link_id']) {
    const nested = current.searchParams.get(key);
    if (!nested) continue;
    try {
      if (hasEmailLinkContext(new URL(nested, current.origin))) current.searchParams.delete(key);
    } catch {
      // Unrelated application parameters are preserved.
    }
  }
  try {
    window.history.replaceState(window.history.state, '', current.href);
  } catch {
    try {
      // The URL was constructed from the current page; no external redirect is accepted.
      window.location.replace(current.href);
    } catch {
      // Suppress this discarded callback in memory even when navigation is blocked.
    }
  }
}

export interface AuthService {
  setAccountDraft: typeof setAccountDraft;
  reservePopup: typeof reservePopup;
  subscribe(
    next: (user: User | null, quarantined?: boolean) => void,
    error?: (error: Error) => void,
    hide?: () => void
  ): Unsubscribe;
  signInWithGoogle(): Promise<GuestImportSignIn | void>;
  sendEmailLink(email: string): Promise<boolean | void>;
  getPendingEmail(): string | null;
  isEmailLink(): boolean;
  isInvalidEmailLink(): boolean;
  discardEmailLink(): void;
  completeEmailLink(email: string, confirmedReturn?: boolean): Promise<GuestImportSignIn | void>;
  signOut(): Promise<void>;
}

/** Reads only an address previously saved after successfully sending a link.
 * @returns The trimmed pending email, or null when storage is unavailable or empty.
 */
function getPendingEmail(): string | null {
  try {
    const email = window.localStorage.getItem(PENDING_EMAIL_KEY);
    return typeof email === 'string' && email.trim() ? email.trim() : null;
  } catch {
    return null;
  }
}

/** Remembers an accepted link request without making browser storage mandatory.
 * @param email - The trimmed recipient address accepted by the SDK.
 */
function savePendingEmail(email: string): void {
  try {
    window.localStorage.setItem(PENDING_EMAIL_KEY, email);
  } catch {
    // Sending succeeded; a blocked browser store still permits manual entry.
  }
}

/** Clears a completed request without erasing a newer request for another address.
 * @param expectedEmail - When supplied, only remove a matching pending address.
 */
function clearPendingEmail(expectedEmail?: string): void {
  try {
    if (
      expectedEmail !== undefined &&
      getPendingEmail()?.toLowerCase() !== expectedEmail.toLowerCase()
    )
      return;
    window.localStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // Authentication succeeded; cleanup failure must not turn it into an error.
  }
}

/** Returns SDK operations for the configured development application.
 * @returns Authentication methods; account data is owned by a separate scope.
 */
export function getAuthService(): AuthService {
  const { auth } = getFirebaseClient();
  const project = auth.app?.options.projectId ?? '';
  const importEnabled = accountPreview && project.startsWith('demo-');
  if (importEnabled) void withStorageLock(() => pruneGuestEmailAttempts(project)).catch(() => {});
  const recordImport = async (user: User | undefined, capture: GuestImportCapture | null) => {
    if (!user || auth.currentUser !== user) return;
    try {
      if (!capture) return { uid: user.uid, captureFailed: true };
      await admitGuestImport(user.uid, capture);
      return { uid: user.uid, captureFailed: false };
    } catch {
      return { uid: user.uid, captureFailed: true };
    }
  };
  const isEmailLink = () => {
    if (window.location.href === discardedLink) return false;
    try {
      return isSignInWithEmailLink(auth, window.location.href);
    } catch {
      // Firebase's parser can throw for malformed percent encoding in any query parameter.
      return false;
    }
  };
  let session: ReturnType<typeof observeSession> | undefined;
  let presentedUid: string | null | undefined;
  let admittingImport = false;
  // A locally initiated login is presented only after durable admission or a
  // reported local failure. Restored sessions take the normal observer path.
  const withImportAdmission = async <T>(login: () => Promise<T>): Promise<T> => {
    if (!importEnabled) return login();
    admittingImport = true;
    try {
      return await login();
    } finally {
      admittingImport = false;
      await session?.refresh();
    }
  };
  const coordinated = async (login?: () => Promise<void>, confirmedReturn = false) => {
    try {
      await changeSession(presentedUid, () => signOut(auth), login, confirmedReturn);
    } finally {
      await session?.refresh();
    }
  };
  return {
    setAccountDraft,
    reservePopup,
    subscribe: (next, error, hide) => {
      if (accountPreview)
        session = observeSession(
          () => hide?.(),
          (quarantined) => {
            presentedUid = auth.currentUser?.uid ?? null;
            if (admittingImport && presentedUid && !quarantined) return;
            next(quarantined ? null : auth.currentUser, quarantined);
          }
        );
      const stop = onAuthStateChanged(
        auth,
        (user) => {
          pendingGeneration++;
          if (session) session.refresh();
          else next(user);
        },
        (cause) => {
          pendingGeneration++;
          error?.(cause);
        }
      );
      return () => {
        pendingGeneration++;
        session?.stop();
        stop();
      };
    },
    signInWithGoogle: () =>
      withImportAdmission(async () => {
        // Start snapshot capture without awaiting it before the popup's user gesture.
        const capture = importEnabled ? captureGuestImport().catch(() => null) : null;
        let user: User | undefined;
        const login = async () => {
          user = (await signInWithPopup(auth, new GoogleAuthProvider()))?.user;
        };
        if (accountPreview) {
          await popup(login);
          if (!importEnabled) await session?.refresh();
        } else await login();
        if (capture) return recordImport(user, await capture);
      }),
    sendEmailLink: async (email) => {
      const recipient = email.trim();
      const generation = ++pendingGeneration;
      const requestingUser = auth.currentUser;
      const current = new URL(window.location.href);
      // A user-entered return URL is never accepted. Drop auth codes and hashes.
      const returnUrl = new URL(current.origin);
      returnUrl.pathname = current.pathname;
      const capture = importEnabled ? await captureGuestImport().catch(() => null) : null;
      const token = importEnabled ? crypto.randomUUID() : null;
      if (token) returnUrl.searchParams.set(IMPORT_ATTEMPT_PARAM, token);
      await sendSignInLinkToEmail(auth, recipient, {
        url: returnUrl.href,
        handleCodeInApp: true,
      });
      const isCurrent = () =>
        pendingGeneration === generation && auth.currentUser === requestingUser;
      if (isCurrent()) {
        savePendingEmail(recipient);
        if (token) {
          try {
            await saveGuestEmailAttempt(project, token, recipient, capture, isCurrent);
          } catch {
            // The link is already sent and remains usable when capture could not be retained.
            return false;
          }
        }
      }
    },
    getPendingEmail,
    isEmailLink,
    isInvalidEmailLink: () =>
      window.location.href !== discardedLink &&
      hasEmailLinkContext(new URL(window.location.href)) &&
      !isEmailLink(),
    discardEmailLink: () => {
      const token = importEnabled ? callbackAttempt(new URL(window.location.href)) : null;
      if (token) void clearGuestEmailAttempt(project, token);
      discardEmailLink();
    },
    completeEmailLink: (email, confirmedReturn = false) =>
      withImportAdmission(async () => {
        const current = new URL(window.location.href);
        if (!isEmailLink()) {
          throw Object.assign(new Error('This is not an email sign-in link.'), {
            code: 'auth/invalid-action-code',
          });
        }
        // The caller supplies either a confirmed pending address or manual input.
        // Never infer identity from an email query parameter or signed-in user.
        const recipient = email.trim();
        const token = importEnabled ? callbackAttempt(current) : null;
        const stored = token ? readGuestEmailAttempt(project, token) : null;
        const attempt = stored?.recipient.toLowerCase() === recipient.toLowerCase() ? stored : null;
        let user: User | undefined;
        const login = async () => {
          user = (await signInWithEmailLink(auth, recipient, current.href))?.user;
        };
        if (accountPreview) await coordinated(login, confirmedReturn);
        else await login();
        const result = attempt ? await recordImport(user, attempt.capture) : undefined;
        if (token && stored) void clearGuestEmailAttempt(project, token);
        clearPendingEmail(recipient);
        if (window.location.href === current.href) discardEmailLink();
        return result;
      }),
    signOut: async () => {
      pendingGeneration++;
      if (accountPreview) await coordinated();
      else await signOut(auth);
      clearPendingEmail();
    },
  };
}
