/*
================================================================================
File: tests/unit-tests/data/recommendedLists.test.js
Description: Unit tests for localized built-in recommended-list resolution.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-10-15
================================================================================
*/

import { describe, expect, it } from 'vitest';

import { recommendedListContentEn } from '../../../source/data/recommendedListContentEn';
import { recommendedListContentEs } from '../../../source/data/recommendedListContentEs';
import { recommendedListContentFr } from '../../../source/data/recommendedListContentFr';
import { recommendedListContentJa } from '../../../source/data/recommendedListContentJa';
import { recommendedListContentKo } from '../../../source/data/recommendedListContentKo';
import { recommendedListContentPtBr } from '../../../source/data/recommendedListContentPtBr';
import { recommendedListContentZhTw } from '../../../source/data/recommendedListContentZhTw';
import { recommendedListDefinitions } from '../../../source/data/recommendedListDefinitions';
import { getRecommendedList, getRecommendedLists } from '../../../source/data/recommendedLists';
import { AVAILABLE_LANGUAGES } from '../../../source/i18n';

/**
 * Return raw display-content leaf paths without invoking the fallback resolver.
 * @param {object} content - Localized recommended-list content.
 * @param {string} [prefix] - Parent key path.
 * @returns {object} Display-content values by path.
 */
function flattenContent(content, prefix = '') {
  return Object.fromEntries(
    Object.entries(content).flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return value && typeof value === 'object'
        ? Object.entries(flattenContent(value, path))
        : [[path, value]];
    })
  );
}

describe('recommendedLists', () => {
  // Test Case 1: Cover every registered language.
  it('has raw content coverage for every registered language', () => {
    expect(AVAILABLE_LANGUAGES.map(({ code }) => code).sort()).toEqual(
      ['en', 'es', 'fr', 'ja', 'ko', 'pt-BR', 'zh-TW'].sort()
    );
  });
  // Test Cases 2–8: Check raw content before fallback.
  it.each([
    ['en', recommendedListContentEn],
    ['zh-TW', recommendedListContentZhTw],
    ['es', recommendedListContentEs],
    ['fr', recommendedListContentFr],
    ['ja', recommendedListContentJa],
    ['ko', recommendedListContentKo],
    ['pt-BR', recommendedListContentPtBr],
  ])('has complete raw recommended content for %s before fallback', (_locale, content) => {
    const source = flattenContent(recommendedListContentEn);
    const localized = flattenContent(content);
    expect(Object.keys(localized).sort()).toEqual(Object.keys(source).sort());
    for (const [path, value] of Object.entries(localized)) {
      expect(typeof value, path).toBe('string');
      expect(value.trim(), path).not.toBe('');
    }
  });

  // Test Cases 9–15: Resolve each registered language without fallback.
  it.each([
    ['en', recommendedListContentEn],
    ['zh-TW', recommendedListContentZhTw],
    ['es', recommendedListContentEs],
    ['fr', recommendedListContentFr],
    ['ja', recommendedListContentJa],
    ['ko', recommendedListContentKo],
    ['pt-BR', recommendedListContentPtBr],
  ])('resolves the actual %s content without falling back', (locale, content) => {
    for (const list of getRecommendedLists(locale)) {
      expect(list.name).toBe(content.recommendedLists[list.id].name);
      expect(list.description).toBe(content.recommendedLists[list.id].description);
      for (const category of list.categories) {
        expect(category.name).toBe(content.categories[category.id]);
      }
      for (const item of list.items) {
        expect(item.name).toBe(content.items[item.id]);
      }
    }
  });

  // Test Case 16: Should resolve complete localized recommended lists with valid references
  it('resolves complete localized recommended lists with valid category references', () => {
    for (const { code: locale } of AVAILABLE_LANGUAGES) {
      const recommendedLists = getRecommendedLists(locale);
      expect(recommendedLists).toHaveLength(recommendedListDefinitions.length);
      expect(new Set(recommendedLists.map((list) => list.id)).size).toBe(recommendedLists.length);

      for (const recommendedList of recommendedLists) {
        const categoryIds = new Set(recommendedList.categories.map((category) => category.id));
        expect(recommendedList.name).toBeTruthy();
        expect(recommendedList.description).toBeTruthy();
        expect(categoryIds.size).toBe(recommendedList.categories.length);
        expect(recommendedList.items.length).toBeGreaterThan(0);
        expect(recommendedList.items.every((item) => categoryIds.has(item.categoryId))).toBe(true);
        expect(recommendedList.items.every((item) => item.name && item.quantity > 0)).toBe(true);
      }
    }

    expect(
      getRecommendedList('general', 'es').categories.find((item) => item.id === 'documents').name
    ).toBe('Documentos');

    for (const locale of ['en', 'zh-TW']) {
      const list = getRecommendedList('warm', locale);
      expect(list.name).toBe(locale === 'en' ? 'Hot-Weather Travel' : '炎熱地區');
      expect(getRecommendedList('cold', locale).name).toBe(
        locale === 'en' ? 'Cold-Weather Travel' : '寒冷地區'
      );
      const personalCare = list.categories.find((category) => category.id === 'personalCare');
      expect(list.categories.some((category) => category.id === 'sunProtection')).toBe(false);
      for (const id of ['sunscreen', 'lipBalm', 'afterSunCare']) {
        expect(list.items.find((item) => item.id === id)?.categoryId).toBe(personalCare.id);
      }
    }
  });

  // Test Case 17: Should include core clothing in every recommended list
  it('includes core clothing in every recommended list', () => {
    const coreClothingItemIds = ['tops', 'bottoms', 'underwear', 'socks', 'pajamas'];

    for (const recommendedList of recommendedListDefinitions) {
      const itemIds = recommendedList.categories.flatMap((category) => category.itemIds);
      expect(itemIds).toEqual(expect.arrayContaining(coreClothingItemIds));
    }
  });

  // Test Case 18: Should fall back to English for unsupported locales
  it('falls back to English for unsupported locales', () => {
    expect(getRecommendedLists('de')).toEqual(getRecommendedLists('en'));
    expect(getRecommendedList('missing', 'en')).toBeNull();
  });

  // Test Case 19: Should return isolated resolved data
  it('returns isolated resolved data', () => {
    const first = getRecommendedLists('en');
    first[0].categories[0].name = 'Changed';
    first[0].items[0].name = 'Changed';

    const second = getRecommendedLists('en');
    expect(second[0].categories[0].name).not.toBe('Changed');
    expect(second[0].items[0].name).not.toBe('Changed');
  });
});
