import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  initializeFirestore: vi.fn(),
  connectFirestoreEmulator: vi.fn(),
  persistentLocalCache: vi.fn(),
  persistentMultipleTabManager: vi.fn(),
  terminate: vi.fn(),
  waitForPendingWrites: vi.fn(),
  clearIndexedDbPersistence: vi.fn(),
  hasUnresolved: vi.fn(),
  getFirebaseClient: vi.fn(),
}));
vi.mock('firebase/firestore', () => sdk);
vi.mock('../../../source/services/accountRecovery', () => sdk);
vi.mock('../../../source/services/firebaseClient', () => sdk);

const key = 'packingListAccount:demo-test';
const auth = {
  app: { name: 'test', options: { projectId: 'demo-test' } },
  emulatorConfig: { host: '127.0.0.1', port: 9099 },
};
const storage = new Map();
const publish = vi.fn();
const hide = vi.fn();
const databases = vi.fn();
const denied = new Set();
let session;
let observer;
beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  storage.clear();
  denied.clear();
  auth.currentUser = { uid: 'A' };
  sdk.getFirebaseClient.mockReturnValue({ auth });
  sdk.initializeFirestore.mockReturnValue({});
  sdk.terminate.mockResolvedValue();
  databases.mockResolvedValue([]);
  vi.stubGlobal('indexedDB', { databases });
  // Model lock grants or explicit contention. Real contention runs in the multi-page browser tests.
  vi.stubGlobal('navigator', {
    locks: {
      request: async (name, options, run) => (run ?? options)(denied.has(name) ? null : { name }),
    },
  });
  localStorage.getItem.mockImplementation((name) => storage.get(name) ?? null);
  localStorage.setItem.mockImplementation((name, value) => storage.set(name, value));
  localStorage.removeItem.mockImplementation((name) => storage.delete(name));
  vi.stubEnv('DEV', true);
  vi.stubEnv('VITE_FIREBASE_ACCOUNT_PREVIEW', 'true');
  vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'true');
  session = await import('../../../source/services/accountSession');
  observer = session.observeSession(hide, publish);
});
afterEach(() => {
  observer.stop();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Account preview handoff', () => {
  // Test Case 1: do not bind an unmarked cache to the current Auth identity
  it('quarantines an unmarked cache before starting Firestore', async () => {
    databases.mockResolvedValue([{ name: 'firestore/test/demo-test/main' }]);
    await observer.refresh();
    expect(publish).toHaveBeenCalledWith(true);
    expect(storage.has(key)).toBe(false);
    await expect(session.openAccountSession('A')).rejects.toThrow();
    expect(sdk.initializeFirestore).not.toHaveBeenCalled();
  });
  // Test Case 2: an uncoordinated login invalidates outstanding handles until the original owner returns
  it('invalidates the retired generation even after the same UID returns', async () => {
    await observer.refresh();
    const first = await session.openAccountSession('A');
    const dispatch = vi.fn();
    auth.currentUser = { uid: 'B' };
    await observer.refresh();
    expect(hide).toHaveBeenCalledBefore(sdk.terminate);
    expect(publish).toHaveBeenLastCalledWith(true);
    await expect(session.openAccountSession('B')).rejects.toThrow();
    await session.changeSession(
      'B',
      vi.fn(),
      async () => {
        auth.currentUser = { uid: 'A' };
      },
      true
    );
    await observer.refresh();
    await expect(first.admit(dispatch)).rejects.toThrow();
    expect(dispatch).not.toHaveBeenCalled();
    expect((await session.openAccountSession('A')).active()).toBe(true);
    expect(sdk.clearIndexedDbPersistence).not.toHaveBeenCalled();
  });
  // Test Case 3: both recovery records and sibling drafts independently veto destructive cleanup
  it('blocks redemption and sign-out while another tab owns unresolved input', async () => {
    await observer.refresh();
    const logout = vi.fn(),
      login = vi.fn();
    denied.add(key + ':draft');
    await expect(session.changeSession('A', logout, login)).rejects.toThrow();
    denied.clear();
    sdk.hasUnresolved.mockResolvedValue(true);
    await expect(session.changeSession('A', logout, login)).rejects.toThrow();
    expect(login).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
    expect(sdk.clearIndexedDbPersistence).not.toHaveBeenCalled();
  });
  // Test Case 4: abort a handoff when a new draft appears while the SDK drains
  it('checks again after termination and resumes the original owner after interruption', async () => {
    await observer.refresh();
    sdk.terminate.mockImplementation(async () => {
      denied.add(key + ':draft');
    });
    await expect(session.changeSession('A', vi.fn())).rejects.toThrow();
    expect(storage.get(key + ':stop')).toBe('A');
    expect(sdk.clearIndexedDbPersistence).not.toHaveBeenCalled();
    await observer.refresh();
    expect(storage.has(key + ':stop')).toBe(false);
    expect((await session.openAccountSession('A')).active()).toBe(true);
  });
  // Test Case 5: keep guest accessible when the old account was cleared but the new link expired
  it('returns to guest if redemption fails after sign-out', async () => {
    await observer.refresh();
    const logout = vi.fn(async () => {
      auth.currentUser = null;
    });
    const login = vi.fn(async () => {
      throw new Error('expired');
    });
    await expect(session.changeSession('A', logout, login)).rejects.toThrow('expired');
    expect(sdk.terminate).toHaveBeenCalledBefore(sdk.clearIndexedDbPersistence);
    expect(sdk.clearIndexedDbPersistence).toHaveBeenCalledBefore(logout);
    expect(logout).toHaveBeenCalledBefore(login);
    await observer.refresh();
    expect(storage.get(key)).toBe('');
    expect(storage.has(key + ':stop')).toBe(false);
    expect(publish).toHaveBeenLastCalledWith(false);
  });
  // Test Case 6: Google needs a pre-granted lease and a synchronous user gesture
  it('requires a clean reservation and invokes the popup before yielding', async () => {
    auth.currentUser = null;
    await observer.refresh();
    const login = vi.fn();
    await expect(session.popup(login)).rejects.toThrow();
    expect(login).not.toHaveBeenCalled();
    const ready = vi.fn();
    const cancel = session.reservePopup(ready);
    expect(ready).toHaveBeenCalledWith(true);
    const attempt = session.popup(login);
    expect(login).toHaveBeenCalledOnce();
    await attempt;
    cancel();
  });
});

// Test Case 7: reject unconfirmed callback redemption even if Auth matches the last displayed UID
it('rejects a foreign callback before it changes the shared Auth session', async () => {
  await observer.refresh();
  auth.currentUser = { uid: 'B' };
  await observer.refresh();
  const login = vi.fn(async () => {
    auth.currentUser = { uid: 'C' };
  });
  await expect(session.changeSession('B', vi.fn(), login)).rejects.toThrow();
  expect(login).not.toHaveBeenCalled();
  expect(auth.currentUser.uid).toBe('B');
  expect(storage.get(key)).toBe('A');
});

// Test Case 8: the sibling still sees A after the initiating tab has finished logout
it('does not readmit a stale UID after a completed sign-out', async () => {
  await observer.refresh();
  await session.changeSession('A', async () => {
    auth.currentUser = null;
  });
  await observer.refresh();
  auth.currentUser = { uid: 'A' };
  await observer.refresh();
  await expect(session.openAccountSession('A')).rejects.toThrow();
  expect(publish).toHaveBeenLastCalledWith(true);
  auth.currentUser = null;
  await observer.refresh();
  expect(publish).toHaveBeenLastCalledWith(false);

  // Auth persisted the next login, but the tab closed before ownership was recorded.
  auth.currentUser = { uid: 'B' };
  await observer.refresh();
  expect(publish).toHaveBeenLastCalledWith(true);
  const login = vi.fn(async () => {
    auth.currentUser = { uid: 'B' };
  });
  databases.mockResolvedValue([{ name: 'firestore/test/demo-test/main' }]);
  await expect(session.changeSession('B', vi.fn(), login, true)).rejects.toThrow();
  expect(login).not.toHaveBeenCalled();
  databases.mockResolvedValue([]);
  await session.changeSession('B', vi.fn(), login, true);
  expect(login).toHaveBeenCalledOnce();
  await observer.refresh();
  expect(publish).toHaveBeenLastCalledWith(false);
  expect((await session.openAccountSession('B')).active()).toBe(true);
});

/** Provide a locally controlled receiver for a sibling's notification.
 * @returns {object} Channel with a message handler and tracked cleanup.
 */
function mockBroadcastChannel() {
  const channel = { onmessage: null, close: vi.fn() };
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      /** @returns {object} The channel controlled by this test. */
      constructor() {
        return channel;
      }
    }
  );
  return channel;
}

// Test Case 9: An idle popup yields and queues again behind its sibling
it('yields and requeues an idle popup reservation on a sibling handoff', async () => {
  auth.currentUser = null;
  await observer.refresh();
  const channel = mockBroadcastChannel();
  const ready = vi.fn();
  const cancel = session.reservePopup(ready);
  channel.onmessage();
  await vi.waitFor(() => expect(ready.mock.calls).toEqual([[true], [false], [true]]));
  cancel();
  await vi.waitFor(() => expect(channel.close).toHaveBeenCalledOnce());
});

// Test Case 10: Once Google actually starts, a sibling cannot release its operation
it('holds the Google reservation throughout an active popup', async () => {
  auth.currentUser = null;
  await observer.refresh();
  const channel = mockBroadcastChannel();
  const ready = vi.fn();
  const cancel = session.reservePopup(ready);
  const { promise, resolve } = Promise.withResolvers();
  const attempt = session.popup(() => promise);
  channel.onmessage();
  await Promise.resolve();
  expect(channel.close).not.toHaveBeenCalled();
  expect(ready).toHaveBeenLastCalledWith(true);
  resolve();
  await attempt;
  await vi.waitFor(() => expect(channel.close).toHaveBeenCalledOnce());
  cancel();
});
