import { afterEach, expect, it, vi } from 'vitest';

import { accountRecovery } from '../../../source/services/accountRecovery';

afterEach(() => vi.unstubAllGlobals());

/**
 * Simulate request success followed by either a transaction commit or an abort.
 * @param abort - Force each transaction to abort.
 * @returns Recovery client and access to committed records.
 */
function storage(abort = false) {
  let records = new Map();
  vi.stubGlobal('navigator', {
    locks: { request: async (_name, action) => action(), query: async () => ({ held: [] }) },
  });
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = vi.fn();
      close = vi.fn();
    }
  );
  vi.stubGlobal('indexedDB', {
    open: () => {
      let canceled = abort;
      const read = {};
      let staged;
      const store = {
        getAll: () => read,
        add: (row) => staged.set(row.token, row),
        put: (row) => staged.set(row.token, row),
        delete: (token) => staged.delete(token),
      };
      const tx = {
        objectStore: () => store,
        error: new Error('Quota exceeded'),
        abort: () => {
          canceled = true;
        },
      };
      const open = { result: { transaction: () => tx, close: () => {} } };
      queueMicrotask(() => {
        read.result = Array.from(records.values());
        staged = new Map(records);
        open.onsuccess();
        read.onsuccess();
        if (canceled) tx.onabort();
        else {
          records = staged;
          tx.oncomplete();
        }
      });
      return open;
    },
  });
  const recovery = accountRecovery(
    { app: { options: { projectId: 'demo-test' } } },
    'A',
    () => true
  );
  return { recovery, rows: () => Array.from(records.values()) };
}

const patch = { id: 'x', kind: 'item', listId: 'list', create: false, fields: { quantity: 2 } };

// Test Case 1: fail closed on abort
it('does not dispatch when IndexedDB aborts after a successful request', async () => {
  const { recovery, rows } = storage(true);
  const send = vi.fn();
  await expect(recovery.submit(patch, send)).rejects.toThrow('Quota exceeded');
  expect(send).not.toHaveBeenCalled();
  expect(rows()).toEqual([]);
});

// Test Case 2: bind acknowledgement to input version
it('ignores an old ACK and preserves the latest rejected input plus independent fields', async () => {
  const { recovery, rows } = storage();
  let acknowledge, reject;
  await recovery.submit(
    patch,
    () =>
      new Promise((resolve) => {
        acknowledge = resolve;
      })
  );
  await recovery.submit(
    { ...patch, fields: { quantity: 5 } },
    () =>
      new Promise((_, fail) => {
        reject = fail;
      })
  );
  await recovery.submit({ ...patch, fields: { name: 'shirt' } }, () =>
    Promise.reject({ code: 'permission-denied' })
  );
  expect(rows()).toHaveLength(2);
  const token = rows()[0].token;
  await expect(recovery.discard(token)).rejects.toThrow('Cannot discard');
  acknowledge();
  reject({ code: 'permission-denied' });
  await vi.waitFor(() => expect(rows().map((row) => row.state)).toEqual(['rejected', 'rejected']));
  expect((await recovery.get(token)).fields.quantity).toBe(5);
  await recovery.discard(token);
  expect(rows().map((row) => row.fields)).toEqual([{ name: 'shirt' }]);
});

const denied = () => Promise.reject({ code: 'permission-denied' });
const dates = {
  id: 'list',
  listId: 'list',
  kind: 'root',
  create: false,
  fields: { startDate: '2026-03-10', endDate: '2026-03-20' },
};
const later = { ...dates, fields: { endDate: '2026-03-25' } };

// Test Case 3: partial supersession while the original ACK is in flight
it('retains the first start date until its own ACK and the later end date after it', async () => {
  const { recovery, rows } = storage();
  const ack = Promise.withResolvers();
  await recovery.submit(dates, () => ack.promise);
  const token = rows()[0].token;
  await recovery.submit(later, denied);
  expect(await recovery.get(token)).toMatchObject({ fields: { startDate: '2026-03-10' } });
  expect(rows()[0].fields).toEqual({ startDate: '2026-03-10' });
  ack.resolve();
  await vi.waitFor(() =>
    expect(rows()).toEqual([expect.objectContaining({ fields: later.fields, state: 'rejected' })])
  );
});

// Test Case 4: a stale editing form cannot retry a superseded field
it('rejects a stale retry of both dates without losing either current input', async () => {
  const { recovery, rows } = storage();
  await recovery.submit(dates, denied);
  await vi.waitFor(() => expect(rows()[0].state).toBe('rejected'));
  const token = rows()[0].token;
  await recovery.submit(later, denied);
  const send = vi.fn();
  await expect(recovery.submit(dates, send, token)).rejects.toThrow('Stale retry');
  expect(send).not.toHaveBeenCalled();
  expect(rows().map((row) => row.fields)).toEqual([{ startDate: '2026-03-10' }, later.fields]);
});

// Test Case 5: overlapping edits by independent writers and a fresh subscriber
it('keeps one latest quantity and its local label across tabs and reload', async () => {
  const { recovery, rows } = storage();
  const tab = () =>
    accountRecovery({ app: { options: { projectId: 'demo-test' } } }, 'A', () => true);
  const ack = Promise.withResolvers();
  await recovery.submit(patch, () => ack.promise);
  navigator.locks.query = async () => ({
    held: [{ name: 'packingList:pending:' + rows()[0].token }],
  });
  const latest = { ...patch, fields: { quantity: 5 }, label: 'Shoes' };
  await tab().submit(latest, denied);
  expect(rows()).toHaveLength(1);
  ack.reject({ code: 'permission-denied' });
  await vi.waitFor(() => expect(rows()[0].state).toBe('rejected'));
  const receive = vi.fn();
  const stop = tab().subscribe(receive, vi.fn());
  await vi.waitFor(() =>
    expect(receive).toHaveBeenCalledWith([
      expect.objectContaining({ ...latest, state: 'rejected' }),
    ])
  );
  stop();
});

// Test Case 6: retrying a dependency must not consume the later edit
it('preserves a later quantity edit when retrying a rejected create', async () => {
  const { recovery, rows } = storage();
  const create = {
    ...patch,
    create: true,
    fields: { name: 'Bag', order: 1, quantity: 1, status: 'unpacked', categoryId: 'carry' },
  };
  await recovery.submit(create, denied);
  await recovery.submit(patch, denied);
  await vi.waitFor(() => expect(rows().map((row) => row.state)).toEqual(['rejected', 'rejected']));
  const [original, edit] = rows();
  expect(original.fields).toEqual(create.fields);
  await recovery.submit(create, () => Promise.resolve(), original.token);
  await vi.waitFor(() => expect(rows()).toEqual([edit]));
});
