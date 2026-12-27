import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';

import AccountRecovery from '../../source/components/AccountRecovery.vue';

const entries = [
  { id: 'a', label: 'Shoes', fields: { quantity: 2 }, state: 'unknown' },
  { id: 'b', label: 'Socks', fields: { quantity: 3 }, state: 'rejected' },
].map((row) => ({ ...row, kind: 'item', listId: 'trip', token: row.id, create: false }));

// Test Case 1: identify two similar changes and preserve the corrected value across reordered results
it('keeps corrected quantities bound to the intended item through a subscription refresh', async () => {
  const retry = vi.fn();
  const wrapper = mount(AccountRecovery, {
    props: {
      source: { retry },
      receipts: entries,
      confirmed: false,
      rows: [{ id: 'trip', name: 'Vacation' }],
    },
  });
  const cards = () => wrapper.findAll('[data-testid="account-recovery"]');
  expect(cards()[0].text()).toContain('Shoes');
  expect(cards()[0].find('[data-testid="recovery-retry"]').exists()).toBe(false);
  expect(cards()[0].get('input').element.readOnly).toBe(true);
  expect(cards()[1].text()).toContain('Socks');
  await cards()[1].get('input').setValue('7');
  await wrapper.setProps({ receipts: structuredClone(entries).reverse() });
  expect(cards()[0].text()).toContain('Socks');
  expect(cards()[0].get('input').element.value).toBe('7');
  await cards()[0].get('form').trigger('submit');
  await flushPromises();
  expect(retry).toHaveBeenCalledExactlyOnceWith('b', { quantity: 7 });
  wrapper.unmount();
});

// Test Case 2: a sibling resolves the rejected operation while this tab is quarantined
it('isolates corrections by account and lets the owner recover a displaced value', async () => {
  const retry = vi.fn();
  const open = (selectionKey, receipts = entries) =>
    mount(AccountRecovery, {
      props: { source: { selectionKey, retry }, receipts, confirmed: true, rows: [] },
    });
  const first = open('A');
  await first.findAll('input')[1].setValue('27');
  first.unmount();
  const other = open('B');
  expect(other.findAll('input')[1].element.value).toBe('3');
  other.unmount();
  const owner = open('A');
  expect(owner.findAll('input')[1].element.value).toBe('27');
  await owner.setProps({ receipts: [] });
  expect(owner.text()).toContain('27');
  expect(owner.find('form').exists()).toBe(false);
  expect(owner.find('[data-testid="account-synced"]').exists()).toBe(false);
  await owner.get('button').trigger('click');
  expect(owner.text()).not.toContain('27');
  expect(retry).not.toHaveBeenCalled();
  owner.unmount();
});

// Test Case 3: combine a rejected date patch with the latest untouched date.
it('retains a conflicting date until a valid correction is submitted', async () => {
  const retry = vi.fn();
  const wrapper = mount(AccountRecovery, {
    props: {
      source: { selectionKey: 'dates', retry },
      receipts: [
        {
          kind: 'root',
          id: 'trip',
          listId: 'trip',
          token: 'date',
          state: 'rejected',
          create: false,
          fields: { startDate: '2027-01-08' },
        },
      ],
      confirmed: true,
      rows: [{ id: 'trip', name: 'Trip', startDate: '2027-01-01', endDate: '2027-01-05' }],
    },
  });
  const input = wrapper.get('input');
  await input.setValue('2027-01-07');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
  expect(retry).not.toHaveBeenCalled();
  expect(input.element.value).toBe('2027-01-07');
  await input.setValue('2027-01-05');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
  expect(retry).toHaveBeenCalledExactlyOnceWith('date', { startDate: '2027-01-05' });
  wrapper.unmount();
});
