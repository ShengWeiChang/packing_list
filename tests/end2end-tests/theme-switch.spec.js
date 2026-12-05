import { expect, test } from '@playwright/test';

test.describe('theme preference', () => {
  // Test Case 1: Follow system changes and preserve an explicit preference.
  test('follows system until the user chooses a theme and retains that choice', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const select = page.getByTestId('sidebar-theme-button');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await select.click();
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(select).toHaveAccessibleName('Switch to dark mode');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  // Test Case 2: Synchronize theme choices across tabs without altering checklist data.
  test('synchronizes preferences across tabs without changing checklist data', async ({
    page,
    context,
  }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.addInitScript(() => {
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: [{ id: 'cl', name: 'Trip', order: 0 }],
          categories: [],
          items: [],
          selectedChecklistId: 'cl',
        })
      );
      localStorage.setItem(
        'packingListTemplates',
        JSON.stringify([{ id: 'tpl', name: 'Weekend', order: 0, categories: [], items: [] }])
      );
    });
    await page.goto('/');
    const before = await page.evaluate(() => [
      localStorage.getItem('packingListApp'),
      localStorage.getItem('packingListTemplates'),
    ]);
    const other = await context.newPage();
    await other.goto('/');
    await page.getByTestId('overflow-trigger-checklist-cl').last().click();
    await page.getByTestId('overflow-action-save-template-checklist-cl').last().click();
    const input = page.getByTestId('save-template-name');
    await input.fill('Unsaved template draft');
    await expect(input).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await other.getByTestId('sidebar-theme-button').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.clock.runFor(250);
    const dialogColor = await page
      .getByRole('dialog')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(dialogColor).not.toBe('rgb(255, 255, 255)');
    expect(dialogColor).not.toBe('rgb(39, 41, 44)');
    await expect(input).toHaveCSS('background-color', dialogColor);
    await expect(input).toHaveValue('Unsaved template draft');
    await page.clock.runFor(300);
    await expect(input).toHaveCSS('background-color', 'rgb(39, 41, 44)');

    await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(
      await other.evaluate(() => [
        localStorage.getItem('packingListApp'),
        localStorage.getItem('packingListTemplates'),
      ])
    ).toEqual(before);
    await expect(other.getByTestId('sidebar-checklist-item').first()).toContainText('Trip');
    await other.close();
  });

  // Test Case 3: Use the theme control in the mobile drawer and preserve accessibility.
  test('switches theme in the mobile drawer with reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.goto('/');
    await page.getByTestId('topbar-toggle').click();
    const select = page.getByTestId('sidebar-theme-button');
    await expect(select).toHaveAccessibleName('Switch to dark mode');
    await select.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByTestId('sidebar-language-button')).toBeVisible();
  });
  // Test Case 4: Preserve visible interaction and target size in collapsed sidebar.
  test('keeps the collapsed theme control reachable by keyboard and pointer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.locator('aside')).toHaveAttribute('data-expanded', 'false');
    const control = page.getByTestId('sidebar-theme-button');
    await expect.poll(async () => (await control.boundingBox()).width).toBeGreaterThanOrEqual(44);
    await control.focus();
    await expect(control).toBeFocused();
    await control.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  // Test Case 5: Check one shared progress in rendered colors and screenshot pixels.
  test('moves surfaces text and borders together and respects reduced motion', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      const categories = Array.from({ length: 6 }, (_, index) => ({
        id: `cat${index}`,
        name: `Category ${index}`,
        checklistId: 'cl',
        order: index,
      }));
      const items = Array.from({ length: 51 }, (_, index) => ({
        id: `item${index}`,
        name: `Travel item ${index}`,
        quantity: 1,
        categoryId: `cat${index % 6}`,
        checklistId: 'cl',
        order: index,
        isPacked: index === 0,
        isPending: false,
      }));
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: [{ id: 'cl', name: 'Trip', order: 0 }],
          categories,
          items,
          selectedChecklistId: 'cl',
        })
      );
    });
    await page.goto('/');
    await expect(page.getByTestId('item-checkbox')).toHaveCount(51);
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    const read = () =>
      page.evaluate(() => {
        const category = document.querySelector('[data-testid="category-card"]');
        const aside = document.querySelector('aside');
        const numbers = (value) =>
          value.match(/[\d.]+/g).map((channel, index) => Number(channel) * (index === 3 ? 255 : 1));
        const tokenColor = (name) => {
          const probe = document.createElement('div');
          probe.style.backgroundColor = `var(${name})`;
          document.body.append(probe);
          const color = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return color;
        };
        return [
          getComputedStyle(document.querySelector('main')).backgroundColor,
          getComputedStyle(aside).backgroundColor,
          getComputedStyle(category).backgroundColor,
          getComputedStyle(aside).borderRightColor,
          getComputedStyle(category).color,
          getComputedStyle(document.querySelector('[data-testid="item-name"]')).color,
          tokenColor('--overlay'),
          tokenColor('--shadow-light'),
        ].map(numbers);
      });
    const first = await read();
    const control = page.getByTestId('sidebar-theme-button');
    const firstIcon = await control.locator('svg').innerHTML();
    await expect(control).toHaveText('Dark');
    await control.click();
    await expect(control).toHaveText('Dark');
    expect(await control.locator('svg').innerHTML()).toBe(firstIcon);
    await page.clock.runFor(125);
    await expect(control).toHaveText('Dark');
    expect(await control.locator('svg').innerHTML()).toBe(firstIcon);
    await page.clock.runFor(125);
    const middle = await read();
    await expect(page.locator('[data-testid="item-checkbox"]:checked').first()).toHaveCSS(
      'background-color',
      await page
        .getByTestId('progress-bar-fill')
        .first()
        .evaluate((element) => getComputedStyle(element).backgroundColor)
    );

    const bounds = await page.getByTestId('category-card').first().boundingBox();
    const unchecked = page.locator('[data-testid="item-checkbox"]:not(:checked)').first();
    await expect(unchecked).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const box = await unchecked.boundingBox();
    const screenshot = await page.screenshot();
    const pixels = await page.evaluate(
      async ({ bytes, points }) => {
        const image = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: 'image/png' })
        );
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3));
      },
      {
        bytes: [...screenshot],
        points: [
          [1270, 10],
          [100, 400],
          [Math.round(bounds.x + 16), Math.round(bounds.y + 16)],
          [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)],
        ],
      }
    );
    pixels.forEach((pixel, index) =>
      pixel.forEach((value, channel) =>
        expect(
          Math.abs(value - middle[Math.min(index, 2)][channel]),
          JSON.stringify({ pixels, middle, index, channel })
        ).toBeLessThanOrEqual(2)
      )
    );
    await page.clock.runFor(32);
    await expect(control).toHaveText('Light');
    expect(await control.locator('svg').innerHTML()).not.toBe(firstIcon);
    await page.clock.runFor(300);
    const last = await read();
    const progress = (middle[0][0] - first[0][0]) / (last[0][0] - first[0][0]);
    expect(progress).toBeGreaterThan(0.3);
    expect(progress).toBeLessThan(0.7);
    middle.forEach((color, index) =>
      color.forEach((value, channel) => {
        const expected =
          first[index][channel] + (last[index][channel] - first[index][channel]) * progress;
        expect(Math.abs(value - expected)).toBeLessThanOrEqual(2);
      })
    );
    await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
    await control.click();
    await page.clock.runFor(250);
    const reverseMiddle = await read();
    const reverseScreenshot = await page.screenshot();
    const reverseCheckboxPixel = await page.evaluate(
      async ({ bytes, x, y }) => {
        const image = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: 'image/png' })
        );
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
      },
      {
        bytes: [...reverseScreenshot],
        x: Math.round(box.x + box.width / 2),
        y: Math.round(box.y + box.height / 2),
      }
    );
    reverseCheckboxPixel.forEach((value, channel) =>
      expect(Math.abs(value - reverseMiddle[2][channel])).toBeLessThanOrEqual(2)
    );
    const reverseProgress = (reverseMiddle[0][0] - last[0][0]) / (first[0][0] - last[0][0]);
    expect(reverseProgress).toBeGreaterThan(0.3);
    expect(reverseProgress).toBeLessThan(0.7);
    reverseMiddle.forEach((color, index) =>
      color.forEach((value, channel) => {
        const expected =
          last[index][channel] + (first[index][channel] - last[index][channel]) * reverseProgress;
        expect(Math.abs(value - expected)).toBeLessThanOrEqual(2);
      })
    );
    await page.clock.runFor(300);
    await control.click();
    await page.clock.runFor(550);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('sidebar-theme-button').click();
    expect(await read()).toEqual(first);
    await expect(control).toHaveText('Dark');
    expect(await control.locator('svg').innerHTML()).toBe(firstIcon);
    await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
  });
  // Test Case 6: Initialize from the system when preference storage cannot be read.
  test('uses the system theme when reading the saved preference fails', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const original = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'user-theme') throw new DOMException('denied', 'SecurityError');
        return original.call(this, key);
      };
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByTestId('sidebar-theme-button')).toHaveAccessibleName(
      'Switch to light mode'
    );
  });

  // Test Case 7: Keep fixed completion artwork legible during cross-tab theme changes.
  test('keeps completion artwork legible during cross-tab theme changes', async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: [{ id: 'cl', name: 'Trip', order: 0 }],
          categories: [{ id: 'cat', name: 'Clothes', checklistId: 'cl', order: 0 }],
          items: [
            {
              id: 'i',
              name: 'Hat',
              quantity: 1,
              categoryId: 'cat',
              checklistId: 'cl',
              order: 0,
              isPacked: false,
              isPending: false,
            },
          ],
          selectedChecklistId: 'cl',
        })
      );
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('item-checkbox').click();
    const overlay = page.getByTestId('packing-completion-overlay');
    await expect(overlay).toBeVisible();
    await expect(page.getByTestId('category-checkbox')).toHaveCSS(
      'background-color',
      'rgb(131, 199, 145)'
    );

    await expect(page.getByTestId('packing-completion-skip')).toHaveCSS(
      'background-color',
      'rgb(33, 33, 33)'
    );
    await expect(overlay.locator('.packing-completion-overlay__sticker-copy strong')).toHaveCSS(
      'color',
      'rgb(33, 33, 33)'
    );
    await expect(overlay.locator('.packing-completion-overlay__sticker-date')).toHaveCSS(
      'color',
      'rgb(100, 100, 100)'
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() => localStorage.setItem('user-theme', 'light'));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const samples = await overlay.evaluate(async (element) => {
      const samples = [];
      const start = performance.now();
      do {
        const skip = getComputedStyle(element.querySelector('.packing-completion-overlay__skip'));
        samples.push([
          skip.backgroundColor,
          skip.borderTopColor,
          skip.color,
          getComputedStyle(
            element.querySelector('.packing-completion-overlay__sticker-copy strong')
          ).color,
          getComputedStyle(element.querySelector('.packing-completion-overlay__sticker-date'))
            .color,
        ]);
        await new Promise(requestAnimationFrame);
      } while (performance.now() - start < 550);
      return samples;
    });
    expect(samples.length).toBeGreaterThan(2);
    for (const colors of samples)
      expect(colors).toEqual([
        'rgb(33, 33, 33)',
        'rgb(33, 33, 33)',
        'rgb(255, 255, 255)',
        'rgb(33, 33, 33)',
        'rgb(100, 100, 100)',
      ]);
    await other.close();
    await page.getByTestId('packing-completion-skip').click();
    await expect(overlay).toBeHidden();
  });
  // Test Case 8: Keep checkbox surfaces transparent and preserve forced-color semantics.
  test('keeps checkbox surfaces in sync and preserves forced-color states', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
      localStorage.setItem(
        'packingListApp',
        JSON.stringify({
          checklists: [{ id: 'cl', name: 'Trip', order: 0 }],
          categories: [{ id: 'cat', name: 'Clothes', checklistId: 'cl', order: 0 }],
          items: [
            {
              id: 'i',
              name: 'Hat',
              quantity: 1,
              categoryId: 'cat',
              checklistId: 'cl',
              order: 0,
              isPacked: false,
              isPending: false,
            },
            {
              id: 'i2',
              name: 'Shirt',
              quantity: 1,
              categoryId: 'cat',
              checklistId: 'cl',
              order: 1,
              isPacked: false,
              isPending: false,
            },
          ],
          selectedChecklistId: 'cl',
        })
      )
    );
    await page.goto('/');
    const item = page.getByTestId('item-checkbox').first();
    await expect(item).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.getByTestId('sidebar-theme-button').click();
    await expect(item).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
    await item.click();
    await expect(item).toBeChecked();
    const fill = page.getByTestId('progress-bar-fill').first();
    await expect(item).toHaveCSS(
      'background-color',
      await fill.evaluate((element) => getComputedStyle(element).backgroundColor)
    );
    expect(await item.evaluate((element) => getComputedStyle(element, '::before').color)).toBe(
      'rgb(39, 41, 44)'
    );

    const category = page.getByTestId('category-checkbox');
    await expect(category).toHaveJSProperty('indeterminate', true);
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(category).toHaveCSS('appearance', 'auto');
    await expect(category).toHaveJSProperty('indeterminate', true);
    expect(
      await category.evaluate((element) => getComputedStyle(element, '::before').content)
    ).toBe('none');
  });

  // Test Case 9: Preserve the latest choice during a running scene transition.
  test('settles on the latest choice during rapid toggles', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.getByTestId('sidebar-theme-button').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.clock.runFor(160);
    const beforeReverse = await page
      .locator('aside')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.getByTestId('sidebar-theme-button').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(
      await page.locator('aside').evaluate((element) => getComputedStyle(element).backgroundColor)
    ).toBe(beforeReverse);
    await page.clock.runFor(550);
    await expect.poll(() => page.evaluate(() => document.documentElement.className)).toBe('');
    expect(await page.evaluate(() => localStorage.getItem('user-theme'))).toBe('light');
    await page.evaluate(() => {
      const control = document.querySelector('[data-testid="sidebar-theme-button"]');
      control.click();
      control.click();
    });
    await page.clock.runFor(550);
    await expect.poll(() => page.evaluate(() => document.documentElement.className)).toBe('');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => localStorage.getItem('user-theme'))).toBe('light');
  });

  // Test Case 10: Keep the day/night animation independent of the snapshot API.
  test('switches without requiring the view transition API', async ({ page }) => {
    await page.addInitScript(() => {
      document.startViewTransition = undefined;
    });
    await page.goto('/');
    await page.getByTestId('sidebar-theme-button').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('aside')).toHaveCSS('background-color', 'rgb(39, 41, 44)');
    await expect.poll(() => page.evaluate(() => document.documentElement.className)).toBe('');
    const warnings = [];
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await page.getByTestId('sidebar-theme-button').click();
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--overlay', 'rgb(10% 20% 30% / 50%)');
      document.querySelector('[data-testid="sidebar-theme-button"]').click();
    });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
    expect(
      await page.evaluate(() => document.documentElement.style.getPropertyValue('--overlay'))
    ).toBe('');
    expect(warnings).toContain(
      'Theme transition skipped because a managed color format is unsupported.'
    );
  });
});
