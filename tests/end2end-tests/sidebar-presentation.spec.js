/*
================================================================================
File: tests/end2end-tests/sidebar-presentation.spec.js
Description: Sidebar typography, collapsed navigation and settings presentation.
License: MIT (SPDX: MIT)
================================================================================
*/

import { expect, test } from '@playwright/test';

import { checkTouchHold } from './touchDragHelpers.js';

const scenarios = [
  { name: 'phone', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'tablet', viewport: { width: 820, height: 1180 }, hasTouch: true },
  { name: 'desktop', viewport: { width: 1280, height: 800 }, hasTouch: false },
];

/**
 * Read the visible row geometry and typography rather than its CSS class names.
 * @param {import('@playwright/test').Locator} locator - Visible menu option.
 * @returns {Promise<object>} Computed row presentation.
 */
async function rowStyle(locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      height: element.getBoundingClientRect().height,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      paddingTop: style.paddingTop,
      paddingBottom: style.paddingBottom,
      paddingLeft: style.paddingLeft,
    };
  });
}

// English and Traditional Chinese presentation on phone, tablet, and desktop.
for (const scenario of scenarios) {
  test.describe(scenario.name, () => {
    test.use({ viewport: scenario.viewport, hasTouch: scenario.hasTouch });

    for (const locale of ['en', 'zh-TW']) {
      // Test Cases 1–6: sidebar presentation stays consistent in each configuration.
      test(`sidebar presentation stays consistent in ${locale}`, async ({ page }) => {
        await page.addInitScript(
          ({ language, withoutObserver }) => {
            if (withoutObserver) window.ResizeObserver = undefined;
            localStorage.setItem('user-locale', language);
            localStorage.setItem(
              'packingListApp',
              JSON.stringify({
                checklists: [
                  { id: 'trip-1', name: '新清單：日本與加拿大旅行', order: 30 },
                  { id: 'trip-2', name: 'Travel checklist with a longer name', order: 29 },
                  ...Array.from({ length: 28 }, (_, index) => ({
                    id: `extra-${index}`,
                    name: `長清單名稱 ${index}`,
                    order: index,
                  })),
                ],
                categories: [],
                items: [],
                selectedChecklistId: 'trip-1',
              })
            );
            localStorage.setItem(
              'packingListTemplates',
              JSON.stringify(
                Array.from({ length: 20 }, (_, index) => ({
                  id: `template-${index}`,
                  name: `範本 Template ${index}`,
                  order: index,
                  categories: [],
                  items: [],
                }))
              )
            );
          },
          { language: locale, withoutObserver: scenario.name === 'desktop' && locale === 'zh-TW' }
        );
        await page.goto('/');
        if (scenario.name === 'phone') await page.getByTestId('topbar-toggle').click();
        if (scenario.name === 'tablet') {
          const animationControl = await page.addStyleTag({
            content: '[data-sidebar-delayed-menu] { animation-play-state: paused !important; }',
          });
          try {
            const frames = await page.evaluate(async () => {
              document.querySelector('[data-testid="sidebar-toggle"]').click();
              await Promise.resolve();
              const menu = document.querySelector('[data-sidebar-delayed-menu]');
              if (!menu) throw new Error('Sidebar delayed menu was not created');
              menu.getBoundingClientRect();
              const animation = menu
                .getAnimations()
                .find((entry) => entry.animationName?.startsWith('sidebar-overflow-reveal'));
              if (!animation) throw new Error('Sidebar reveal animation was not created');
              await animation.ready;
              return [0, 200, 450].map((time) => {
                animation.currentTime = time;
                const style = getComputedStyle(menu);
                return { time, opacity: Number(style.opacity), visibility: style.visibility };
              });
            });
            expect(frames.slice(0, 2)).toEqual([
              { time: 0, opacity: 0, visibility: 'hidden' },
              { time: 200, opacity: 0, visibility: 'hidden' },
            ]);
            expect(frames[2]).toEqual({ time: 450, opacity: 1, visibility: 'visible' });
          } finally {
            await animationControl.evaluate((element) => element.remove());
          }
        }
        const sidebar = page.locator('aside');
        await expect(sidebar).toHaveAttribute('data-expanded', 'true');
        const labels = sidebar.locator('[data-sidebar-label]');
        await expect(labels).toHaveCount(3);
        for (const label of await labels.all()) await expect(label).toHaveCSS('opacity', '1');
        if (scenario.hasTouch && locale === 'en') {
          const client = await page.context().newCDPSession(page);
          await checkTouchHold(page, client, sidebar.getByTestId('sidebar-checklist-item').first());
          await checkTouchHold(
            page,
            client,
            sidebar.locator('[data-testid^=overflow-trigger-checklist-]').first(),
            { shouldDrag: false }
          );
        }
        const labelStyles = await labels.evaluateAll((elements) =>
          elements.map((element) => {
            const style = getComputedStyle(element);
            return {
              x: element.getBoundingClientRect().x,
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
            };
          })
        );
        expect(new Set(labelStyles.map((style) => style.x)).size).toBe(1);
        expect(labelStyles[1].fontSize).toBe(labelStyles[2].fontSize);
        expect(labelStyles[1].lineHeight).toBe(labelStyles[2].lineHeight);
        expect(parseFloat(labelStyles[1].fontSize)).toBeLessThan(
          parseFloat(labelStyles[0].fontSize)
        );
        const iconGeometry = await sidebar.evaluate((element) =>
          [
            'sidebar-new-checklist',
            'sidebar-templates-button',
            'sidebar-theme-button',
            'sidebar-language-button',
          ].map((id) => {
            const button = element.querySelector(`[data-testid="${id}"]`);
            const box = button.getBoundingClientRect();
            const icon = button.querySelector('svg').getBoundingClientRect();
            return {
              x: icon.x + icon.width / 2,
              dy: icon.y + icon.height / 2 - (box.y + box.height / 2),
              height: box.height,
            };
          })
        );
        for (const icon of iconGeometry) expect(Math.abs(icon.dy)).toBeLessThan(1);
        const iconCenters = iconGeometry.map((icon) => icon.x);
        expect(Math.max(...iconCenters) - Math.min(...iconCenters)).toBeLessThan(1);
        for (const icon of iconGeometry.slice(1)) {
          if (scenario.hasTouch) expect(icon.height).toBeGreaterThanOrEqual(44);
          expect(icon.height).toBeLessThanOrEqual(44);
        }
        const overflowCenters = await sidebar
          .locator('[data-testid^="overflow-trigger-checklist-"]')
          .evaluateAll((buttons) =>
            buttons.slice(0, 2).map((button) => {
              const box = button.getBoundingClientRect();
              const icon = button.querySelector('svg').getBoundingClientRect();
              return {
                x: icon.x + icon.width / 2,
                dx: icon.x + icon.width / 2 - (box.x + box.width / 2),
                dy: icon.y + icon.height / 2 - (box.y + box.height / 2),
              };
            })
          );
        expect(overflowCenters).toHaveLength(2);
        for (const center of overflowCenters) {
          expect(Math.abs(center.dx)).toBeLessThan(1);
          expect(Math.abs(center.dy)).toBeLessThan(1);
        }
        expect(Math.abs(overflowCenters[0].x - overflowCenters[1].x)).toBeLessThan(1);
        expect(
          await sidebar
            .locator('[data-testid=sidebar-language-settings] [data-sidebar-control]')
            .evaluateAll((elements) => elements.map((element) => element.dataset.testid))
        ).toEqual(['sidebar-templates-button', 'sidebar-theme-button', 'sidebar-language-button']);
        if (scenario.name === 'phone') {
          const phoneScrollport = sidebar.getByTestId('sidebar-checklists-scrollport');
          await expect(phoneScrollport).toHaveCSS('overflow-y', 'auto');
          await phoneScrollport.evaluate((element) => {
            element.scrollTop = 200;
          });
          expect(await phoneScrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
          await phoneScrollport.evaluate((element) => {
            element.scrollTop = 0;
          });
        }

        await page.getByTestId('sidebar-templates-button').click();
        const templateMenu = page.getByTestId('sidebar-templates-dropdown');
        const templateStyle = await rowStyle(page.getByTestId('sidebar-template-use-template-0'));
        await page.screenshot({ path: test.info().outputPath('sidebar-templates-menu.png') });
        await page.getByTestId('sidebar-template-use-template-19').scrollIntoViewIfNeeded();
        await expect(templateMenu).toBeVisible();
        expect(await templateMenu.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('sidebar-templates-button')).toBeFocused();
        await page.getByTestId('sidebar-language-button').click();
        const languageStyle = await rowStyle(
          page.getByTestId(`sidebar-language-option-${locale === 'en' ? 'zh-TW' : 'en'}`)
        );
        expect(languageStyle).toEqual(templateStyle);
        await page.screenshot({ path: test.info().outputPath('sidebar-language-menu.png') });
        await page.getByTestId('sidebar-language-button').click();
        const overflow = sidebar.locator('[data-testid^="overflow-trigger-checklist-"]').first();
        if (scenario.hasTouch) {
          const name = sidebar.locator('[data-sidebar-checklist-label]').first();
          const [nameBounds, menuBounds] = await Promise.all([
            name.boundingBox(),
            overflow.boundingBox(),
          ]);
          expect(nameBounds.x + nameBounds.width).toBeLessThanOrEqual(menuBounds.x);
        }
        await overflow.click();
        const overflowStyle = await rowStyle(
          page.locator('[data-testid^="overflow-action-edit-checklist-"]').first()
        );
        expect(templateStyle).toEqual(overflowStyle);
        await page.keyboard.press('Escape');

        if (scenario.name !== 'phone') {
          const expandedScrollport = sidebar.getByTestId('sidebar-checklists-scrollport');
          await expect(expandedScrollport).toHaveCSS('overflow-y', 'auto');
          await expandedScrollport.evaluate((element) => {
            element.scrollTop = 250;
          });
          expect(await expandedScrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(
            0
          );
          await page.getByTestId('sidebar-toggle').click();
          await expect(sidebar).toHaveAttribute('data-expanded', 'false');
          await expect(page.locator('main')).toHaveCSS('filter', 'none');
          const scrollport = sidebar.getByTestId('sidebar-checklists-scrollport');
          await expect(scrollport).toHaveCSS('overflow-y', 'clip');
          expect(await scrollport.evaluate((element) => element.scrollTop)).toBe(0);
          await scrollport.evaluate((element) => {
            element.scrollTop = 200;
          });
          expect(await scrollport.evaluate((element) => element.scrollTop)).toBe(0);
          const scrollBounds = await scrollport.boundingBox();
          await page.mouse.move(scrollBounds.x + scrollBounds.width / 2, scrollBounds.y + 10);
          await page.mouse.wheel(0, 400);
          expect(await scrollport.evaluate((element) => element.scrollTop)).toBe(0);
          const tiles = sidebar.getByTestId('sidebar-checklist-item');
          await expect(tiles.last()).toBeHidden();
          await tiles.last().evaluate((element) => element.focus());
          await expect(tiles.last()).not.toBeFocused();
          for (const tile of (await tiles.all()).slice(0, 2)) {
            const initial = tile.locator('[data-sidebar-initial]');
            await expect(initial).toHaveCSS('opacity', '1');
            const geometry = await initial.evaluate((element) => {
              const text = document.createRange();
              text.selectNodeContents(element);
              const glyph = text.getBoundingClientRect();
              const tile = element.closest('button').getBoundingClientRect();
              const heading = element
                .closest('aside')
                .querySelector('[data-sidebar-heading]')
                .getBoundingClientRect();
              return {
                left: glyph.left - tile.left,
                right: tile.right - glyph.right,
                headingDifference: glyph.left - heading.left,
              };
            });
            expect(geometry.left).toBeGreaterThan(0);
            expect(geometry.right).toBeGreaterThan(0);
            expect(Math.abs(geometry.headingDifference)).toBeLessThan(1);
          }
          const visibleCount = () =>
            tiles.evaluateAll(
              (elements) =>
                elements.filter((element) => getComputedStyle(element).visibility === 'visible')
                  .length
            );
          const beforeResize = await visibleCount();
          expect(beforeResize).toBeGreaterThan(1);
          await tiles.first().focus();
          for (let index = 0; index < beforeResize; index++) await page.keyboard.press('Tab');
          await expect(page.getByTestId('sidebar-templates-button')).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(page.getByTestId('sidebar-theme-button')).toBeFocused();
          if (scenario.name === 'desktop') {
            const lastVisibleIndex = await tiles.evaluateAll((elements) =>
              elements.findLastIndex(
                (element) => getComputedStyle(element).visibility === 'visible'
              )
            );
            await tiles.nth(lastVisibleIndex).focus();
            await page.setViewportSize({ width: 1280, height: 500 });
            await expect.poll(visibleCount).toBeLessThan(beforeResize);
            await expect(page.getByTestId('sidebar-toggle')).toBeFocused();
            await page.setViewportSize(scenario.viewport);
            await expect.poll(visibleCount).toBe(beforeResize);
          }
          if (scenario.name === 'tablet' && locale === 'en') {
            const client = await page.context().newCDPSession(page);
            const point = {
              x: scrollBounds.x + scrollBounds.width / 2,
              y: scrollBounds.y + scrollBounds.height / 2,
            };
            await client.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [point],
            });
            await client.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: point.x, y: point.y - 100 }],
            });
            await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            expect(await scrollport.evaluate((element) => element.scrollTop)).toBe(0);
          }
          await page.screenshot({ path: test.info().outputPath('sidebar-collapsed.png') });
          await page.getByTestId('sidebar-language-button').click();
          expect(
            (await page.getByTestId('sidebar-language-dropdown').boundingBox()).width
          ).toBeGreaterThanOrEqual(200);
          await expect(page.getByTestId('sidebar-language-option-en')).toBeVisible();
          await page.keyboard.press('Escape');
          await page.getByTestId('sidebar-toggle').click();
          await expect(sidebar).toHaveAttribute('data-expanded', 'true');
          const reopenedScrollport = sidebar.getByTestId('sidebar-checklists-scrollport');
          await expect(reopenedScrollport).toHaveCSS('overflow-y', 'auto');
          await expect
            .poll(() =>
              reopenedScrollport.evaluate((element) => element.scrollWidth - element.clientWidth)
            )
            .toBeLessThanOrEqual(0);
          const lastTile = sidebar.getByTestId('sidebar-checklist-item').last();
          await lastTile.scrollIntoViewIfNeeded();
          expect(await reopenedScrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(
            0
          );
          await lastTile.click();
          await expect(lastTile).toHaveAttribute('aria-current', 'page');
          if (scenario.name === 'tablet') {
            await page.getByTestId('sidebar-toggle').click();
            await expect(sidebar).toHaveAttribute('data-expanded', 'true');
          }
          await reopenedScrollport.evaluate((element) => {
            element.scrollTop = 0;
          });
          const animation = await labels.evaluateAll((elements) =>
            elements.map((element) => {
              const style = getComputedStyle(element);
              return [style.animationName, style.animationDuration, style.animationDelay];
            })
          );
          expect(new Set(animation.map((entry) => JSON.stringify(entry))).size).toBe(1);
          for (const label of await labels.all()) await expect(label).toHaveCSS('opacity', '1');
          if (scenario.name === 'tablet') {
            await page.getByTestId('sidebar-toggle').click();
            await page.getByTestId('sidebar-toggle').click();
            await expect(sidebar.locator('[data-sidebar-delayed-menu]').first()).toHaveCSS(
              'opacity',
              '1'
            );
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.getByTestId('sidebar-toggle').click();
            await page.getByTestId('sidebar-toggle').click();
            const menu = sidebar.locator('[data-sidebar-delayed-menu]').first();
            await expect(menu).toHaveCSS('animation-name', 'none');
            await expect(menu).toHaveCSS('visibility', 'visible');
            await expect(menu).toHaveCSS('opacity', '1');
          }
        }
        await page.screenshot({ path: test.info().outputPath('sidebar-expanded.png') });
      });
    }
  });
}

// Short mobile drawers keep navigation and settings operable.
for (const locale of ['en', 'zh-TW']) {
  // Test Cases 7–8: short mobile sidebar remains operable in each configuration.
  test(`short mobile sidebar remains operable in ${locale}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 200 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.addInitScript((language) => {
      localStorage.setItem('user-locale', language);
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: Array.from({ length: 5 }, (_, index) => ({
            id: `trip-${index}`,
            name: `Trip ${index}`,
            order: 5 - index,
          })),
          categories: [],
          items: [],
          selectedChecklistId: 'trip-0',
        })
      );
      localStorage.setItem(
        'packingListTemplates',
        JSON.stringify(
          Array.from({ length: 8 }, (_, index) => ({
            id: `template-${index}`,
            name: `Test template ${index}`,
            order: index,
            categories: [],
            items: [],
          }))
        )
      );
    }, locale);
    await page.goto('/');
    await page.getByTestId('topbar-toggle').tap();
    const sidebar = page.getByTestId('overlay-sidebar');
    const scrollContainer = sidebar.locator('aside');
    await expect(scrollContainer).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    await expect(sidebar).not.toHaveClass(/mobile-drawer-enter-active/);
    const client = await context.newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 4, y: 160 }],
    });
    for (const y of [140, 110, 80, 50]) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: 4, y }],
      });
      await page.waitForTimeout(40);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect
      .poll(() => scrollContainer.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
    const swipeRow = sidebar.getByTestId('sidebar-checklist-item').filter({ hasText: 'Trip 1' });
    await swipeRow.scrollIntoViewIfNeeded();
    const rowBounds = await swipeRow.boundingBox();
    const beforeSwipe = await scrollContainer.evaluate((element) => element.scrollTop);
    const x = rowBounds.x + rowBounds.width / 3;
    const startY = Math.min(rowBounds.y + rowBounds.height / 2, 175);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: startY }],
    });
    for (const offset of [15, 35, 60, 85]) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: startY - offset }],
      });
      await page.waitForTimeout(40);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect
      .poll(() => scrollContainer.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(beforeSwipe);
    const target = sidebar.getByTestId('sidebar-checklist-item').filter({ hasText: 'Trip 3' });
    await target.scrollIntoViewIfNeeded();
    await target.tap();
    await expect(page.getByTestId('overlay-sidebar')).toHaveCount(0);
    await expect(page.getByTestId('checklist-name')).toHaveText('Trip 3');
    await page.getByTestId('topbar-toggle').tap();
    const keyboardTarget = sidebar
      .getByTestId('sidebar-checklist-item')
      .filter({ hasText: 'Trip 2' });
    await sidebar.getByTestId('sidebar-toggle').focus();
    for (
      let attempt = 0;
      attempt < 20 && !(await keyboardTarget.evaluate((el) => el === document.activeElement));
      attempt++
    ) {
      await page.keyboard.press('Tab');
    }
    await expect(keyboardTarget).toBeFocused();
    const bounds = await keyboardTarget.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(200);
    await page.keyboard.press('Enter');
    await expect(sidebar).toHaveCount(0);
    await expect(page.getByTestId('checklist-name')).toHaveText('Trip 2');
    await page.getByTestId('topbar-toggle').tap();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sidebar.getByTestId('sidebar-checklists-scrollport')).toHaveCSS(
      'overflow-y',
      'auto'
    );
    await page.setViewportSize({ width: 320, height: 200 });
    const language = sidebar.getByTestId('sidebar-language-button');
    await language.scrollIntoViewIfNeeded();
    await language.tap();
    const option = sidebar.getByTestId(
      `sidebar-language-option-${locale === 'en' ? 'zh-TW' : 'en'}`
    );
    await option.scrollIntoViewIfNeeded();
    await option.tap();
    const templates = sidebar.getByTestId('sidebar-templates-button');
    await templates.scrollIntoViewIfNeeded();
    await templates.focus();
    await page.keyboard.press('Enter');
    await expect(sidebar.getByTestId('sidebar-templates-dropdown')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(templates).toBeFocused();
    await page.keyboard.press('Enter');
    const template = sidebar.getByTestId('sidebar-template-use-template-7');
    await template.scrollIntoViewIfNeeded();
    await template.tap();
    await expect(sidebar).toHaveCount(0);
    await expect(page.getByTestId('template-editor-toolbar')).toContainText('Test template 7');
    await context.close();
  });
}

// Test Case 9: collapsed initials and expanded names keep the same first-character position.
test('collapsed initials and expanded names keep the same first-character position', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'packingListApp',
      JSON.stringify({
        checklists: ['新清單', 'Travel', 'Internet', 'Weekend'].map((name, order) => ({
          id: `align-${order}`,
          name,
          order,
        })),
        categories: [],
        items: [],
      })
    );
  });
  await page.goto('/');
  await expect(page.getByTestId('sidebar-checklist-item')).toHaveCount(4);
  const samples = await page.evaluate(async () => {
    const toggle = document.querySelector('[data-testid="sidebar-toggle"]');
    const rows = [...document.querySelectorAll('[data-testid="sidebar-checklist-item"]')];
    const heading = document.querySelector('[data-sidebar-heading]');
    const left = (element, firstOnly) => {
      const range = document.createRange();
      if (firstOnly) {
        range.setStart(element.firstChild, 0);
        range.setEnd(element.firstChild, 1);
      } else range.selectNodeContents(element);
      return range.getBoundingClientRect().left;
    };
    const frames = [];
    for (let run = 0; run < 2; run++) {
      toggle.click();
      await Promise.resolve();
      const start = performance.now();
      while (performance.now() - start < 450) {
        await new Promise(requestAnimationFrame);
        frames.push(
          rows.map((row) =>
            Math.max(
              Math.abs(
                left(row.querySelector('[data-sidebar-checklist-label]'), true) -
                  left(row.querySelector('[data-sidebar-initial]'), false)
              ),
              Math.abs(
                left(row.querySelector('[data-sidebar-initial]'), false) -
                  heading.getBoundingClientRect().left
              )
            )
          )
        );
      }
    }
    return frames;
  });
  expect(samples.length).toBeGreaterThan(2);
  for (const differences of samples)
    for (const difference of differences) expect(Math.abs(difference)).toBeLessThanOrEqual(1);
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 820, height: 1000 },
  { width: 390, height: 844 },
]) {
  // Test Cases 10–12: sidebar heading aligns with checklist names at each viewport width.
  test(`sidebar heading aligns with checklist names at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: ['新清單', 'Internet', 'Travel', 'Weekend'].map((name, order) => ({
            id: `alignment-${order}`,
            name,
            order,
          })),
          categories: [],
          items: [],
        })
      );
    });
    await page.goto('/');
    if (viewport.width < 600) await page.getByTestId('topbar-toggle').click();
    else if (viewport.width < 1000) await page.getByTestId('sidebar-toggle').click();
    const difference = () =>
      page.evaluate(() => {
        const heading = document.querySelector('[data-sidebar-heading]');
        return Math.max(
          ...[...document.querySelectorAll('[data-sidebar-checklist-label]')].map((name) => {
            const first = document.createRange();
            first.setStart(name.firstChild, 0);
            first.setEnd(name.firstChild, 1);
            return Math.abs(
              heading.getBoundingClientRect().left - first.getBoundingClientRect().left
            );
          })
        );
      });
    await expect.poll(difference).toBeLessThanOrEqual(1);
  });
}
