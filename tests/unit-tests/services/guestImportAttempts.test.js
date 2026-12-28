import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  pruneGuestEmailAttempts,
  readGuestEmailAttempt,
  saveGuestEmailAttempt,
} from '../../../source/services/guestImportAttempts';

const DAY = 24 * 60 * 60 * 1000;
const project = 'demo-snapshots';
const key = `packingListGuestImportAttempt:${project}:unused`;
const collection = (checklists) => JSON.stringify({ checklists });
let frame;

beforeEach(() => {
  frame = document.createElement('iframe');
  document.body.append(frame);
  const storage = frame.contentWindow.localStorage;
  storage.clear();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  localStorage.clear();
  frame.remove();
  vi.unstubAllGlobals();
});

// Test Case 1: Preparation expiry applies at startup and at callback read
it('expires old attempts at the same boundary without removing valid ones', () => {
  const now = Date.now();
  const attempt = { createdAt: now - DAY, recipient: 'synthetic@example.test', capture: null };
  localStorage.setItem(key, JSON.stringify(attempt));
  const active = `packingListGuestImportAttempt:${project}:active`;
  localStorage.setItem(active, JSON.stringify({ ...attempt, createdAt: now }));

  expect(readGuestEmailAttempt(project, 'unused')).toBeNull();
  pruneGuestEmailAttempts(project, now);
  expect(localStorage.getItem(key)).toBeNull();
  expect(readGuestEmailAttempt(project, 'active')).toMatchObject({ createdAt: now });
});

// Test Case 2: Prune only absent sources and preserve the request-time version
it('removes only the absent list and its details from a valid request', () => {
  const trip = { id: 'kept', name: 'Captured' };
  const data = {
    checklists: [{ id: 'moved', name: 'Moved' }, trip],
    categories: [
      { id: 'moved-category', checklistId: 'moved' },
      { id: 'c', checklistId: 'kept' },
    ],
    items: [
      { id: 'moved-item', checklistId: 'moved' },
      { id: 'i', checklistId: 'kept' },
    ],
  };
  const attempt = {
    createdAt: Date.now(),
    recipient: 'synthetic@example.test',
    capture: { raw: JSON.stringify(data), day: '2026-12-28' },
  };
  const unrelated = 'packingListGuestImportAttempt:other-demo:unused';
  localStorage.setItem(unrelated, JSON.stringify(attempt));
  localStorage.setItem(key, JSON.stringify(attempt));
  localStorage.setItem(
    'packingListApp',
    collection([{ ...trip, name: 'Edited later' }, { name: 'Malformed sibling' }])
  );

  pruneGuestEmailAttempts(project);
  const stored = readGuestEmailAttempt(project, 'unused');
  expect(stored.capture.checklistOrder).toEqual([1]);
  expect(JSON.parse(stored.capture.raw)).toEqual({
    checklists: [trip],
    categories: [data.categories[1]],
    items: [data.items[1]],
  });
  expect(localStorage.getItem(unrelated)).toBe(JSON.stringify(attempt));
});

// Test Case 3: Late email completion cannot write back a moved checklist
it('stores only request metadata when the source disappears before delivery finishes', async () => {
  const capture = { raw: collection([{ id: 'gone', name: 'Moved earlier' }]), day: '2026-12-28' };
  await saveGuestEmailAttempt(project, 'unused', 'synthetic@example.test', capture, () => true);
  expect(readGuestEmailAttempt(project, 'unused')).toMatchObject({
    recipient: 'synthetic@example.test',
    capture: { raw: null, day: capture.day },
  });
});

// Test Case 4: Unreadable guest state cannot establish that a source is absent
it('preserves valid attempts when current guest data cannot be parsed', async () => {
  const capture = { raw: collection([{ id: 'kept', name: 'Captured' }]), day: '2026-12-28' };
  localStorage.setItem('packingListApp', '{"checklists":null}');
  await saveGuestEmailAttempt(project, 'unused', 'synthetic@example.test', capture, () => true);
  expect(readGuestEmailAttempt(project, 'unused').capture).toEqual(capture);
});
