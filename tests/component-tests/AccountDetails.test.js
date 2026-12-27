import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import AccountDetails, { hasDetailDraft } from '../../source/components/AccountDetails.vue';
import en from '../../source/locales/en.json';
import { retained } from '../../source/services/accountDrafts';

enableAutoUnmount(afterEach);
afterEach(() => retained.clear());

const category = { id: 'c', checklistId: 'l', name: 'Clothes', order: 1 };
const item = {
  id: 'i',
  checklistId: 'l',
  isPacked: false,
  isPending: false,
  name: 'Coat',
  categoryId: 'c',
  quantity: 1,
  order: 0,
};
const checklist = {
  id: 'l',
  name: 'Trip',
  order: 0,
  startDate: '2026-12-22',
  endDate: '2026-12-26',
};
let serial = 0;

/**
 * Capture the listener so each test controls when local snapshots arrive.
 * @param {string} selectionKey Account for this mount.
 * @returns {object} Editable view and source controls.
 */
function open(selectionKey = String(++serial)) {
  let receive;
  let reject;
  const stop = vi.fn();
  let id = 0;
  const source = {
    selectionKey,
    allocateId: () => 'fresh' + ++id,
    write: vi.fn(async () => {}),
    subscribeDetails: vi.fn((_, callback, fail) => {
      receive = callback;
      reject = fail;
      return stop;
    }),
  };
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
  const wrapper = mount(AccountDetails, {
    attachTo: document.body,
    props: { source, checklist },
    global: { plugins: [i18n], mocks: { $t: i18n.global.t } },
  });
  const publish = async (categories = [category], items = [item], complete = false) => {
    receive({ categories, items, complete, itemsConfirmed: complete });
    await nextTick();
  };
  const get = (id, within = wrapper) => within.get('[data-testid="' + id + '"]');
  return {
    get,
    wrapper,
    publish,
    stop,
    write: source.write,
    fail: () => reject(),
    currentListener: () => receive,
  };
}

const enter = async (input) => {
  await input.trigger('keydown', { key: 'Enter' });
  await flushPromises();
};
const escape = (input) => input.trigger('keyup', { key: 'Escape' });

describe('AccountDetails', () => {
  // Test Case 1: allow partial data edits
  it('patches known records, adds below known parents and never assumes partial data is empty', async () => {
    const { wrapper, get, publish, write } = open();
    await publish([], [item]);
    expect(wrapper.text()).toContain(en.account.incomplete);
    expect(wrapper.text()).toContain('Coat');
    await publish();
    expect(wrapper.find('input:not([type=checkbox])').exists()).toBe(false);
    expect(get('category-name').text()).toBe('Clothes');
    expect(get('item-name').text()).toBe('Coat');
    await get('checklist-name').trigger('click');
    await wrapper.get('#checklist-l-start-date').setValue('2026-12-23');
    await enter(wrapper.get('#checklist-l-start-date'));
    await get('item-name').trigger('click');
    await get('item-edit-input').setValue('Warm coat');
    await enter(get('item-edit-input'));
    await get('category-name').trigger('click');
    await get('category-name-input').setValue('Winter');
    await get('category-name-input').trigger('blur');
    await flushPromises();
    await get('add-item-button').trigger('click');
    await flushPromises();
    await get('item-edit-input').setValue('Boots');
    expect(write).toHaveBeenCalledTimes(3);
    await enter(get('item-edit-input'));
    expect(write.mock.calls.map(([row]) => row.fields)).toEqual([
      { startDate: '2026-12-23' },
      { name: 'Warm coat' },
      { name: 'Winter' },
      { name: 'Boots', categoryId: 'c', quantity: 1, status: 'unpacked', order: 1 },
    ]);
    expect(write.mock.calls[3][0]).toMatchObject({
      id: 'fresh1',
      listId: 'l',
      create: true,
      kind: 'item',
    });
    await publish([], [], true);
    expect(wrapper.text()).not.toContain(en.account.incomplete);
  });
  // Test Case 2: support continuous changes
  it('steps and toggles against the last input before snapshots catch up', async () => {
    const { get, publish, write } = open();
    await publish();
    expect(get('item-quantity-decrement').element.disabled).toBe(true);
    await get('item-quantity-increment').trigger('click');
    await get('item-quantity-increment').trigger('click');
    await get('item-pending-toggle').trigger('click');
    await get('item-pending-toggle').trigger('click');
    await get('item-checkbox').setValue(true);
    expect(write.mock.calls.map(([row]) => row.fields)).toEqual([
      { quantity: 2 },
      { quantity: 3 },
      { status: 'pending' },
      { status: 'unpacked' },
      { status: 'packed' },
    ]);
    await publish([category], [{ ...item, quantity: 3, isPacked: true }]);
    await publish([category], [{ ...item, quantity: 7, isPending: true }]);
    expect(get('item-quantity-value').text()).toBe('x7');
    expect(get('item-checkbox').element.checked).toBe(false);
  });
  // Test Case 3: retain over-limit input
  it('keeps over-limit rows and input while allowing additions to unaffected groups', async () => {
    const { get, publish, wrapper, write } = open();
    const categories = Array.from({ length: 21 }, (_, i) => ({ ...category, id: 'c' + i }));
    const items = Array.from({ length: 26 }, (_, i) => ({
      ...item,
      id: 'i' + i,
      categoryId: 'c0',
    }));
    await publish(categories.slice(0, 20), items.slice(0, 25));
    expect(get('add-category-button').element.disabled).toBe(true);
    expect(get('add-item-button', wrapper.get('[data-category-id="c0"]')).element.disabled).toBe(
      true
    );
    await publish(categories.slice(0, 19), items.slice(0, 24));
    await get('add-category-button').trigger('click');
    await flushPromises();
    await get('category-name-input').setValue('Extra');
    await publish(categories, items.slice(0, 24), true);
    expect(get('add-category-button').element.disabled).toBe(true);
    await enter(get('category-name-input'));
    expect(write).not.toHaveBeenCalled();
    expect(get('category-name-input').element.value).toBe('Extra');
    await escape(get('category-name-input'));
    expect(wrapper.findAll('[data-testid="category-card"]')).toHaveLength(21);
    const first = wrapper.get('[data-category-id="c0"]');
    await get('add-item-button', first).trigger('click');
    await flushPromises();
    await get('item-edit-input').setValue('Hat');
    await publish(categories, items, true);
    expect(get('add-item-button', first).element.disabled).toBe(true);
    await enter(get('item-edit-input'));
    expect(write).not.toHaveBeenCalled();
    expect(get('item-edit-input').element.value).toBe('Hat');
    await escape(get('item-edit-input'));
    expect(wrapper.findAll('[data-testid="item-row"]')).toHaveLength(26);
    const second = wrapper.get('[data-category-id="c1"]');
    await get('add-item-button', second).trigger('click');
    await flushPromises();
    await get('item-edit-input', second).setValue('Bag');
    await enter(get('item-edit-input', second));
    expect(write).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        fields: expect.objectContaining({ categoryId: 'c1', name: 'Bag' }),
      })
    );
  });
  // Test Case 4: protect failed saves
  it('isolates retained input after a failed local save and retires stale callbacks', async () => {
    const a = open('A');
    a.write.mockRejectedValueOnce(new Error('storage'));
    await a.publish();
    await a.get('add-category-button').trigger('click');
    await flushPromises();
    await a.get('category-name-input').setValue('Private');
    await enter(a.get('category-name-input'));
    expect(a.wrapper.text()).toContain(en.account.storageFailed);
    expect(a.wrapper.emitted('dirty').at(-1)).toEqual([true]);
    a.wrapper.unmount();
    expect(a.stop).toHaveBeenCalledOnce();
    expect(hasDetailDraft()).toBe(true);
    const b = open('B');
    await a.publish();
    expect(b.wrapper.text()).not.toContain('Coat');
    await b.publish();
    await flushPromises();
    expect(b.wrapper.text()).not.toContain('Private');
    expect(b.wrapper.find('[data-testid="category-name-input"]').exists()).toBe(false);
    const restored = open('A');
    await restored.publish();
    await flushPromises();
    expect(restored.get('category-name-input').element.value).toBe('Private');
    await enter(restored.get('category-name-input'));
    expect(restored.write).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        create: true,
        kind: 'category',
        fields: expect.objectContaining({ name: 'Private' }),
      })
    );
    expect(restored.wrapper.emitted('dirty').at(-1)).toEqual([false]);
    expect(hasDetailDraft()).toBe(false);
  });
  // Test Case 5: retain displaced input
  it('keeps displaced drafts readable until a missing parent returns', async () => {
    const { get, wrapper, publish, write } = open();
    await publish();
    for (const [button, value] of [
      ['item-name', 'Warm coat'],
      ['add-item-button', 'Socks'],
    ]) {
      await get(button).trigger('click');
      await flushPromises();
      await get('item-edit-input').setValue(value);
      await publish([], [item]);
      expect(get('account-displaced').text()).toContain(value);
      await publish();
      await flushPromises();
      expect(wrapper.find('[data-testid="account-displaced"]').exists()).toBe(false);
      expect(get('item-edit-input').element.value).toBe(value);
      await escape(get('item-edit-input'));
    }
    expect(write).not.toHaveBeenCalled();
  });

  // Test Case 6: ignore stale completion
  it('does not clear newer input when an earlier dispatch resolves', async () => {
    const { get, publish, write, wrapper } = open('race');
    await publish();
    let resolve;
    write.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    await get('item-name').trigger('click');
    await get('item-edit-input').setValue('First');
    await enter(get('item-edit-input'));
    expect(write).toHaveBeenCalledOnce();
    wrapper.unmount();
    const restored = open('race');
    await restored.publish();
    await flushPromises();
    await restored.get('item-edit-input').setValue('Second');
    resolve();
    await flushPromises();
    expect(restored.get('item-edit-input').element.value).toBe('Second');
    expect(hasDetailDraft()).toBe(true);
    await escape(restored.get('item-edit-input'));
    expect(restored.get('item-name').text()).toBe('Coat');
    expect(hasDetailDraft()).toBe(false);
  });
});

// Test Case 7: an untouched date changes in a sibling while the editor is open.
it('checks a date edit against the latest untouched endpoint', async () => {
  const { wrapper, get, publish, write } = open();
  await publish();
  await get('checklist-name').trigger('click');
  const start = wrapper.get('#checklist-l-start-date');
  await start.setValue('2026-12-24');
  await wrapper.setProps({ checklist: { ...checklist, endDate: '2026-12-23' } });
  await enter(start);
  expect(write).not.toHaveBeenCalled();
  expect(start.element.value).toBe('2026-12-24');
  await start.setValue('2026-12-23');
  await enter(start);
  expect(write).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ fields: { startDate: '2026-12-23' } })
  );
});

// Test Case 8: retry a failed detail reader without reloading the checklist.
it('restarts failed details and ignores the retired reader', async () => {
  const { wrapper, publish, stop, fail, currentListener } = open();
  await publish([category], [item], true);
  const retired = currentListener();
  fail();
  await nextTick();
  const retry = wrapper.get('[data-testid="account-details-retry"]');
  await retry.trigger('click');
  expect(stop).toHaveBeenCalledOnce();
  retired({ categories: [], items: [], complete: true, itemsConfirmed: true });
  await nextTick();
  expect(wrapper.text()).toContain('Coat');
  await publish([category], [{ ...item, name: 'Jacket' }], true);
  expect(wrapper.text()).toContain('Jacket');
  expect(wrapper.find('[data-testid="account-details-retry"]').exists()).toBe(false);
});
