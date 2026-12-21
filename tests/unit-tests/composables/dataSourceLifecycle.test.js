import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';

import { useAccountChecklists } from '../../../source/composables/useAccountChecklists';
import { usePackingLists } from '../../../source/composables/usePackingLists';
import { useTemplates } from '../../../source/composables/useTemplates';
import { DataService } from '../../../source/services/dataService';
import { ServiceEvents } from '../../../source/services/serviceEvents';

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

/** A manually controlled async boundary, without timing assumptions.
 * @returns {object} Promise with explicit resolution and rejection controls.
 */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/**
 * Provide an immutable source instance with observable IO and an explicit local view.
 * @param {string} id - Source identity for the fixture.
 * @returns {object} Service and its local data fixture.
 */
function source(id) {
  const service = new DataService();
  const data = { checklists: [{ id, name: id, order: 0 }], categories: [], items: [] };
  service.getData = vi.fn(async () => data);
  service.getChecklists = vi.fn(async () => data.checklists);
  service.getCategories = vi.fn(async () => []);
  service.getItems = vi.fn(async () => []);
  service.setLastOpenedChecklistId = vi.fn();
  const subscribe = service.subscribe.bind(service);
  service.subscribe = vi.fn((listener) => subscribe(listener));
  service.dispose = vi.fn(service.dispose.bind(service));
  return { service, data };
}

/**
 * Mount a real composable scope so teardown runs through the Vue lifecycle.
 * @param {object} service - Service owned by the mounted scope.
 * @returns {object} Wrapper and composable API.
 */
function packingScope(service) {
  let api;
  const wrapper = mount({
    setup() {
      api = usePackingLists(service);
      return () => null;
    },
  });
  return { wrapper, api };
}

describe('immutable source scopes', () => {
  // Test Case 1: ignores results when disposal falls between the load wrapper and its consumer
  it('ignores results when disposal falls between the load wrapper and its consumer', async () => {
    const a = source('A');
    const waiting = deferred();
    a.service.getChecklists.mockReturnValue(waiting.promise);
    const { api } = packingScope(a.service);
    const request = api.getChecklists();
    // The loader's await resumes first, then this disposal, then its consumer.
    const teardown = waiting.promise.then(() => api.dispose());
    waiting.resolve(a.data.checklists);
    await Promise.all([request, teardown]);
    expect(api.checklists.value).toEqual([]);
    expect(api.selectedChecklistId.value).toBeNull();
    expect(api.isLoading.value).toBe(false);
    expect(api.error.value).toBeNull();
  });

  for (const method of ['initialize', 'getChecklists']) {
    // Test Cases 2–5: Exercise each input variant.
    it.each(['resolve', 'reject'])(
      `ignores a disposed source's delayed ${method} %s, including errors and history`,
      async (outcome) => {
        const a = source('A');
        const waiting = deferred();
        const read = method === 'initialize' ? 'getData' : 'getChecklists';
        a.service[read].mockReturnValue(waiting.promise);
        const first = packingScope(a.service);
        const request = first.api[method]();
        const staleCallback = a.service.subscribe.mock.calls[0][0];
        expect(first.api.isLoading.value).toBe(true);
        first.wrapper.unmount();
        const writesAtTeardown = a.service.setLastOpenedChecklistId.mock.calls.length;
        const b = source('B');
        const second = packingScope(b.service);
        await second.api.initialize();
        if (outcome === 'resolve')
          waiting.resolve(method === 'initialize' ? a.data : a.data.checklists);
        else waiting.reject(Object.assign(new Error('Old error'), { code: 'corrupt' }));
        await request;
        staleCallback({
          type: 'committed',
          receipt: { id: 'old', local: 'persisted', remote: 'not-applicable' },
          history: { checklistId: 'A' },
        });
        staleCallback({ type: 'external-change' });
        await flushPromises();
        expect(first.api.checklists.value).toEqual([]);
        expect(first.api.error.value).toBeNull();
        expect(first.api.isLoading.value).toBe(false);
        expect(first.api.canUndoPackingChange.value).toBe(false);
        expect(first.api.lastWrite.value).toBeNull();
        expect(a.service.setLastOpenedChecklistId).toHaveBeenCalledTimes(writesAtTeardown);
        expect(a.service.dispose).toHaveBeenCalledOnce();
        expect(second.api.checklists.value.map((value) => value.id)).toEqual(['B']);
        expect(second.api.selectedChecklistId.value).toBe('B');
        expect(second.api.error.value).toBeNull();
        expect(second.api.isLoading.value).toBe(false);
        expect(second.api.canUndoPackingChange.value).toBe(false);
      }
    );
  }

  // Test Cases 6–7: does not revive a disposed scope when an issued mutation later %s
  it.each(['resolve', 'reject'])(
    'does not revive a disposed scope when an issued mutation later %s',
    async (outcome) => {
      const a = source('A');
      const first = packingScope(a.service);
      await first.api.initialize();
      const waiting = deferred();
      a.service.updateChecklist = vi.fn(() => waiting.promise);
      const request = first.api.updateChecklist({ id: 'A', name: 'Edited' });
      first.wrapper.unmount();
      if (outcome === 'resolve') waiting.resolve({ id: 'A', name: 'Edited', order: 0 });
      else waiting.reject(Object.assign(new Error('Old mutation failed'), { code: 'quota' }));
      expect(await request).toBeNull();
      expect(first.api.operationError.value).toBeNull();
      expect(first.api.error.value).toBeNull();
      expect(first.api.checklists.value).toEqual([]);
      expect(a.service.getChecklists).not.toHaveBeenCalled();
      expect(a.service.updateChecklist).toHaveBeenCalledOnce();
    }
  );

  // Test Case 8: allows local mutation completion while remote confirmation is pending and correlates later receipts
  it('allows local mutation completion while remote confirmation is pending and correlates later receipts', async () => {
    const a = source('A');
    const { api } = packingScope(a.service);
    await api.initialize();
    let next = 0;
    a.service.updateChecklist = vi.fn(async (change) => {
      a.data.checklists = [{ ...a.data.checklists[0], ...change }];
      a.service.publish({
        type: 'committed',
        receipt: { id: String(++next), local: 'persisted', remote: 'pending' },
      });
      return a.data.checklists[0];
    });
    expect(await api.updateChecklist({ id: 'A', name: 'First' })).toMatchObject({ name: 'First' });
    expect(api.lastWrite.value.remote).toBe('pending');
    expect(api.isLoading.value).toBe(false);
    expect(await api.updateChecklist({ id: 'A', name: 'Second' })).toMatchObject({
      name: 'Second',
    });
    a.service.publish({
      type: 'persistence',
      receipt: { id: '1', local: 'persisted', remote: 'acknowledged' },
    });
    expect(api.lastWrite.value).toMatchObject({ id: '2', remote: 'pending' });
    a.service.publish({
      type: 'persistence',
      receipt: {
        id: '2',
        local: 'persisted',
        remote: 'rejected',
        error: { code: 'permission-denied', message: 'Denied' },
      },
    });
    expect(api.lastWrite.value.remote).toBe('rejected');
    expect(api.operationError.value).toBeNull();
    expect(api.checklists.value[0].name).toBe('Second');
  });

  // Test Cases 9–10: keeps template reads synchronous and ignores a delayed save %s after disposal
  it.each(['resolve', 'reject'])(
    'keeps template reads synchronous and ignores a delayed save %s after disposal',
    async (outcome) => {
      const service = new ServiceEvents();
      service.getTemplates = vi.fn(() => [{ id: 'template', name: 'Original' }]);
      const waiting = deferred();
      service.createFromChecklist = vi.fn(() => waiting.promise);
      const callback = vi.fn();
      let api;
      const wrapper = mount({
        setup() {
          api = useTemplates(callback, service);
          return () => null;
        },
      });
      expect(api.loadTemplates()).toBe(true);
      const request = api.saveAsTemplate('A', 'Edited');
      wrapper.unmount();
      if (outcome === 'resolve') waiting.resolve({ id: 'new', name: 'Edited' });
      else waiting.reject(new Error('Old save failed'));
      expect(await request).toBeNull();
      service.publish({
        type: 'committed',
        receipt: { id: 'old', local: 'persisted', remote: 'not-applicable' },
      });
      expect(api.templates.value).toEqual([]);
      expect(api.error.value).toBeNull();
      expect(api.operationError.value).toBeNull();
      expect(callback).not.toHaveBeenCalled();
      expect(service.getTemplates).toHaveBeenCalledOnce();
      expect(api.loadTemplates()).toBe(false);
    }
  );
});

describe('account checklist source scopes', () => {
  const setupAccount = () => {
    const subscriptions = [];
    const rename = vi.fn();
    const subscribe = vi.fn((receive, fail) => {
      const stop = vi.fn();
      subscriptions.push({ receive, fail, stop });
      return stop;
    });
    const scope = effectScope();
    const account = scope.run(() =>
      useAccountChecklists(async (uid) => ({
        selectionKey: `test:${uid}`,
        subscribe,
        rename,
      }))
    );
    return { account, rename, scope, subscriptions };
  };

  // Test Case 11: keeps one reader across retries and ignores retired callbacks
  it('keeps one reader across retries and ignores retired callbacks', async () => {
    vi.useFakeTimers();
    const { account, scope, subscriptions } = setupAccount();
    try {
      account.setAccount('A');
      await flushPromises();
      vi.advanceTimersByTime(8_000);
      expect(account.readState.value).toBe('waiting');
      await account.retryRead();
      expect(subscriptions[0].stop).toHaveBeenCalledOnce();
      subscriptions[0].receive([]);
      expect(account.readState.value).toBe('loading');
      subscriptions[1].receive([]);
      expect(account.readState.value).toBe('ready');
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });

  // Test Case 12: protects a rejected edit through an external UID change
  it('protects a rejected edit through an external UID change', async () => {
    const { account, rename, scope, subscriptions } = setupAccount();
    const write = deferred();
    rename.mockReturnValueOnce(write.promise);
    const row = { id: 'list-a', name: 'List A', order: 0 };
    try {
      account.setAccount('A');
      await flushPromises();
      subscriptions[0].receive([row]);
      const rawDraft = '  Draft A  ';
      account.editName(row.id, rawDraft);
      const saving = account.rename(row.id, 'Draft A');
      expect(account.edit.value.state).toBe('pending');
      await expect(account.rename(row.id, 'Duplicate')).resolves.toBe(false);
      expect(rename).toHaveBeenCalledExactlyOnceWith(row.id, 'Draft A');

      account.setAccount('B');
      await flushPromises();
      const rowB = { id: 'list-b', name: 'List B', order: 0 };
      subscriptions[1].receive([rowB]);
      subscriptions[0].receive([row]);
      write.reject(new Error('permission-denied'));
      await expect(saving).resolves.toBe(false);
      expect(account.edit.value).toBeUndefined();
      expect(account.rows.value).toEqual([rowB]);

      account.setAccount('A');
      await flushPromises();
      subscriptions[2].receive([row]);
      expect(account.edit.value).toMatchObject({ name: rawDraft, state: 'rejected' });
      account.discardEdit();
      expect(account.edit.value).toBeUndefined();
    } finally {
      scope.stop();
      sessionStorage.clear();
    }
  });

  // Test Case 13: uses a separate account selection when several rows are confirmed
  it('uses a separate account selection when several rows are confirmed', async () => {
    const { account, scope, subscriptions } = setupAccount();
    try {
      const rows = [
        { id: 'earlier', order: 0 },
        { id: 'later', order: 1 },
      ];
      const guestPreference = localStorage.getItem('packingListLastOpenedChecklistId');
      account.setAccount('A');
      await flushPromises();
      subscriptions[0].receive(rows);
      account.select('earlier');
      account.setAccount('B');
      await flushPromises();
      subscriptions[1].receive(rows);
      expect(account.selectedId.value).toBe('later');
      account.setAccount('A');
      await flushPromises();
      subscriptions[2].receive(rows);
      expect(account.selectedId.value).toBe('earlier');
      expect(localStorage.getItem('packingListLastOpenedChecklistId')).toBe(guestPreference);
    } finally {
      scope.stop();
      sessionStorage.clear();
    }
  });
});
