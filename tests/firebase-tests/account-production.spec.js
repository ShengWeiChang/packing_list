import { expect, test } from '@playwright/test';

test('production remains guest-only with all Firebase preview flags set', async ({ page }) => {
  const firebaseRequests = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      ['8080', '9099'].includes(url.port) ||
      /(?:firebaseapp\.com|googleapis\.com)$/.test(url.hostname)
    ) {
      firebaseRequests.push(url.origin);
    }
  });
  await page.goto('/');
  await expect(page.getByTestId('sidebar-account')).toHaveCount(0);
  await expect(page.getByTestId('account-checklist-preview')).toHaveCount(0);
  await page.getByTestId('sidebar-new-checklist').click();
  await expect(page.getByTestId('new-checklist-option-template')).toBeVisible();
  await page.getByTestId('new-checklist-option-empty').click();
  await expect(page.getByTestId('checklist-name-input')).toBeVisible();
  expect(firebaseRequests).toEqual([]);
});
