import type { Firestore } from 'firebase/firestore';
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  waitForPendingWrites,
} from 'firebase/firestore';

import { hasUnresolved } from './accountRecovery';
import { getFirebaseClient } from './firebaseClient';

export const accountPreview =
  import.meta.env.DEV &&
  import.meta.env.VITE_FIREBASE_ACCOUNT_PREVIEW === 'true' &&
  import.meta.env.VITE_FIREBASE_USE_EMULATORS === 'true';
const blocked = () =>
  Object.assign(new Error('Account handoff blocked'), { code: 'account/handoff-blocked' });
const environment = () => {
  const { auth } = getFirebaseClient();
  const project = auth.app.options.projectId;
  if (
    !accountPreview ||
    !project?.startsWith('demo-') ||
    auth.emulatorConfig?.host !== '127.0.0.1' ||
    auth.emulatorConfig.port !== 9099 ||
    !navigator.locks
  )
    throw blocked();
  const key = 'packingListAccount:' + project;
  return { auth, project, key };
};
const uid = () => environment().auth.currentUser?.uid ?? null;
const gate = <T>(action: () => Promise<T>) => navigator.locks.request(environment().key, action);
const owner = () => localStorage.getItem(environment().key);
const stopping = () => localStorage.getItem(environment().key + ':stop') !== null;
const setOwner = (value: string | null) => {
  const { key } = environment();
  if (value) localStorage.setItem(key, value);
  else localStorage.removeItem(key);
};

// Never assume a missing marker means an empty profile. Check before any SDK startup.
const checkEmpty = async () => {
  const { auth, project } = environment();
  const prefix = 'firestore/' + auth.app.name + '/' + project + '/';
  if (
    (await window.indexedDB.databases()).some((entry) => entry.name?.startsWith(prefix)) ||
    (await hasUnresolved(project))
  )
    throw blocked();
};

// Shared leases disappear with their page. An exclusive lease proves all live pages released.
const lease = (suffix: string) =>
  new Promise<() => void>((resolve, reject) => {
    void navigator.locks
      .request(
        environment().key + suffix,
        { mode: 'shared' },
        () => new Promise<void>((release) => resolve(release))
      )
      .catch(reject);
  });
let draft: Promise<() => void> | undefined;
export const setAccountDraft = (dirty: boolean) => {
  if (dirty) draft ??= lease(':draft');
  else {
    void draft?.then((release) => release());
    draft = undefined;
  }
};
const checkClean = async () => {
  const { key, project } = environment();
  if (
    draft ||
    (await hasUnresolved(project)) ||
    !(await navigator.locks.request(key + ':draft', { ifAvailable: true }, (lock) => Boolean(lock)))
  )
    throw blocked();
};

let current: { db: Firestore; uid: string; release: () => void } | undefined;
let closed = Promise.resolve();
let mask: (() => void) | undefined;
const retire = () => {
  const previous = current;
  current = undefined;
  mask?.();
  if (previous) closed = terminate(previous.db).then(previous.release);
  return closed;
};
const start = async (account: string) => {
  await closed;
  if (uid() !== account || owner() !== account || stopping()) throw blocked();
  if (!current) {
    const release = await lease(':sdk');
    try {
      if (uid() !== account) throw blocked();
      const db = initializeFirestore(environment().auth.app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
      current = { db, uid: account, release };
    } catch (cause) {
      release();
      throw cause;
    }
  }
  if (current.uid !== account) throw blocked();
  return current;
};

/** Open a generation-bound source. Run only durable input capture and SDK dispatch under the gate.
 * @param account - Authenticated owner.
 * @returns A database handle and guards invalidated by retirement.
 */
export async function openAccountSession(account: string) {
  return gate(async () => {
    const session = await start(account);
    const active = () => {
      try {
        return current === session && uid() === account && owner() === account && !stopping();
      } catch {
        return false;
      }
    };
    const admit = <T>(action: () => Promise<T>) =>
      gate(async () => {
        if (!active()) throw blocked();
        return action();
      });
    return { db: session.db, active, admit };
  });
}

// The gate is released by the browser on interruption. Only the original UID may resume
// with a stop marker. After a confirmed clear, even a failed sign-in can return to guest.
export const observeSession = (hide: () => void, publish: (quarantined: boolean) => void) => {
  const { key } = environment();
  mask = hide;
  let revision = 0;
  let initialized = false;
  const refresh = () => {
    initialized = true;
    const version = ++revision;
    if (current && current.uid !== uid()) void retire().catch(() => {});
    return gate(async () => {
      if (version !== revision) return;
      await closed;
      const observed = uid();
      const previous = owner();
      if (previous && previous !== observed) throw blocked();
      if (!previous) {
        await checkEmpty();
        if (observed !== uid() || version !== revision) return;
        // Empty string is an explicit logout. A sibling can still see its old
        // Auth user until the SDK delivers the corresponding sign-out event.
        if (previous === '' && observed) throw blocked();
        if (observed) setOwner(observed);
      }
      if (stopping()) localStorage.removeItem(key + ':stop');
      if (version === revision) publish(false);
    }).catch(() => {
      if (version !== revision) return;
      void retire().catch(() => {});
      publish(true);
    });
  };
  const changed = (event: StorageEvent) => {
    if (event.key === key + ':stop' && event.newValue) {
      clearSelection(event.newValue);
      void retire().catch(() => {});
    }
    if (initialized && (event.key === key + ':stop' || event.key === key || event.key === null))
      void refresh();
  };
  window.addEventListener('storage', changed);
  return {
    refresh,
    stop: () => {
      revision++;
      mask = undefined;
      window.removeEventListener('storage', changed);
    },
  };
};

const clearSelection = (account: string) => {
  try {
    window.sessionStorage.removeItem(
      'packingListAccountSelection:' + environment().project + ':' + account
    );
  } catch {
    // Session selection is optional. It cannot unlock any cached content.
  }
};
const clearSession = async (account: string) => {
  const { key } = environment();
  await checkClean();
  const { db } = await start(account);
  await Promise.race([
    waitForPendingWrites(db),
    new Promise<never>((_, reject) => setTimeout(() => reject(blocked()), 3000)),
  ]);
  localStorage.setItem(key + ':stop', account);
  await retire();
  await navigator.locks.request(
    key + ':sdk',
    { signal: window.AbortSignal.timeout(4000) },
    async () => {
      await checkClean();
      if (uid() !== account || owner() !== account) throw blocked();
      await clearIndexedDbPersistence(db);
      clearSelection(account);
      setOwner(null);
    }
  );
};

let reservation: (() => void) | undefined;
export const reservePopup = (ready: (available: boolean) => void) => {
  const { key } = environment();
  const channel = new BroadcastChannel(key + ':auth-reservation');
  let listening = true;
  let controller: AbortController | undefined;

  void (async () => {
    try {
      while (listening) {
        const request = new window.AbortController();
        controller = request;
        let held: (() => void) | undefined;
        let yielded = false;
        channel.onmessage = () => {
          // popup() keeps ownership when it has already started the SDK call.
          if (held && reservation !== held) return;
          yielded = true;
          request.abort();
        };
        await navigator.locks
          .request(key + ':auth', { signal: request.signal }, async () => {
            if (request.signal.aborted || owner() || stopping() || uid()) return;
            await new Promise<void>((release) => {
              held = release;
              reservation = release;
              request.signal.addEventListener(
                'abort',
                () => {
                  if (reservation === release) releasePopup();
                },
                { once: true }
              );
              ready(true);
            });
          })
          .catch(() => {});
        if (listening) ready(false);
        // The Email request is already queued. If it fails without changing
        // identity, give this still-open dialog its Google action back.
        if (!yielded) break;
      }
    } finally {
      channel.close();
    }
  })();

  return () => {
    listening = false;
    controller?.abort();
  };
};
const releasePopup = () => {
  reservation?.();
  reservation = undefined;
};
export const popup = async (action: () => Promise<void>) => {
  if (!reservation || owner() || uid() || stopping()) throw blocked();
  const release = reservation;
  reservation = undefined;
  try {
    await action();
    await gate(async () => {
      const account = uid();
      if (owner() || !account) return;
      await checkEmpty();
      if (uid() !== account) throw blocked();
      setOwner(account);
    });
  } finally {
    release();
  }
};

export const changeSession = async (
  expected: string | null | undefined,
  logout: () => Promise<void>,
  login?: () => Promise<void>,
  confirmedReturn = false
) => {
  const { key } = environment();
  releasePopup();
  const perform = async (lock: Lock | null) => {
    if (!lock) return false;
    await gate(async () => {
      if (uid() !== expected) throw blocked();
      const previous = owner();
      if (previous && previous !== expected) {
        // Never clear or initialize under a foreign UID. Reauthentication is the only exit.
        if (!login || !confirmedReturn) throw blocked();
        await login();
        if (uid() !== previous) throw blocked();
        return;
      }
      if (confirmedReturn) {
        // An explicit sign-in can be interrupted after Auth persists the user
        // but before this tab claims the empty profile. Never auto-admit it.
        if (previous !== '' || !expected || !login) throw blocked();
        await checkEmpty();
        await checkClean();
        if (uid() !== expected) throw blocked();
        await login();
        const account = uid();
        if (!account) throw blocked();
        setOwner(account);
        return;
      }
      if (previous) {
        try {
          await clearSession(previous);
        } catch {
          throw blocked();
        }
        if (uid() !== expected) throw blocked();
        await logout();
        localStorage.setItem(key, '');
      } else await checkEmpty();
      if (uid()) throw blocked();
      if (login) {
        await login();
        setOwner(uid());
      }
    });
    return true;
  };
  const authLock = key + ':auth';
  if (await navigator.locks.request(authLock, { ifAvailable: true }, perform)) return;
  if (!login) throw blocked();

  // A sibling may be showing an idle Google button. Ask those tabs to yield,
  // while keeping the same exclusive lock for every real auth operation.
  const channel = new BroadcastChannel(key + ':auth-reservation');
  const signal = window.AbortSignal.timeout(1500);
  try {
    const acquired = navigator.locks.request(authLock, { signal }, perform);
    channel.postMessage(null);
    if (!(await acquired)) throw blocked();
  } catch (cause) {
    if (signal.aborted && cause === signal.reason) throw blocked();
    throw cause;
  } finally {
    channel.close();
  }
};
