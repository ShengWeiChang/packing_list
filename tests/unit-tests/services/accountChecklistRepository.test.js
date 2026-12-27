import { describe, expect, it } from 'vitest';

import {
  accountPayload,
  readAccountChecklist,
  readAccountItem,
} from '../../../source/services/accountChecklistRepository';
import { remainingPatchFields } from '../../../source/services/accountRecovery';

const quantity = { kind: 'item', listId: 'A', id: 'shirt', create: false, fields: { quantity: 2 } };
const item = {
  name: 'Shirt',
  status: 'pending',
  categoryId: 'clothes',
  quantity: 2,
  order: 1,
  deletedAt: null,
};

describe('account document boundaries', () => {
  // Test Case 1-3: translate the three independent status values
  it.each([
    ['packed', true, false],
    ['pending', false, true],
    ['unpacked', false, false],
  ])('maps %s to a single DTO state', (status, isPacked, isPending) => {
    expect(readAccountItem('A', 'shirt', { ...item, status })).toEqual({
      id: 'shirt',
      checklistId: 'A',
      name: 'Shirt',
      categoryId: 'clothes',
      quantity: 2,
      order: 1,
      isPacked,
      isPending,
    });
  });

  // Test Case 4-11: reject malformed item data
  it.each([
    { quantity: 0 },
    { quantity: 1000 },
    { quantity: '2' },
    { quantity: 1.5 },
    { status: 'bought' },
    { categoryId: null },
    { isPacked: true },
    { deletedAt: 1 },
  ])('rejects malformed item %j', (patch) => {
    expect(() => readAccountItem('A', 'shirt', { ...item, ...patch })).toThrow();
  });

  // Test Case 12: preserve the patch boundary
  it('preserves exact field patches and rejects unsafe targets and mixed fields', () => {
    expect(accountPayload({ ...quantity, label: 'Shirt' })).toEqual({ quantity: 2 });
    for (const edit of [
      { id: 'x/y/z' },
      { listId: '' },
      { fields: { quantity: 2, categoryId: 'other' } },
      { fields: { status: 'pending', order: 1 } },
      { fields: { name: 'x'.repeat(101) } },
      { fields: {} },
    ])
      expect(() => accountPayload({ ...quantity, ...edit })).toThrow();
  });

  // Test Case 13: check date fields
  it('checks dates without silently normalizing them or resending the name', () => {
    const root = {
      listId: 'A',
      id: 'A',
      kind: 'root',
      create: true,
      fields: { startDate: '2024-02-29', endDate: '2024-03-01', name: 'A', order: 0 },
    };
    expect(readAccountChecklist('A', accountPayload(root))).toEqual({ id: 'A', ...root.fields });
    const patch = { ...root, create: false, fields: { endDate: '2024-03-10' } };
    expect(accountPayload(patch)).toEqual(patch.fields);
    expect(() => accountPayload({ ...patch, fields: { startDate: '2023-02-29' } })).toThrow();
  });
});

describe('unconfirmed input retention', () => {
  // Test Case 14: preserve independent mutations
  it('coalesces repeated quantities but never a creation, another target or unrelated input', () => {
    expect(remainingPatchFields(quantity, { ...quantity, fields: { quantity: 5 } })).toEqual({});
    for (const edit of [
      { create: true },
      { id: 'sock' },
      { kind: 'category' },
      { listId: 'B' },
      { fields: { name: 'Jacket' } },
    ]) {
      const other = { ...quantity, ...edit };
      expect(remainingPatchFields(other, quantity)).toEqual(other.fields);
      expect(remainingPatchFields(quantity, other)).toEqual(quantity.fields);
    }
  });
});
