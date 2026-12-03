import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let dark;
let listener;
let media;
let store;
let storage;
let storageListener;

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(window, 'addEventListener').mockImplementation((event, callback) => {
    if (event === 'storage') storageListener = callback;
  });
  store = new Map();
  storage = {
    getItem: vi.fn((key) => store.get(key) ?? null),
    setItem: vi.fn((key, value) => store.set(key, value)),
  };
  vi.stubGlobal('localStorage', storage);
  dark = false;
  listener = undefined;
  media = {
    get matches() {
      return dark;
    },
    addEventListener: vi.fn((event, callback) => {
      if (event === 'change') listener = callback;
    }),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media)
  );
  document.documentElement.removeAttribute('data-theme');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('theme preference', () => {
  // Test Case 1: Verify theme preference behavior.
  it('follows system changes until a manual choice is made', async () => {
    const { useTheme } = await import('../../source/composables/useTheme');
    expect(document.documentElement.dataset.theme).toBe('light');
    dark = true;
    listener();
    expect(document.documentElement.dataset.theme).toBe('dark');
    useTheme().setTheme('light');
    dark = false;
    listener();
    dark = true;
    listener();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('user-theme')).toBe('light');
    useTheme().setTheme('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
  // Test Case 2: Verify theme preference behavior.
  it('falls back to system for corrupt saved values', async () => {
    dark = true;
    localStorage.setItem('user-theme', 'invalid');
    const { useTheme } = await import('../../source/composables/useTheme');
    expect(useTheme().preference.value).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
  // Test Case 3: Verify theme preference behavior.
  it('retains session selection if storage writes fail', async () => {
    const { useTheme } = await import('../../source/composables/useTheme');
    storage.setItem.mockImplementation(() => {
      throw new DOMException('denied');
    });
    useTheme().setTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(useTheme().preference.value).toBe('dark');
  });
  // Test Case 4: Verify theme preference behavior.
  it('reads the latest preference on storage events and does not write it back', async () => {
    const { useTheme } = await import('../../source/composables/useTheme');
    localStorage.setItem('user-theme', 'dark');
    const write = storage.setItem;
    write.mockClear();
    storageListener(new StorageEvent('storage', { key: 'user-theme', newValue: 'light' }));
    expect(useTheme().preference.value).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(write).not.toHaveBeenCalled();
  });
});
