import { webcrypto } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  admitGuestImport,
  captureGuestImport,
  finishGuestImport,
  guestImportJournalKey,
  listGuestImports,
} from '../../../source/services/guestImportSource';
import { STORAGE_KEYS } from '../../../source/utils/constants';

describe('guest import storage', () => {
  let storage;

  beforeEach(() => {
    storage = new Map();
    let tail = Promise.resolve();
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-source');
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name, fn) => {
          const next = tail.then(fn);
          tail = next.catch(() => {});
          return next;
        },
      },
    });
    localStorage.getItem.mockImplementation((key) => storage.get(key) ?? null);
    localStorage.setItem.mockImplementation((key, value) => storage.set(key, String(value)));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  // ---------------------------------------------------------------------------
  // Test Group 1: Import Capture and Admission
  // ---------------------------------------------------------------------------

  // Test Case 1: Should keep valid snapshots when another saved checklist is invalid
  it('keeps valid snapshots when another saved checklist has an orphan or invalid date', async () => {
    const saved = {
      checklists: [
        { id: '/legacy/list', name: 'Tokyo' },
        { id: 'bad-item', name: 'Other' },
        { id: 'bad-date', name: 'Invalid dates', startDate: '2026-02-30' },
        { id: 'bad-flags', name: 'Ambiguous flags' },
      ],
      categories: [
        { id: '/legacy/category', name: 'Clothes', checklistId: '/legacy/list' },
        { id: 'bad-category', name: 'Ambiguous items', checklistId: 'bad-flags' },
      ],
      items: [
        {
          id: 'legacy/item',
          name: 'Coat',
          checklistId: '/legacy/list',
          categoryId: '/legacy/category',
          quantity: '3',
          isPending: 'true',
          isPacked: 0,
        },
        { id: 'bad', name: 'Orphan', checklistId: 'bad-item', categoryId: '/legacy/category' },
        {
          id: 'ambiguous',
          name: 'Two states',
          checklistId: 'bad-flags',
          categoryId: 'bad-category',
          isPending: 'true',
          isPacked: 1,
        },
      ],
    };
    const raw = JSON.stringify(saved);
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    const capture = await captureGuestImport();
    expect(capture.raw).toBe(raw);
    await expect(admitGuestImport('a', capture)).rejects.toMatchObject({ code: 'corrupt' });
    await expect(listGuestImports('a')).resolves.toEqual([
      expect.objectContaining({
        header: expect.objectContaining({
          name: 'Tokyo',
          startDate: capture.day,
          endDate: capture.day,
          order: 0,
        }),
        categories: [{ id: 'c-0000000000', name: 'Clothes', order: 0, deletedAt: null }],
        items: [
          expect.objectContaining({
            name: 'Coat',
            quantity: 3,
            categoryId: 'c-0000000000',
            status: 'pending',
          }),
        ],
      }),
    ]);
    await expect(listGuestImports('b')).resolves.toEqual([]);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);
  });

  // Test Case 2: Should reserve ownership across accounts and reject stale captures
  it('reserves a guest source for the first UID and skips stale captures after cleanup', async () => {
    const raw = JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] });
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    const capture = await captureGuestImport();
    const later = { ...capture, day: '2030-01-02' };
    await Promise.all([admitGuestImport('a', capture), admitGuestImport('b', later)]);
    const owner = (await listGuestImports('a')).length ? 'a' : 'b';
    const other = owner === 'a' ? 'b' : 'a';
    await admitGuestImport(owner, capture);
    const pending = await listGuestImports(owner);
    expect(pending).toHaveLength(1);
    await expect(listGuestImports(other)).resolves.toEqual([]);

    await finishGuestImport(other, pending[0].id);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);
    await finishGuestImport(owner, pending[0].id);
    expect(JSON.parse(storage.get(STORAGE_KEYS.APP_DATA)).checklists).toEqual([]);
    expect(storage.get(guestImportJournalKey(owner))).not.toContain('Tokyo');

    await admitGuestImport(owner, later);
    await admitGuestImport(other, later);
    await expect(listGuestImports(owner)).resolves.toEqual([]);
    await expect(listGuestImports(other)).resolves.toEqual([]);

    storage.set(
      STORAGE_KEYS.APP_DATA,
      JSON.stringify({ checklists: [{ id: 'new-list', name: 'Osaka' }] })
    );
    await admitGuestImport(other, later);
    await expect(listGuestImports(other)).resolves.toEqual([]);
    await admitGuestImport(other, await captureGuestImport());
    await expect(listGuestImports(other)).resolves.toEqual([
      expect.objectContaining({ header: expect.objectContaining({ name: 'Osaka' }) }),
    ]);
  });

  // Test Case 3: Should retain guest data and reject admission when storage fails
  it('retains the guest source and rejects admission when the queue cannot be saved', async () => {
    const raw = JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] });
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    const capture = await captureGuestImport();
    localStorage.setItem.mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    await expect(admitGuestImport('a', capture)).rejects.toMatchObject({ code: 'quota' });
    await expect(listGuestImports('a')).resolves.toEqual([]);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);
  });

  // Test Case 4: Should reject shape-valid changes to persisted pending content
  it('rejects shape-valid changes to persisted pending content', async () => {
    const key = guestImportJournalKey('a');
    storage.set(
      STORAGE_KEYS.APP_DATA,
      JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] })
    );
    await admitGuestImport('a', await captureGuestImport());
    const journal = JSON.parse(storage.get(key));
    journal.sources[0].pending.header.name = 'Different city';
    const changed = JSON.stringify(journal);
    storage.set(key, changed);

    await expect(listGuestImports('a')).rejects.toMatchObject({ code: 'corrupt' });
    expect(storage.get(key)).toBe(changed);
  });

  // Test Case 5: Should isolate journals for the same UID on different demo projects
  it('isolates journals for the same UID on different demo projects', async () => {
    storage.set(
      STORAGE_KEYS.APP_DATA,
      JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] })
    );
    const capture = await captureGuestImport();
    await admitGuestImport('a', capture);
    const sourceKey = guestImportJournalKey('a');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-other');
    expect(guestImportJournalKey('a')).not.toBe(sourceKey);
    await expect(listGuestImports('a')).resolves.toEqual([]);
    await admitGuestImport('a', capture);

    const [pending] = await listGuestImports('a');
    await finishGuestImport('a', pending.id);
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-source');
    await expect(listGuestImports('a')).resolves.toEqual([pending]);
  });

  // Test Case 6: Should remove only the published checklist and its own children
  it('removes only the unchanged published list while preserving other rows, metadata, and templates', async () => {
    const saved = {
      checklists: [
        { id: 'a', name: 'Tokyo' },
        { id: 'b', name: 'Osaka' },
      ],
      categories: [
        { id: 'category-a', name: 'Clothes', checklistId: 'a' },
        { id: 'category-b', name: 'Travel', checklistId: 'b', extension: 'preserve' },
      ],
      items: [
        { id: 'item-a', name: 'Coat', categoryId: 'category-a', checklistId: 'a' },
        { id: 'item-b', name: 'Map', categoryId: 'category-b', checklistId: 'b' },
      ],
      extension: { note: 'guest metadata' },
    };
    storage.set(STORAGE_KEYS.APP_DATA, JSON.stringify(saved));
    storage.set(STORAGE_KEYS.TEMPLATES, 'guest templates');
    await expect(admitGuestImport('a', await captureGuestImport())).rejects.toMatchObject({
      code: 'corrupt',
    });
    const pending = await listGuestImports('a');
    expect(pending).toHaveLength(1);
    const refresh = vi.fn();
    await finishGuestImport('a', pending[0].id, refresh);
    expect(JSON.parse(storage.get(STORAGE_KEYS.APP_DATA))).toEqual({
      checklists: [saved.checklists[1]],
      categories: [saved.categories[1]],
      items: [saved.items[1]],
      extension: saved.extension,
    });
    expect(storage.get(STORAGE_KEYS.TEMPLATES)).toBe('guest templates');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  // Test Case 7: Should preserve post-admission edits and keep ownership with the original UID
  it('preserves post-admission edits and lets only the owner explicitly admit a changed version', async () => {
    const saved = { checklists: [{ id: 'list', name: 'Tokyo' }] };
    storage.set(STORAGE_KEYS.APP_DATA, JSON.stringify(saved));
    await admitGuestImport('a', await captureGuestImport());
    const [pending] = await listGuestImports('a');

    const revised = { checklists: [{ ...saved.checklists[0], name: 'Osaka' }] };
    const raw = JSON.stringify(revised);
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    const capture = await captureGuestImport();
    await admitGuestImport('b', capture);
    await admitGuestImport('a', capture);
    await expect(listGuestImports('a')).resolves.toEqual([pending]);
    await finishGuestImport('a', pending.id);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);

    await admitGuestImport('b', capture);
    await expect(listGuestImports('b')).resolves.toEqual([]);
    await expect(listGuestImports('a')).resolves.toEqual([]);
    await admitGuestImport('a', capture);
    const [changed] = await listGuestImports('a');
    expect(changed.id).not.toBe(pending.id);
    expect(changed.header.name).toBe('Osaka');
  });

  // Test Cases 8-9: Should preserve remapped or extended rows that differ from the admitted snapshot
  it.each(['remapped', 'extension'])('preserves %s rows after admission', async (change) => {
    const saved = {
      checklists: [{ id: 'list', name: 'Tokyo' }],
      categories: [{ id: 'category', name: 'Clothes', checklistId: 'list' }],
      items: [{ id: 'item', name: 'Coat', categoryId: 'category', checklistId: 'list' }],
    };
    storage.set(STORAGE_KEYS.APP_DATA, JSON.stringify(saved));
    await admitGuestImport('a', await captureGuestImport());
    const [pending] = await listGuestImports('a');

    if (change === 'remapped') saved.items[0].categoryId = 'another-category';
    else saved.items[0].extension = { note: 'unpublished' };
    const raw = JSON.stringify(saved);
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    await finishGuestImport('a', pending.id);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);
  });

  // Test Cases 10-11: Should resume a published task when either local cleanup write fails
  it.each(['source', 'journal'])(
    'resumes a published task after a %s write fails',
    async (step) => {
      const raw = JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] });
      storage.set(STORAGE_KEYS.APP_DATA, raw);
      const captured = await captureGuestImport();
      await admitGuestImport('a', captured);
      const [pending] = await listGuestImports('a');
      const failedKey = step === 'source' ? STORAGE_KEYS.APP_DATA : guestImportJournalKey('a');
      localStorage.setItem.mockImplementation((key, value) => {
        if (key === failedKey) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        storage.set(key, String(value));
      });
      const refresh = vi.fn();
      await expect(finishGuestImport('a', pending.id, refresh)).rejects.toMatchObject({
        code: 'quota',
      });
      expect(storage.get(STORAGE_KEYS.APP_DATA) === raw).toBe(step === 'source');
      expect(refresh).toHaveBeenCalledTimes(step === 'source' ? 0 : 1);
      await expect(listGuestImports('a')).resolves.toEqual([pending]);

      localStorage.setItem.mockImplementation((key, value) => storage.set(key, String(value)));
      await admitGuestImport('b', captured);
      await expect(listGuestImports('b')).resolves.toEqual([]);
      await finishGuestImport('a', pending.id, refresh);
      expect(refresh).toHaveBeenCalledTimes(1);
      await expect(listGuestImports('a')).resolves.toEqual([]);
      expect(JSON.parse(storage.get(STORAGE_KEYS.APP_DATA)).checklists).toEqual([]);
    }
  );

  // Test Case 12: Should preserve legacy journals without replaying their copy tasks
  it('preserves legacy journals without replaying their copy tasks', async () => {
    const legacyKey = 'packingListGuestImports:demo-source:a';
    const oldJournal = '{"version":1,"pending":[{"snapshot":{"header":{"name":"Old"}}}]}';
    storage.set(legacyKey, oldJournal);
    await expect(listGuestImports('a')).resolves.toEqual([]);
    storage.set(
      STORAGE_KEYS.APP_DATA,
      JSON.stringify({ checklists: [{ id: 'new', name: 'New' }] })
    );
    await admitGuestImport('b', await captureGuestImport());
    await expect(listGuestImports('a')).resolves.toEqual([]);
    await expect(listGuestImports('b')).resolves.toHaveLength(1);
    expect(storage.get(legacyKey)).toBe(oldJournal);
  });

  // Test Case 13: Should retain a pending move when its account operation is retired
  it('retains a pending move when its account operation is retired before cleanup', async () => {
    const raw = JSON.stringify({ checklists: [{ id: 'list', name: 'Tokyo' }] });
    storage.set(STORAGE_KEYS.APP_DATA, raw);
    await admitGuestImport('a', await captureGuestImport());
    const [pending] = await listGuestImports('a');
    const isCurrent = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    await finishGuestImport('a', pending.id, undefined, isCurrent);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(raw);
    await expect(listGuestImports('a')).resolves.toEqual([pending]);
  });

  // Test Case 14: Should preserve later edits when an Email request still identifies the saved list
  it('queues the request-time snapshot when a uniquely identified guest list was edited before sign-in', async () => {
    storage.set(
      STORAGE_KEYS.APP_DATA,
      JSON.stringify({ checklists: [{ id: 'list', name: 'Request-time Tokyo' }] })
    );
    const captured = await captureGuestImport();
    const revised = JSON.stringify({ checklists: [{ id: 'list', name: 'Later Osaka' }] });
    storage.set(STORAGE_KEYS.APP_DATA, revised);
    await admitGuestImport('a', { ...captured, checklistOrder: [7] });
    const [pending] = await listGuestImports('a');
    expect(pending.header).toMatchObject({ name: 'Request-time Tokyo', order: 7 });

    await finishGuestImport('a', pending.id);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(revised);
    await admitGuestImport('b', await captureGuestImport());
    await expect(listGuestImports('b')).resolves.toEqual([]);
  });
});
