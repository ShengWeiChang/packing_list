/*
================================================================================
File: tests/unit-tests/services/authService.test.js
Description: Controlled Firebase setup and SDK authentication boundaries.
License: MIT (SPDX: MIT)
================================================================================
*/

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  auth: { emulatorConfig: null },
  getApps: vi.fn(),
  initializeApp: vi.fn(),
  initializeAuth: vi.fn(),
  getAuth: vi.fn(),
  connectAuthEmulator: vi.fn(),
  onAuthStateChanged: vi.fn(),
  signInWithPopup: vi.fn(),
  sendSignInLinkToEmail: vi.fn(),
  isSignInWithEmailLink: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('firebase/app', () => ({
  getApps: sdk.getApps,
  initializeApp: sdk.initializeApp,
}));

vi.mock('firebase/auth', () => ({
  browserLocalPersistence: 'browser-local-persistence',
  browserPopupRedirectResolver: 'popup-resolver',
  GoogleAuthProvider: class {},
  initializeAuth: sdk.initializeAuth,
  getAuth: sdk.getAuth,
  connectAuthEmulator: sdk.connectAuthEmulator,
  onAuthStateChanged: sdk.onAuthStateChanged,
  signInWithPopup: sdk.signInWithPopup,
  sendSignInLinkToEmail: sdk.sendSignInLinkToEmail,
  isSignInWithEmailLink: sdk.isSignInWithEmailLink,
  signInWithEmailLink: sdk.signInWithEmailLink,
  signOut: sdk.signOut,
}));

let storedValues;

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv('DEV', true);
  vi.stubEnv('VITE_FIREBASE_ENABLED', 'true');
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-public-api-key');
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test-project.firebaseapp.com');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
  vi.stubEnv('VITE_FIREBASE_APP_ID', 'test-app');
  vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'false');
  sdk.auth.emulatorConfig = null;
  sdk.auth.currentUser = null;
  sdk.getApps.mockReturnValue([]);
  sdk.initializeApp.mockImplementation((options, name) => ({ name, options }));
  sdk.initializeAuth.mockReturnValue(sdk.auth);
  sdk.getAuth.mockReturnValue(sdk.auth);
  sdk.signInWithPopup.mockResolvedValue({});
  sdk.sendSignInLinkToEmail.mockResolvedValue(undefined);
  sdk.signInWithEmailLink.mockResolvedValue({});
  sdk.signOut.mockResolvedValue(undefined);
  storedValues = new Map();
  localStorage.getItem.mockImplementation((key) => storedValues.get(key) ?? null);
  localStorage.setItem.mockImplementation((key, value) => storedValues.set(key, String(value)));
  localStorage.removeItem.mockImplementation((key) => storedValues.delete(key));
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Firebase development boundary', () => {
  // Test Case 1: does not initialize from import and shares one explicitly persistent Auth instance
  it('does not initialize from import and shares one explicitly persistent Auth instance', async () => {
    const { firebaseEnabled, getFirebaseClient } = await import(
      '../../../source/services/firebaseClient'
    );
    expect(firebaseEnabled).toBe(true);
    expect(sdk.initializeApp).not.toHaveBeenCalled();
    const first = getFirebaseClient();
    expect(getFirebaseClient()).toBe(first);
    expect(sdk.initializeApp).toHaveBeenCalledOnce();
    expect(sdk.initializeApp.mock.calls[0][1]).toBe('packing-list-p2');
    expect(first.auth).toBe(sdk.auth);
    expect(sdk.initializeAuth).toHaveBeenCalledWith(sdk.initializeApp.mock.results[0].value, {
      persistence: 'browser-local-persistence',
      popupRedirectResolver: 'popup-resolver',
    });
    expect(sdk.connectAuthEmulator).not.toHaveBeenCalled();
  });

  // Test Cases 2–4: cannot initialize when %s is set to %j
  it.each([
    ['DEV', false],
    ['VITE_FIREBASE_ENABLED', 'false'],
    ['VITE_FIREBASE_ENABLED', ''],
  ])('cannot initialize when %s is set to %j', async (key, value) => {
    vi.stubEnv(key, value);
    const { firebaseEnabled, getFirebaseClient } = await import(
      '../../../source/services/firebaseClient'
    );
    expect(firebaseEnabled).toBe(false);
    expect(getFirebaseClient).toThrow(
      expect.objectContaining({ code: 'auth/configuration-error' })
    );
    expect(sdk.initializeApp).not.toHaveBeenCalled();
  });

  // Test Cases 5–8: rejects missing %s before initializing any SDK
  it.each([
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_APP_ID',
  ])('rejects missing %s before initializing any SDK', async (key) => {
    vi.stubEnv(key, '');
    const { getFirebaseClient } = await import('../../../source/services/firebaseClient');
    expect(getFirebaseClient).toThrow(
      expect.objectContaining({ code: 'auth/configuration-error' })
    );
    expect(sdk.initializeApp).not.toHaveBeenCalled();
  });

  // Test Case 9: rejects an existing named app configured for another project
  it('rejects an existing named app configured for another project', async () => {
    sdk.getApps.mockReturnValue([
      { name: 'packing-list-p2', options: { projectId: 'other-project' } },
    ]);
    const { getFirebaseClient } = await import('../../../source/services/firebaseClient');
    expect(getFirebaseClient).toThrow(
      expect.objectContaining({ code: 'auth/configuration-error' })
    );
    expect(sdk.getAuth).not.toHaveBeenCalled();
  });

  // Test Case 10: connects a demo project only to the fixed local emulator
  it('connects a demo project only to the fixed local emulator', async () => {
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-packinglist-backend');
    vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'true');
    const { getFirebaseClient } = await import('../../../source/services/firebaseClient');
    getFirebaseClient();
    expect(sdk.connectAuthEmulator).toHaveBeenCalledWith(sdk.auth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
  });

  // Test Cases 11–13: fails closed for inconsistent project/emulator configuration (%s, %s)
  it.each([
    ['test-project', 'true'],
    ['demo-packinglist-backend', 'false'],
    ['test-project', 'treu'],
  ])(
    'fails closed for inconsistent project/emulator configuration (%s, %s)',
    async (project, emulator) => {
      vi.stubEnv('VITE_FIREBASE_PROJECT_ID', project);
      vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', emulator);
      const { getFirebaseClient } = await import('../../../source/services/firebaseClient');
      expect(getFirebaseClient).toThrow(
        expect.objectContaining({ code: 'auth/configuration-error' })
      );
      expect(sdk.initializeApp).not.toHaveBeenCalled();
      expect(sdk.connectAuthEmulator).not.toHaveBeenCalled();
    }
  );
});

describe('Auth SDK operations', () => {
  // Test Case 14: forwards restored and external sign-out states and returns SDK cleanup
  it('forwards restored and external sign-out states and returns SDK cleanup', async () => {
    const unsubscribe = vi.fn();
    sdk.onAuthStateChanged.mockReturnValue(unsubscribe);
    const { getAuthService } = await import('../../../source/services/authService');
    const next = vi.fn();
    const error = vi.fn();
    const stop = getAuthService().subscribe(next, error);
    expect(sdk.onAuthStateChanged).toHaveBeenCalledWith(
      sdk.auth,
      expect.any(Function),
      expect.any(Function)
    );
    expect(next).not.toHaveBeenCalled();
    sdk.onAuthStateChanged.mock.calls[0][1]({ uid: 'account-a' });
    sdk.onAuthStateChanged.mock.calls[0][1](null);
    expect(next.mock.calls).toEqual([[{ uid: 'account-a' }], [null]]);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  // Test Case 15: uses the official Google popup and propagates cancellation
  it('uses the official Google popup and propagates cancellation', async () => {
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    await service.signInWithGoogle();
    expect(sdk.signInWithPopup).toHaveBeenCalledWith(sdk.auth, expect.any(Object));
    const error = Object.assign(new Error('Cancelled'), { code: 'auth/popup-closed-by-user' });
    sdk.signInWithPopup.mockRejectedValue(error);
    await expect(service.signInWithGoogle()).rejects.toBe(error);
  });

  // Test Case 16: sends a same-origin return URL and remembers only the explicitly supplied recipient
  it('sends a same-origin return URL and remembers only the explicitly supplied recipient', async () => {
    window.history.replaceState(
      {},
      '',
      window.location.origin +
        '//packing?returnTo=https://elsewhere.test&email=other@test.invalid#private'
    );
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    const service = getAuthService();
    await service.sendEmailLink('  person@test.invalid  ');
    expect(sdk.sendSignInLinkToEmail).toHaveBeenCalledWith(sdk.auth, 'person@test.invalid', {
      url: `${window.location.origin}//packing`,
      handleCodeInApp: true,
    });
    expect(localStorage.setItem).toHaveBeenCalledWith(PENDING_EMAIL_KEY, 'person@test.invalid');
    expect(service.getPendingEmail()).toBe('person@test.invalid');
    expect(sdk.signInWithEmailLink).not.toHaveBeenCalled();
  });

  // Test Case 17: preserves provider failures and does not turn failed sending into a login
  it('preserves provider failures and does not turn failed sending into a login', async () => {
    const error = Object.assign(new Error('Limited'), { code: 'auth/quota-exceeded' });
    sdk.sendSignInLinkToEmail.mockRejectedValue(error);
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'previous@test.invalid');
    const service = getAuthService();
    await expect(service.sendEmailLink('person@test.invalid')).rejects.toBe(error);
    expect(service.getPendingEmail()).toBe('previous@test.invalid');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(sdk.signInWithEmailLink).not.toHaveBeenCalled();
  });

  // Test Case 18: detects the current link and asks SDK to complete it with the supplied email
  it('detects the current link and asks SDK to complete it with the supplied email', async () => {
    window.history.replaceState(
      {},
      '',
      '/packing?mode=signIn&oobCode=one-time&apiKey=public&view=trip#items'
    );
    const link = window.location.href;
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'person@test.invalid');
    const service = getAuthService();
    expect(service.isEmailLink()).toBe(true);
    await service.completeEmailLink(' person@test.invalid ');
    expect(sdk.signInWithEmailLink).toHaveBeenCalledWith(sdk.auth, 'person@test.invalid', link);
    expect(window.location.search).toBe('?view=trip');
    expect(window.location.hash).toBe('#items');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(service.getPendingEmail()).toBeNull();
    expect(localStorage.removeItem).toHaveBeenCalledWith(PENDING_EMAIL_KEY);
  });

  // Test Case 19: retains the action code after an expired or rejected link
  it('retains the action code after an expired or rejected link', async () => {
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=expired&apiKey=public');
    const link = window.location.href;
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    const error = Object.assign(new Error('Expired'), { code: 'auth/expired-action-code' });
    sdk.signInWithEmailLink.mockRejectedValue(error);
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'cached@test.invalid');
    const service = getAuthService();
    await expect(service.completeEmailLink('person@test.invalid')).rejects.toBe(error);
    expect(window.location.href).toBe(link);
    expect(service.getPendingEmail()).toBe('cached@test.invalid');
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  // Test Case 20: rejects non-sign-in links without attempting email authentication
  it('rejects non-sign-in links without attempting email authentication', async () => {
    sdk.isSignInWithEmailLink.mockReturnValue(false);
    const { getAuthService } = await import('../../../source/services/authService');
    await expect(getAuthService().completeEmailLink('person@test.invalid')).rejects.toMatchObject({
      code: 'auth/invalid-action-code',
    });
    expect(sdk.signInWithEmailLink).not.toHaveBeenCalled();
  });

  // Test Case 21: clears pending email only after successful sign-out and preserves unrelated guest data
  it('clears pending email only after successful sign-out and preserves unrelated guest data', async () => {
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'person@test.invalid');
    storedValues.set('packingListApp', 'guest-data');
    const service = getAuthService();
    await service.signOut();
    expect(sdk.signOut).toHaveBeenCalledWith(sdk.auth);
    expect(service.getPendingEmail()).toBeNull();
    expect(localStorage.getItem('packingListApp')).toBe('guest-data');
    expect(localStorage.clear).not.toHaveBeenCalled();
    storedValues.set(PENDING_EMAIL_KEY, 'retained@test.invalid');
    localStorage.removeItem.mockClear();
    const error = new Error('Sign out failed');
    sdk.signOut.mockRejectedValue(error);
    await expect(service.signOut()).rejects.toBe(error);
    expect(service.getPendingEmail()).toBe('retained@test.invalid');
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });
});

describe('Pending email recovery', () => {
  // Test Case 22: clears the completed recipient when manual input differs only in email case
  it('clears the completed recipient when manual input differs only in email case', async () => {
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'Person@Test.Invalid');
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=one-time');
    const service = getAuthService();
    await service.completeEmailLink('person@test.invalid');
    expect(service.getPendingEmail()).toBeNull();
  });

  // Test Case 23: retains the prior recipient until the new link has actually been sent
  it('retains the prior recipient until the new link has actually been sent', async () => {
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'previous@test.invalid');
    let delivered;
    sdk.sendSignInLinkToEmail.mockReturnValue(
      new Promise((resolve) => {
        delivered = resolve;
      })
    );
    const service = getAuthService();
    const sending = service.sendEmailLink(' next@test.invalid ');
    expect(service.getPendingEmail()).toBe('previous@test.invalid');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    delivered();
    await sending;
    expect(service.getPendingEmail()).toBe('next@test.invalid');
  });

  // Test Cases 24–26: treats an absent or blank saved recipient (%s) as manual-entry fallback
  it.each([null, '', '   '])(
    'treats an absent or blank saved recipient (%s) as manual-entry fallback',
    async (value) => {
      const { getAuthService, PENDING_EMAIL_KEY } = await import(
        '../../../source/services/authService'
      );
      if (value !== null) storedValues.set(PENDING_EMAIL_KEY, value);
      expect(getAuthService().getPendingEmail()).toBeNull();
    }
  );

  // Test Case 27: trims a saved recipient without guessing from the signed-in user or URL
  it('trims a saved recipient without guessing from the signed-in user or URL', async () => {
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=one-time&email=url@test.invalid');
    sdk.auth.currentUser = { email: 'signed-in@test.invalid' };
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    const service = getAuthService();
    expect(service.getPendingEmail()).toBeNull();
    storedValues.set(PENDING_EMAIL_KEY, ' cached@test.invalid ');
    expect(service.getPendingEmail()).toBe('cached@test.invalid');
    const link = window.location.href;
    await service.completeEmailLink(' manual@test.invalid ');
    expect(sdk.signInWithEmailLink).toHaveBeenCalledWith(sdk.auth, 'manual@test.invalid', link);
    expect(service.getPendingEmail()).toBe('cached@test.invalid');
  });

  // Test Case 28: allows successful delivery and manual completion when saving the recipient is blocked
  it('allows successful delivery and manual completion when saving the recipient is blocked', async () => {
    localStorage.setItem.mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=one-time');
    const link = window.location.href;
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    await expect(service.sendEmailLink(' person@test.invalid ')).resolves.toBeUndefined();
    expect(service.getPendingEmail()).toBeNull();
    await expect(service.completeEmailLink('person@test.invalid')).resolves.toBeUndefined();
    expect(sdk.signInWithEmailLink).toHaveBeenCalledWith(sdk.auth, 'person@test.invalid', link);
    expect(window.location.search).toBe('');
  });

  // Test Case 29: allows manual completion when reading saved recipients is blocked
  it('allows manual completion when reading saved recipients is blocked', async () => {
    localStorage.getItem.mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=one-time');
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    expect(service.getPendingEmail()).toBeNull();
    await expect(service.completeEmailLink('person@test.invalid')).resolves.toBeUndefined();
    expect(window.location.search).toBe('');
  });

  // Test Cases 30–31: does not report successful %s as failed when cleanup is blocked
  it.each(['completeEmailLink', 'signOut'])(
    'does not report successful %s as failed when cleanup is blocked',
    async (action) => {
      const { getAuthService, PENDING_EMAIL_KEY } = await import(
        '../../../source/services/authService'
      );
      storedValues.set(PENDING_EMAIL_KEY, 'person@test.invalid');
      localStorage.removeItem.mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      sdk.isSignInWithEmailLink.mockReturnValue(true);
      window.history.replaceState({}, '', '/?mode=signIn&oobCode=one-time');
      const service = getAuthService();
      await expect(
        action === 'signOut' ? service.signOut() : service.completeEmailLink('person@test.invalid')
      ).resolves.toBeUndefined();
      if (action === 'completeEmailLink') expect(window.location.search).toBe('');
    }
  );

  // Test Case 32: does not erase a newer address when an older sign-in request completes
  it('does not erase a newer address when an older sign-in request completes', async () => {
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    storedValues.set(PENDING_EMAIL_KEY, 'first@test.invalid');
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    window.history.replaceState({}, '', '/?mode=signIn&oobCode=first-link');
    let completed;
    sdk.signInWithEmailLink.mockReturnValue(
      new Promise((resolve) => {
        completed = resolve;
      })
    );
    const service = getAuthService();
    const signingIn = service.completeEmailLink('first@test.invalid');
    await service.sendEmailLink('second@test.invalid');
    completed({});
    await signingIn;
    expect(service.getPendingEmail()).toBe('second@test.invalid');
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });
});

describe('Hostile callback URLs and cleanup', () => {
  const action = 'https://app.test/?mode=signIn&oobCode=synthetic-code&apiKey=public';
  const useRealParser = async () => {
    const actual = await vi.importActual('firebase/auth');
    sdk.isSignInWithEmailLink.mockImplementation(actual.isSignInWithEmailLink);
  };

  // Test Cases 33–35: handles malformed URL %s without disabling auth
  it.each([
    ['/?ordinary=%E0%A4%A', false],
    ['/?mode=signIn&oobCode=synthetic-code&apiKey=public&unused=%ZZ', true],
    ['/?mode=signIn&apiKey=public', true],
  ])('handles malformed URL %s without disabling auth', async (url, invalid) => {
    await useRealParser();
    window.history.replaceState({}, '', url);
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    expect(service.isEmailLink()).toBe(false);
    expect(service.isInvalidEmailLink()).toBe(invalid);
    await expect(service.signInWithGoogle()).resolves.toBeUndefined();
  });

  // Test Cases 36–37: cleans SDK-supported %s wrappers on success
  it.each(['link', 'deep_link_id'])('cleans SDK-supported %s wrappers on success', async (key) => {
    await useRealParser();
    const callback = new URL('/packing?view=trip#items', window.location.origin);
    callback.searchParams.set(key, action);
    window.history.replaceState({}, '', callback.href);
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    expect(service.isEmailLink()).toBe(true);
    await service.completeEmailLink('person@test.invalid');
    expect(window.location.search).toBe('?view=trip');
    expect(window.location.hash).toBe('#items');
    expect(service.isEmailLink()).toBe(false);
  });

  // Test Case 38: discards invalid or expired callbacks without signing out or erasing application state
  it('discards invalid or expired callbacks without signing out or erasing application state', async () => {
    await useRealParser();
    window.history.replaceState({}, '', '/?mode=signIn&apiKey=public&view=trip#items');
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    expect(service.isInvalidEmailLink()).toBe(true);
    service.discardEmailLink();
    expect(window.location.search).toBe('?view=trip');
    expect(window.location.hash).toBe('#items');
    expect(sdk.signOut).not.toHaveBeenCalled();
  });

  // Test Cases 39–40: does not reject completed auth when cleanup APIs fail (navigation blocked: %s)
  it.each([false, true])(
    'does not reject completed auth when cleanup APIs fail (navigation blocked: %s)',
    async (blocked) => {
      await useRealParser();
      const href = new URL(
        '/?mode=signIn&oobCode=synthetic-code&apiKey=public&view=trip#items',
        window.location.origin
      ).href;
      const replace = vi.fn(() => {
        if (blocked) throw new DOMException('Blocked', 'SecurityError');
      });
      vi.stubGlobal('window', {
        location: { href, replace },
        history: {
          state: {},
          replaceState: vi.fn(() => {
            throw new DOMException('Blocked', 'SecurityError');
          }),
        },
        localStorage,
      });
      const { getAuthService } = await import('../../../source/services/authService');
      const service = getAuthService();
      await expect(service.completeEmailLink('person@test.invalid')).resolves.toBeUndefined();
      expect(replace).toHaveBeenCalledWith(new URL('/?view=trip#items', href).href);
      expect(service.isEmailLink()).toBe(false);
      expect(service.isInvalidEmailLink()).toBe(false);
      await expect(service.completeEmailLink('person@test.invalid')).rejects.toMatchObject({
        code: 'auth/invalid-action-code',
      });
      expect(sdk.signInWithEmailLink).toHaveBeenCalledOnce();
    }
  );
});

describe('Pending request cancellation', () => {
  // Test Cases 41–46: does not restore an in-flight recipient after %s
  it.each([
    'logout',
    'failed logout',
    'external auth',
    'current user change',
    'observer error',
    'stop',
  ])('does not restore an in-flight recipient after %s', async (event) => {
    let delivered;
    sdk.sendSignInLinkToEmail.mockReturnValue(
      new Promise((resolve) => {
        delivered = resolve;
      })
    );
    sdk.onAuthStateChanged.mockReturnValue(vi.fn());
    const { getAuthService, PENDING_EMAIL_KEY } = await import(
      '../../../source/services/authService'
    );
    const service = getAuthService();
    storedValues.set(PENDING_EMAIL_KEY, 'previous@test.invalid');
    const stop = service.subscribe(vi.fn());
    const sending = service.sendEmailLink('new@test.invalid');
    if (event === 'logout') await service.signOut();
    if (event === 'failed logout') {
      sdk.signOut.mockRejectedValue(new Error('Offline'));
      await expect(service.signOut()).rejects.toThrow('Offline');
    }
    if (event === 'external auth') sdk.onAuthStateChanged.mock.calls[0][1](null);
    if (event === 'current user change') sdk.auth.currentUser = { uid: 'different-account' };
    if (event === 'observer error') sdk.onAuthStateChanged.mock.calls[0][2](new Error('Offline'));
    if (event === 'stop') stop();
    delivered();
    await sending;
    expect(service.getPendingEmail()).toBe(event === 'logout' ? null : 'previous@test.invalid');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  // Test Case 47: keeps the most recently initiated recipient when deliveries resolve out of order
  it('keeps the most recently initiated recipient when deliveries resolve out of order', async () => {
    let firstDelivered;
    sdk.sendSignInLinkToEmail.mockReturnValueOnce(
      new Promise((resolve) => {
        firstDelivered = resolve;
      })
    );
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    const first = service.sendEmailLink('first@test.invalid');
    await service.sendEmailLink('second@test.invalid');
    firstDelivered();
    await first;
    expect(service.getPendingEmail()).toBe('second@test.invalid');
  });
});

describe('Preview guest import admission', () => {
  const capture = vi.fn();
  const admit = vi.fn();

  beforeEach(() => {
    vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'true');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-guest-import');
    sdk.auth.app = { options: { projectId: 'demo-guest-import' } };
    vi.doMock('../../../source/services/accountSession', () => ({
      accountPreview: true,
      changeSession: async (_expected, _logout, login) => login?.(),
      popup: (login) => login(),
      observeSession: (_hide, publish) => ({
        refresh: async () => publish(false),
        stop: vi.fn(),
      }),
      reservePopup: vi.fn(),
      setAccountDraft: vi.fn(),
    }));
    vi.doMock('../../../source/services/guestImportSource', () => ({
      captureGuestImport: capture,
      admitGuestImport: admit,
    }));
  });

  afterEach(() => {
    delete sdk.auth.app;
    vi.doUnmock('../../../source/services/accountSession');
    vi.doUnmock('../../../source/services/guestImportSource');
  });

  // Test Case 48: Starts Google immediately and admits only for the returned account
  it('starts Google immediately and admits only for the returned account', async () => {
    let resolveCapture;
    let finishAdmission;
    admit.mockReturnValueOnce(
      new Promise((resolve) => {
        finishAdmission = resolve;
      })
    );
    capture.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCapture = resolve;
      })
    );
    const snapshot = { raw: null, day: '2026-12-27' };
    const user = { uid: 'google-visitor' };
    sdk.onAuthStateChanged.mockReturnValue(vi.fn());
    sdk.signInWithPopup.mockImplementationOnce(async () => {
      sdk.auth.currentUser = user;
      sdk.onAuthStateChanged.mock.calls[0][1](user);
      return { user };
    });
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    const presented = vi.fn();
    service.subscribe(presented);
    const signingIn = service.signInWithGoogle();

    expect(sdk.signInWithPopup).toHaveBeenCalledOnce();
    expect(admit).not.toHaveBeenCalled();
    expect(presented).not.toHaveBeenCalled();
    resolveCapture(snapshot);
    await vi.waitFor(() => expect(admit).toHaveBeenCalledExactlyOnceWith(user.uid, snapshot));
    expect(presented).not.toHaveBeenCalled();
    finishAdmission();
    await expect(signingIn).resolves.toEqual({ uid: user.uid, captureFailed: false });
    expect(presented).toHaveBeenCalledExactlyOnceWith(user, false);
  });

  // Test Case 49: Preserves older valid Email attempts and their captured source
  it('preserves an older valid email link capture when another link is sent', async () => {
    const older = {
      raw: '{"checklists":[{"id":"trip","name":"Older version"}]}',
      day: '2026-12-27',
    };
    const newer = {
      raw: '{"checklists":[{"id":"trip","name":"Newer version"}]}',
      day: '2026-12-28',
    };
    storedValues.set('packingListApp', newer.raw);
    capture.mockResolvedValueOnce(older).mockResolvedValueOnce(newer);
    const { getAuthService } = await import('../../../source/services/authService');
    const service = getAuthService();
    await service.sendEmailLink('older@example.com');
    await service.sendEmailLink('newer@example.com');

    const firstUrl = new URL(sdk.sendSignInLinkToEmail.mock.calls[0][2].url);
    firstUrl.searchParams.set('mode', 'signIn');
    firstUrl.searchParams.set('oobCode', 'synthetic-code');
    window.history.replaceState({}, '', firstUrl);
    sdk.isSignInWithEmailLink.mockReturnValue(true);
    const user = { uid: 'email-visitor' };
    sdk.signInWithEmailLink.mockImplementationOnce(async () => {
      sdk.auth.currentUser = user;
      return { user };
    });

    await expect(service.completeEmailLink('older@example.com')).resolves.toEqual({
      uid: user.uid,
      captureFailed: false,
    });
    expect(admit).toHaveBeenCalledExactlyOnceWith(user.uid, older);
    expect(service.getPendingEmail()).toBe('newer@example.com');
  });

  // Test Case 50: Never store moved guest content after the email send resolves late
  it('does not restore a moved guest snapshot when email delivery completes later', async () => {
    const snapshot = {
      raw: '{"checklists":[{"id":"trip","name":"Synthetic trip"}]}',
      day: '2026-12-28',
    };
    storedValues.set('packingListApp', snapshot.raw);
    capture.mockResolvedValueOnce(snapshot);
    const { promise, resolve } = Promise.withResolvers();
    sdk.sendSignInLinkToEmail.mockReturnValueOnce(promise);
    const { getAuthService } = await import('../../../source/services/authService');
    const sending = getAuthService().sendEmailLink('synthetic@example.test');
    await vi.waitFor(() => expect(sdk.sendSignInLinkToEmail).toHaveBeenCalledOnce());

    storedValues.set('packingListApp', '{"checklists":[]}');
    resolve();
    await sending;

    const attempt = [...storedValues.entries()].find(([key]) =>
      key.startsWith('packingListGuestImportAttempt:')
    );
    expect(JSON.parse(attempt[1])).toMatchObject({
      recipient: 'synthetic@example.test',
      capture: { raw: null, day: snapshot.day },
    });
  });
});
