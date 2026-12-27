import { type Firestore, waitForPendingWrites } from 'firebase/firestore';

export interface AccountCommand {
  listId: string;
  kind: 'root' | 'category' | 'item';
  id: string;
  create: boolean;
  label?: string;
  fields: {
    name?: string;
    quantity?: number;
    categoryId?: string;
    status?: 'packed' | 'pending' | 'unpacked';
    order?: number;
    startDate?: string;
    endDate?: string;
  };
}

export interface AccountReceipt extends AccountCommand {
  token: string;
  state: 'pending' | 'unknown' | 'rejected';
}

interface StoredReceipt extends AccountReceipt {
  uid: string;
}

const storeName = 'receipts';
const pendingLock = (token: string) => 'packingList:pending:' + token;
const databaseName = (project: string) => 'packingListRecovery:' + project;

// Each read/modify/write runs synchronously inside one transaction. A successful
// request alone is insufficient: the transaction may still abort (e.g. quota).
/** Commit each read-modify-write as one strict IndexedDB transaction. */
function transact<T>(
  project: string,
  change: (rows: StoredReceipt[], store: IDBObjectStore) => T
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(databaseName(project), 1);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName, { keyPath: 'token' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(storeName, 'readwrite', { durability: 'strict' });
        const store = tx.objectStore(storeName);
        const read = store.getAll();
        let result: T;
        read.onsuccess = () => {
          try {
            result = change(read.result, store);
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(result);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

/** Check every owner before allowing the shared SDK cache to be cleared. */
export function hasUnresolved(projectId: string): Promise<boolean> {
  return transact(projectId, (rows) => rows.length > 0);
}

const sameTarget = (previous: AccountCommand, next: AccountCommand) =>
  previous.listId === next.listId && previous.kind === next.kind && previous.id === next.id;

/** Keep every independent field on the original token for its eventual ACK. */
export function remainingPatchFields(previous: AccountCommand, next: AccountCommand) {
  if (previous.create || next.create || !sameTarget(previous, next)) return previous.fields;
  return Object.fromEntries(
    Object.entries(previous.fields).filter(([key]) => !Object.hasOwn(next.fields, key))
  );
}

/** Identify live SDK promises across documents on this origin. */
async function heldLocks() {
  const { held } = await navigator.locks.query();
  return new Set(held?.map((lock) => lock.name));
}

/** Bind unresolved input to the project and original authenticated user. */
export function accountRecovery(db: Firestore, uid: string, active: () => boolean) {
  const project = db.app.options.projectId!;
  const name = databaseName(project);
  const check = () => {
    if (!active()) throw new Error('Account scope changed');
  };
  const notify = () => {
    const channel = new BroadcastChannel(name);
    channel.postMessage(null);
    channel.close();
  };
  const get = async (token: string) => {
    check();
    const row = await transact(project, (rows) =>
      rows.find((item) => item.uid === uid && item.token === token)
    );
    check();
    if (!row) throw new Error('Receipt unavailable');
    return row;
  };

  // Keep a liveness lock until the SDK promise settles. Other tabs can then
  // distinguish a live writer from a lost promise without any wall-clock lease.
  /** Return after durable admission and dispatch while the SDK owns delivery. */
  async function submit(command: AccountCommand, send: () => Promise<void>, retry?: string) {
    check();
    const token = crypto.randomUUID();
    await new Promise<void>((resolve, reject) => {
      void navigator.locks
        .request(pendingLock(token), async () => {
          check();
          await transact(project, (rows, store) => {
            check();
            if (retry) {
              const original = rows.find((row) => row.token === retry && row.uid === uid);
              if (
                !original ||
                original.state !== 'rejected' ||
                !sameTarget(original, command) ||
                original.create !== command.create ||
                Object.keys(command.fields).length !== Object.keys(original.fields).length ||
                Object.keys(command.fields).some((key) => !Object.hasOwn(original.fields, key))
              ) {
                throw new Error('Stale retry');
              }
              store.delete(retry);
            }
            for (const row of rows) {
              if (row.uid !== uid || row.token === retry) continue;
              const fields = remainingPatchFields(row, command);
              const count = Object.keys(fields).length;
              if (count === 0) store.delete(row.token);
              else if (count < Object.keys(row.fields).length) store.put({ ...row, fields });
            }
            store.add({ ...command, uid, token, state: 'pending' });
          });
          check();
          const ack = send();
          resolve();
          notify();
          // terminate() can leave outstanding writes unsettled indefinitely.
          // A retired generation must release its lock so its owner can recover.
          let monitor: ReturnType<typeof setInterval> | undefined;
          const retired = new Promise<null>((release) => {
            monitor = setInterval(() => {
              if (!active()) release(null);
            }, 1000);
          });
          const result = ack.then(
            () => 'confirmed',
            (reason: unknown) => {
              const code = (reason as { code?: string })?.code;
              return code &&
                [
                  'permission-denied',
                  'invalid-argument',
                  'not-found',
                  'failed-precondition',
                ].includes(code)
                ? 'rejected'
                : 'unknown';
            }
          );
          const state = await Promise.race([result, retired]).finally(() => clearInterval(monitor));
          if (!state || !active()) return;
          await transact(project, (rows, store) => {
            const row = rows.find((item) => item.uid === uid && item.token === token);
            if (!row) return;
            if (state === 'confirmed') store.delete(token);
            else store.put({ ...row, state });
          });
        })
        .catch(reject)
        .finally(notify);
    });
  }

  /** Refresh from storage on notifications without replaying any command. */
  function subscribe(receive: (rows: AccountReceipt[]) => void, fail: () => void) {
    check();
    const channel = new BroadcastChannel(name);
    let closed = false;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let draining = false;
    const current = () => !closed && active();
    const refresh = async () => {
      if (!current()) return;
      clearTimeout(timer);
      const attempt = ++generation;
      try {
        const rows = await transact(project, (all) => all.filter((row) => row.uid === uid));
        const held = await heldLocks();
        if (!current() || attempt !== generation) return;
        receive(
          rows.map(({ id, kind, listId, create, label, fields, token, state }) => ({
            id,
            kind,
            listId,
            create,
            label,
            fields,
            token,
            state,
          }))
        );
        const pending = rows.filter((row) => row.state === 'pending');
        if (pending.length) timer = setTimeout(refresh, 2000);
        const lost = pending.filter((row) => !held.has(pendingLock(row.token)));
        if (!lost.length || draining) return;
        // A drained SDK queue proves only that the operation is no longer
        // pending. Preserve its original input until the owner reviews it.
        draining = true;
        try {
          await waitForPendingWrites(db);
          if (!current()) return;
          await transact(project, (all, store) => {
            for (const row of all) {
              if (row.state === 'pending' && lost.some((item) => item.token === row.token))
                store.put({ ...row, state: 'unknown' });
            }
          });
          notify();
        } finally {
          draining = false;
        }
      } catch {
        if (current()) fail();
      }
    };
    channel.onmessage = refresh;
    void refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
      channel.close();
    };
  }

  /** Require an explicit decision on an exact non-pending receipt. */
  async function discard(token: string) {
    check();
    await transact(project, (rows, store) => {
      check();
      if (!rows.some((row) => row.uid === uid && row.token === token && row.state !== 'pending'))
        throw new Error('Cannot discard receipt');
      store.delete(token);
    });
    notify();
  }

  return { submit, get, subscribe, discard };
}
