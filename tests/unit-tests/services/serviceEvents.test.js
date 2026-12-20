import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LocalStorageService } from '../../../source/services/localStorageService';
import { TemplateService } from '../../../source/services/templateService';
import { STORAGE_KEYS } from '../../../source/utils/constants';

describe('source persistence and change notifications', () => {
  let storage;
  const services = [];
  beforeEach(() => {
    storage = new Map();
    localStorage.getItem.mockImplementation((key) => storage.get(key) ?? null);
    localStorage.setItem.mockImplementation((key, value) => storage.set(key, value));
    localStorage.removeItem.mockImplementation((key) => storage.delete(key));
  });
  afterEach(() => {
    services.splice(0).forEach((service) => service.dispose());
    vi.restoreAllMocks();
  });

  // Test Case 1: reports guest persistence only after a successful write and isolates observer failures
  it('reports guest persistence only after a successful write and isolates observer failures', async () => {
    const service = new LocalStorageService();
    services.push(service);
    const events = [];
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    service.subscribe(() => {
      throw new Error('Broken observer');
    });
    service.subscribe((event) => {
      if (event.type === 'committed') {
        expect(storage.get(STORAGE_KEYS.APP_DATA)).toContain('Saved trip');
        events.push(event);
      }
    });
    const created = await service.createChecklist({ name: 'Saved trip' }, { source: 'empty' });
    expect(created.name).toBe('Saved trip');
    expect(events).toHaveLength(1);
    expect(events[0].receipt).toMatchObject({ local: 'persisted', remote: 'not-applicable' });
    expect(events[0].history).toBeTruthy();
    expect(warning).toHaveBeenCalledOnce();

    localStorage.setItem.mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    await expect(
      service.updateChecklist({ ...created, name: 'Cannot save' }, created)
    ).rejects.toThrow();
    expect(events).toHaveLength(1);
    expect(storage.get(STORAGE_KEYS.APP_DATA)).not.toContain('Cannot save');
  });

  // Test Cases 2–3: routes only relevant storage changes, and disposal preserves stored data (%s)
  it.each([
    [LocalStorageService, STORAGE_KEYS.APP_DATA],
    [TemplateService, STORAGE_KEYS.TEMPLATES],
  ])(
    'routes only relevant storage changes, and disposal preserves stored data (%s)',
    (Constructor, key) => {
      const service = new Constructor();
      services.push(service);
      storage.set(key, 'source data');
      const events = [];
      const unsubscribe = service.subscribe((event) => events.push(event));
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
      expect(events).toEqual([]);
      window.dispatchEvent(new StorageEvent('storage', { key }));
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
      expect(events).toEqual([{ type: 'external-change' }, { type: 'external-change' }]);
      unsubscribe();
      window.dispatchEvent(new StorageEvent('storage', { key }));
      expect(events).toHaveLength(2);
      service.subscribe((event) => events.push(event));
      service.dispose();
      service.dispose();
      window.dispatchEvent(new StorageEvent('storage', { key }));
      expect(events).toHaveLength(2);
      expect(storage.get(key)).toBe('source data');
    }
  );

  // Test Case 4: preserves the guest selection key and does not mutate legacy data during initialization
  it('preserves the guest selection key and does not mutate legacy data during initialization', async () => {
    const service = new LocalStorageService();
    services.push(service);
    const original = JSON.stringify({
      checklists: [{ id: 'old', name: 'Legacy' }],
      categories: [],
      items: [],
    });
    storage.set(STORAGE_KEYS.APP_DATA, original);
    service.setLastOpenedChecklistId('old');
    expect(service.getLastOpenedChecklistId()).toBe('old');
    await service.getData();
    expect(storage.get(STORAGE_KEYS.APP_DATA)).toBe(original);
    service.dispose();
    expect(storage.get(STORAGE_KEYS.LAST_OPENED_CHECKLIST_ID)).toBe('old');
  });
});
