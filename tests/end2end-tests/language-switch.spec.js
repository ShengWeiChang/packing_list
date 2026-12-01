/*
================================================================================
File: tests/end2end-tests/language-switch.spec.js
Description: E2E tests for language switching functionality.
             Verifies locale switching, persistence, and localized content.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-02-11
================================================================================
*/

// -----------------------------------------------------------------------------
// Imports
// -----------------------------------------------------------------------------

import { expect, test } from '@playwright/test';

import { selectGeneralRecommendedList } from './checklistHelpers.js';

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Create a checklist and confirm it appears in view mode.
 * @param {import('@playwright/test').Page} page - Active Playwright page.
 * @param {string} [name] - Optional checklist name
 */
async function createAndConfirmChecklist(page, name) {
  await page.getByTestId('sidebar-new-checklist').click();
  await selectGeneralRecommendedList(page);
  const nameInput = page.getByTestId('checklist-name-input');
  await expect(nameInput).toBeVisible();
  if (name) {
    await nameInput.fill(name);
  }
  await nameInput.press('Enter');
  if (name) {
    await expect(page.getByTestId('checklist-name')).toHaveText(name);
  } else {
    await expect(page.getByTestId('checklist-name')).toBeVisible();
  }
}

/**
 * Switch language via sidebar language button.
 * Clicks the globe/language icon, then selects the target language.
 * @param {import('@playwright/test').Page} page - Active Playwright page.
 * @param {string} locale - Supported locale code.
 */
async function switchLanguage(page, locale) {
  const langButton = page.getByTestId('sidebar-language-button');
  await expect(langButton).toBeVisible();
  await langButton.click();

  // Click the desired language option
  const langOption = page.getByTestId(`sidebar-language-option-${locale}`);
  await expect(langOption).toBeVisible();
  await langOption.click();
}

// -----------------------------------------------------------------------------
// Language Switch Tests
// -----------------------------------------------------------------------------

test.describe('Language Switch', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
  });

  // ---------------------------------------------------------------------------
  // Test Group 1: Switch to Traditional Chinese
  // ---------------------------------------------------------------------------

  test.describe('switch to Traditional Chinese', () => {
    // Test Case 1: Should change sidebar title to Chinese
    test('should update sidebar title after switching to zh-TW', async ({ page }) => {
      // First verify English sidebar title
      await expect(page.locator('aside')).toContainText('Checklists');

      // Switch to Chinese
      await switchLanguage(page, 'zh-TW');

      // Sidebar title should now be Chinese
      await expect(page.locator('aside')).toContainText('清單列表');
    });

    // Test Case 2: Should change new checklist button label
    test('should update new checklist button text after language switch', async ({ page }) => {
      await switchLanguage(page, 'zh-TW');

      const newBtn = page.getByTestId('sidebar-new-checklist');
      await expect(newBtn).toContainText('新增清單');
    });

    // Test Case 3: Should change empty state message
    test('should update empty state text after language switch', async ({ page }) => {
      await switchLanguage(page, 'zh-TW');

      const emptyState = page.getByTestId('empty-state');
      await expect(emptyState).toContainText('請先建立一個新清單');
    });

    // Test Case 4: Should change category-related labels after creating a checklist
    test('should show Chinese labels in categories after language switch', async ({ page }) => {
      await switchLanguage(page, 'zh-TW');

      // Create a checklist — the selected recommended list should use Chinese content.
      await createAndConfirmChecklist(page);

      // Add category button should be in Chinese
      const addCatBtn = page.getByTestId('add-category-button');
      await expect(addCatBtn).toContainText('新增分類');
    });
  });

  // ---------------------------------------------------------------------------
  // Test Group 2: Switch Back to English
  // ---------------------------------------------------------------------------

  test.describe('switch back to English', () => {
    // Test Case 5: Should revert UI to English after switching back
    test('should revert all labels to English after switching back from zh-TW', async ({
      page,
    }) => {
      // Switch to Chinese first
      await switchLanguage(page, 'zh-TW');
      await expect(page.locator('aside')).toContainText('清單列表');

      // Switch back to English
      await switchLanguage(page, 'en');
      await expect(page.locator('aside')).toContainText('Checklists');
    });
  });

  // ---------------------------------------------------------------------------
  // Test Group 3: Language Persistence
  // ---------------------------------------------------------------------------

  test.describe('language persistence', () => {
    // Test Case 6: Should persist language choice across page reload
    test('should persist language selection after page reload', async ({ page }) => {
      // Switch to Chinese
      await switchLanguage(page, 'zh-TW');
      await expect(page.locator('aside')).toContainText('清單列表');

      // Reload page
      await page.reload();

      // Should still be Chinese
      await expect(page.locator('aside')).toContainText('清單列表');
    });
  });

  // Test Case 7: Switch and reload every supported language.
  test('switches through all supported languages and retains each choice after reload', async ({
    page,
  }) => {
    for (const { locale, sidebarTitle } of [
      { locale: 'zh-TW', sidebarTitle: '清單列表' },
      { locale: 'es', sidebarTitle: 'Listas' },
      { locale: 'ja', sidebarTitle: 'チェックリスト' },
      { locale: 'ko', sidebarTitle: '체크리스트' },
      { locale: 'fr', sidebarTitle: 'Listes' },
      { locale: 'pt-BR', sidebarTitle: 'Listas' },
      { locale: 'en', sidebarTitle: 'Checklists' },
    ]) {
      await switchLanguage(page, locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('aside')).toContainText(sidebarTitle);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('aside')).toContainText(sidebarTitle);
    }
  });

  // Test Cases 8–11: Create localized recommended content for each new language.
  for (const { locale, expectedCategory, expectedItem } of [
    { locale: 'ja', expectedCategory: '書類', expectedItem: 'パスポート・身分証明書' },
    { locale: 'ko', expectedCategory: '서류', expectedItem: '여권 / 신분증' },
    { locale: 'fr', expectedCategory: 'Documents', expectedItem: 'Passeport / pièce d’identité' },
    {
      locale: 'pt-BR',
      expectedCategory: 'Documentos',
      expectedItem: 'Passaporte / documento de identidade',
    },
  ]) {
    test(`creates and preserves ${locale} recommended content`, async ({ page }) => {
      await createAndConfirmChecklist(page, 'Existing English trip');
      const categoriesBefore = await page.getByTestId('category-name').allTextContents();
      const itemsBefore = await page.getByTestId('item-name').allTextContents();

      await switchLanguage(page, locale);
      await expect(page.getByTestId('category-name')).toHaveText(categoriesBefore);
      await expect(page.getByTestId('item-name')).toHaveText(itemsBefore);

      await createAndConfirmChecklist(page, `Trip ${locale}`);
      await expect(page.getByTestId('category-name').first()).toHaveText(expectedCategory);
      await expect(page.getByTestId('item-name').first()).toHaveText(expectedItem);
      const localizedItems = await page.getByTestId('item-name').allTextContents();
      expect(localizedItems.length).toBeGreaterThan(0);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByTestId('category-name').first()).toHaveText(expectedCategory);
      await expect(page.getByTestId('item-name')).toHaveText(localizedItems);
      await page
        .getByTestId('sidebar-checklist-item')
        .filter({ hasText: 'Existing English trip' })
        .click();
      await expect(page.getByTestId('category-name')).toHaveText(categoriesBefore);
      await expect(page.getByTestId('item-name')).toHaveText(itemsBefore);
    });
  }

  // Test Case 12: Operate the language menu by keyboard.
  test('operates the expanded language menu by keyboard', async ({ page }) => {
    const button = page.getByTestId('sidebar-language-button');
    await button.focus();
    await page.keyboard.press('Enter');
    const target = page.getByTestId('sidebar-language-option-pt-BR');
    await expect(target).toHaveText('Português');
    await target.focus();
    await expect(target).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sidebar-language-dropdown')).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await target.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  });

  // Test Case 13: Preserve existing snapshots when creating localized content.
  test('creates localized recommended content without changing existing checklist snapshots', async ({
    page,
  }) => {
    await createAndConfirmChecklist(page, 'English trip');
    await expect(page.getByTestId('category-name').first()).toHaveText('Documents');
    const categoriesBefore = await page.getByTestId('category-name').allTextContents();
    const itemsBefore = await page.getByTestId('item-name').allTextContents();

    await switchLanguage(page, 'es');
    await expect(page.getByTestId('checklist-name')).toHaveText('English trip');
    await expect(page.getByTestId('category-name')).toHaveText(categoriesBefore);
    await expect(page.getByTestId('item-name')).toHaveText(itemsBefore);

    await createAndConfirmChecklist(page, 'Viaje');
    await expect(page.getByTestId('category-name').first()).toHaveText('Documentos');
    await expect(page.getByTestId('item-name').first()).not.toHaveText(itemsBefore[0]);

    await page.reload();
    await expect(page.getByTestId('category-name').first()).toHaveText('Documentos');
    await page.getByTestId('sidebar-checklist-item').filter({ hasText: 'English trip' }).click();
    await expect(page.getByTestId('category-name')).toHaveText(categoriesBefore);
    await expect(page.getByTestId('item-name')).toHaveText(itemsBefore);
  });

  // Test Case 14: Synchronize language between open tabs.
  test('synchronizes the active language across open tabs', async ({ page, context }) => {
    const otherTab = await context.newPage();
    await otherTab.goto('/');

    await switchLanguage(page, 'es');
    await expect(otherTab.locator('html')).toHaveAttribute('lang', 'es');
    await expect(otherTab.locator('aside')).toContainText('Listas');

    await switchLanguage(otherTab, 'zh-TW');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
    await expect(page.locator('aside')).toContainText('清單列表');
    await otherTab.close();
  });
});

test.describe('Spanish on a short phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 568 } });

  // Test Case 15: Use Spanish controls on a short phone viewport.
  test('switches language and creates a recommended checklist without clipped controls', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('topbar-toggle').tap();
    const sidebar = page.getByTestId('overlay-sidebar');
    const languageButton = sidebar.getByTestId('sidebar-language-button');
    await languageButton.scrollIntoViewIfNeeded();
    await languageButton.tap();
    for (const code of ['en', 'zh-TW', 'es', 'ja', 'ko', 'fr', 'pt-BR']) {
      const option = sidebar.getByTestId(`sidebar-language-option-${code}`);
      await option.scrollIntoViewIfNeeded();
      await expect(option).toBeInViewport();
      await expect(option).toBeEnabled();
    }
    const spanish = sidebar.getByTestId('sidebar-language-option-es');
    await spanish.scrollIntoViewIfNeeded();
    await expect(spanish).toBeInViewport();
    await expect(spanish).toHaveText('Español');
    expect(
      await spanish.locator('span').evaluate((label) => label.scrollWidth - label.clientWidth)
    ).toBe(0);
    await spanish.tap();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(sidebar.getByTestId('sidebar-new-checklist')).toContainText('Nueva lista');

    await languageButton.scrollIntoViewIfNeeded();
    await languageButton.tap();
    await spanish.scrollIntoViewIfNeeded();
    await expect(spanish).toHaveAttribute('aria-pressed', 'true');
    await expect(spanish).toBeInViewport();
    await spanish.tap();
    await sidebar.getByTestId('sidebar-toggle').tap();

    await page.getByTestId('topbar-new').tap();
    const dialog = page.getByTestId('new-checklist-dialog');
    await expect(dialog.getByRole('heading')).toHaveText('Crear lista a partir de');
    const recommended = dialog.getByTestId('new-checklist-option-recommended');
    await recommended.scrollIntoViewIfNeeded();
    await expect(recommended).toBeInViewport();
    await expect(recommended).toContainText('Listas recomendadas');
    await recommended.tap();
    const general = dialog.getByTestId('new-checklist-recommended-general');
    await general.scrollIntoViewIfNeeded();
    await expect(general).toBeInViewport();
    await expect(general).toContainText('Viaje general');
    expect(
      await general
        .locator('span.font-medium')
        .evaluate((label) => label.scrollWidth - label.clientWidth)
    ).toBe(0);
    await general.tap();

    const name = page.getByTestId('checklist-name-input');
    await expect(name).toBeVisible();
    await name.press('Enter');
    await expect(page.getByTestId('category-name').first()).toHaveText('Documentos');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320
    );
  });
});
