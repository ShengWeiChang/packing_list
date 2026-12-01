/*
================================================================================
File: tests/unit-tests/i18n/index.test.js
Description: Unit tests for i18n locale detection and persistence.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-02-12
================================================================================
*/

// -----------------------------------------------------------------------------
// Imports
// -----------------------------------------------------------------------------

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';

import en from '../../../source/locales/en.json';
import es from '../../../source/locales/es.json';
import fr from '../../../source/locales/fr.json';
import ja from '../../../source/locales/ja.json';
import ko from '../../../source/locales/ko.json';
import ptBR from '../../../source/locales/pt-BR.json';
import zhTW from '../../../source/locales/zh-TW.json';

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Dynamically load the i18n module after resetting module cache.
 * @returns {Promise<typeof import('../../../source/i18n/index')>} Loaded i18n module.
 */
async function loadI18nModule() {
  vi.resetModules();
  return import('../../../source/i18n/index');
}

/**
 * Collect leaf translation keys from a locale object.
 * @param {object} messages - Locale messages
 * @param {string} [prefix] - Parent key path
 * @returns {Array<string>} Sorted leaf key paths
 */
function getTranslationKeys(messages, prefix = '') {
  return Object.entries(messages)
    .flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return value && typeof value === 'object' ? getTranslationKeys(value, path) : path;
    })
    .sort();
}

/**
 * Get a message by its dotted path.
 * @param {object} messages - Locale messages.
 * @param {string} path - Dotted key path.
 * @returns {string} Message at the path.
 */
function getMessage(messages, path) {
  return path.split('.').reduce((value, key) => value[key], messages);
}

/**
 * Collect named placeholders without imposing identical plural forms.
 * @param {string} message - Localized message.
 * @returns {string[]} Sorted unique placeholder names.
 */
function getPlaceholders(message) {
  return [...new Set([...message.matchAll(/\{([\w]+)\}/g)].map((match) => match[1]))].sort();
}

// -----------------------------------------------------------------------------
// i18n Tests
// -----------------------------------------------------------------------------

describe('i18n locale selection and persistence', () => {
  let mockStorage;
  let getItemSpy;
  let setItemSpy;
  let originalLanguagesDescriptor;
  let originalLanguageDescriptor;

  // ---------------------------------------------------------------------------
  // Test Setup and Teardown
  // ---------------------------------------------------------------------------
  beforeEach(() => {
    mockStorage = {};

    getItemSpy = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation((key) => {
      return mockStorage[key] || null;
    });
    setItemSpy = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation((key, value) => {
      mockStorage[key] = value;
    });

    originalLanguagesDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'languages');
    originalLanguageDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'language');

    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['en-US'],
    });
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'en-US',
    });
  });

  afterEach(() => {
    if (originalLanguagesDescriptor) {
      Object.defineProperty(window.navigator, 'languages', originalLanguagesDescriptor);
    }

    if (originalLanguageDescriptor) {
      Object.defineProperty(window.navigator, 'language', originalLanguageDescriptor);
    }

    getItemSpy?.mockRestore();
    setItemSpy?.mockRestore();
    vi.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Test Group 1: Initial Locale Detection
  // ---------------------------------------------------------------------------

  // Test Case 1: Should use saved locale from localStorage
  it('should use saved locale when it is supported', async () => {
    mockStorage['user-locale'] = 'zh-TW';

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('zh-TW');
  });

  // Test Case 2: Continue with a session locale when storage is denied.
  it('continues with a session locale when browser storage is denied', async () => {
    getItemSpy.mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });
    setItemSpy.mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });

    const { getLocale, setLocale } = await loadI18nModule();

    expect(getLocale()).toBe('en');
    expect(() => setLocale('zh-TW')).not.toThrow();
    expect(getLocale()).toBe('zh-TW');
  });

  // Test Case 3: Should map Traditional Chinese variants to zh-TW and persist
  it('should map zh-HK browser language to zh-TW and persist initial locale', async () => {
    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['zh-HK', 'en-US'],
    });

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('zh-TW');
    expect(setItemSpy).toHaveBeenCalledWith('user-locale', 'zh-TW');
  });

  // Test Case 4: Should fallback to en for unsupported browser language
  it('should fallback to en for unsupported browser language', async () => {
    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['de-DE'],
    });

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('en');
  });

  // Test Case 5: Should ignore invalid saved locale and use browser language
  it('should ignore invalid saved locale and detect from browser', async () => {
    mockStorage['user-locale'] = 'xx-INVALID';

    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['zh-TW'],
    });

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('zh-TW');
  });

  // Test Case 6: Should fallback to navigator.language when navigator.languages is empty
  it('should use navigator.language when navigator.languages is empty', async () => {
    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: [],
    });
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'zh-MO',
    });

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('zh-TW');
  });

  // Test Case 7: Should map bare "zh" to zh-TW
  it('should map bare "zh" browser language to zh-TW', async () => {
    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['zh'],
    });

    const { getLocale } = await loadI18nModule();

    expect(getLocale()).toBe('zh-TW');
  });

  // Test Cases 8–18: Resolve ordered browser language preferences.
  it.each([
    [['de-DE', 'es-MX', 'zh-TW'], 'es'],
    [['de-DE', 'zh-Hant', 'es'], 'zh-TW'],
    [['en-GB', 'es'], 'en'],
    [['zh-CN', 'en'], 'zh-TW'],
    [['es-AR', 'en'], 'es'],
    [['de-DE', 'it-IT'], 'en'],
    [['ja-JP', 'en'], 'ja'],
    [['ko-KR', 'en'], 'ko'],
    [['fr-CA', 'en'], 'fr'],
    [['pt-BR', 'en'], 'pt-BR'],
    [['pt-PT', 'en'], 'pt-BR'],
  ])('resolves browser preferences %j to %s', async (languages, expected) => {
    Object.defineProperty(window.navigator, 'languages', { configurable: true, value: languages });
    const { getLocale } = await loadI18nModule();
    expect(getLocale()).toBe(expected);
  });

  // ---------------------------------------------------------------------------
  // Test Group 2: Locale Update and Guard Behavior
  // ---------------------------------------------------------------------------

  // Test Case 19: Should persist locale when setLocale receives supported value
  it('should persist locale when setLocale receives a supported value', async () => {
    const { getLocale, setLocale } = await loadI18nModule();

    setLocale('zh-TW');

    expect(getLocale()).toBe('zh-TW');
    expect(setItemSpy).toHaveBeenCalledWith('user-locale', 'zh-TW');
  });

  // Test Case 20: Should reject unsupported locale values
  it('should ignore unsupported setLocale values and keep current locale', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getLocale, setLocale } = await loadI18nModule();

    setLocale('de');

    expect(getLocale()).toBe('en');
    expect(warnSpy).toHaveBeenCalledWith('Unsupported locale: de');
  });

  // Test Case 21: Update document language and persistence.
  it('updates document language on initialization and explicit selection', async () => {
    mockStorage['user-locale'] = 'zh-TW';
    const { setLocale } = await loadI18nModule();
    expect(document.documentElement.lang).toBe('zh-TW');
    setLocale('es');
    expect(document.documentElement.lang).toBe('es');
    expect(mockStorage['user-locale']).toBe('es');
  });

  // Test Case 22: Apply cross-tab storage events.
  it('applies supported storage events without writing the preference back', async () => {
    const { getLocale } = await loadI18nModule();
    setItemSpy.mockClear();
    mockStorage['user-locale'] = 'es';
    window.dispatchEvent(new StorageEvent('storage', { key: 'user-locale', newValue: 'es' }));
    expect(getLocale()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(setItemSpy).not.toHaveBeenCalled();
    mockStorage['user-locale'] = 'de';
    window.dispatchEvent(new StorageEvent('storage', { key: 'user-locale', newValue: 'de' }));
    expect(getLocale()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
  });

  // Test Case 23: Reject stale cross-tab event values.
  it('uses the latest saved locale when an older storage event arrives late', async () => {
    const { getLocale } = await loadI18nModule();
    mockStorage['user-locale'] = 'zh-TW';
    window.dispatchEvent(new StorageEvent('storage', { key: 'user-locale', newValue: 'es' }));
    expect(getLocale()).toBe('zh-TW');
    expect(document.documentElement.lang).toBe('zh-TW');
  });
});

describe('locale message parity', () => {
  // Test Case 24: Cover every registered language.
  it('covers every language registered in the switcher', async () => {
    const { AVAILABLE_LANGUAGES } = await loadI18nModule();
    expect(AVAILABLE_LANGUAGES.map(({ code }) => code).sort()).toEqual(
      ['en', 'es', 'fr', 'ja', 'ko', 'pt-BR', 'zh-TW'].sort()
    );
  });
  // ---------------------------------------------------------------------------
  // Test Group 3: Translation Parity
  // ---------------------------------------------------------------------------

  // Test Cases 25–30: Check translated keys, values and placeholders.
  it.each([
    ['zh-TW', zhTW],
    ['es', es],
    ['fr', fr],
    ['ja', ja],
    ['ko', ko],
    ['pt-BR', ptBR],
  ])(
    'keeps %s translation keys, non-empty messages, and placeholders aligned',
    (_locale, messages) => {
      const sourceKeys = getTranslationKeys(en);
      expect(getTranslationKeys(messages)).toEqual(sourceKeys);
      for (const key of sourceKeys) {
        const translated = getMessage(messages, key);
        expect(typeof translated, key).toBe('string');
        expect(translated.trim(), key).not.toBe('');
        expect(getPlaceholders(translated), key).toEqual(getPlaceholders(getMessage(en, key)));
      }
    }
  );
});

describe('locale message rendering', () => {
  // Test Cases 31–34: Render locale-specific plural counts.
  it.each([
    ['fr', ['0 catégorie', '1 catégorie', '2 catégories']],
    ['pt-BR', ['0 categoria', '1 categoria', '2 categorias']],
    ['ja', ['0カテゴリ', '1カテゴリ', '2カテゴリ']],
    ['ko', ['분류 0개', '분류 1개', '분류 2개']],
  ])('renders category counts in %s', async (locale, expected) => {
    const { default: i18n, setLocale } = await loadI18nModule();
    setLocale(locale);
    expect([0, 1, 2].map((count) => i18n.global.t('template.categoryCount', count))).toEqual(
      expected
    );
  });
  // ---------------------------------------------------------------------------
  // Test Group 4: Real Translation and Fallback
  // ---------------------------------------------------------------------------

  // Test Case 35: Compile all registered locale messages.
  it('compiles every message of every registered language without a syntax error', async () => {
    const { AVAILABLE_LANGUAGES, default: i18n, setLocale } = await loadI18nModule();
    const referenceKeys = getTranslationKeys(en);

    for (const { code } of AVAILABLE_LANGUAGES) {
      const messages = i18n.global.getLocaleMessage(code);
      expect(getTranslationKeys(messages), code).toEqual(referenceKeys);
      setLocale(code);
      for (const key of referenceKeys) {
        const message = getMessage(messages, key);
        const values = Object.fromEntries(
          getPlaceholders(message).map((name) => [
            name,
            name === 'count' || name === 'n' ? 2 : 'test',
          ])
        );
        expect(() => i18n.global.t(key, values), `${code}: ${key}`).not.toThrow();
      }
    }
  });

  // Test Case 36: Detect malformed message syntax.
  it('detects malformed message syntax when a translation is evaluated', () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { malformed: 'Broken @' } },
    });
    expect(() => i18n.global.t('malformed')).toThrow(/Message compilation error/);
  });

  // Test Case 37: Should render interpolated and pluralized messages in both locales
  it('should render real interpolated and pluralized messages in both locales', async () => {
    const { default: i18n, setLocale } = await loadI18nModule();

    setLocale('en');
    expect(i18n.global.t('template.editingTemplate', { name: 'Travel' })).toBe(
      'Editing template: Travel'
    );
    expect(i18n.global.t('template.categoryCount', 1)).toBe('1 category');
    expect(i18n.global.t('template.categoryCount', 2)).toBe('2 categories');

    setLocale('zh-TW');
    expect(i18n.global.t('template.editingTemplate', { name: '旅行' })).toBe('正在編輯範本：旅行');
    expect(i18n.global.t('template.categoryCount', 2)).toBe('2 個分類');

    setLocale('es');
    expect(i18n.global.t('template.editingTemplate', { name: 'Viaje' })).toBe(
      'Editando plantilla: Viaje'
    );
    expect(i18n.global.t('template.categoryCount', 0)).toBe('0 categorías');
    expect(i18n.global.t('template.categoryCount', 1)).toBe('1 categoría');
    expect(i18n.global.t('template.categoryCount', 2)).toBe('2 categorías');
    expect(i18n.global.t('category.itemsLeft', 1)).toBe('1 artículo pendiente');
    expect(i18n.global.t('category.itemsLeft', 2)).toBe('2 artículos pendientes');
  });

  // Test Case 38: Should fall back to English when a message is missing in Chinese
  it('should render the English fallback when a Chinese message is missing', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { default: i18n, setLocale } = await loadI18nModule();

    i18n.global.setLocaleMessage('zh-TW', {});
    setLocale('zh-TW');

    expect(i18n.global.t('sidebar.title')).toBe(en.sidebar.title);
    warnSpy.mockRestore();
  });
});
