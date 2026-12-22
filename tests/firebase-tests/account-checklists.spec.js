import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { emailSignIn, latestEmailTarget, openAccount } from './authPreviewHelpers.js';

const email = () => `account-${randomUUID()}@example.com`;

/**
 * Sign in through the same Email link UI as the development preview.
 * @param {object} page - Browser page.
 * @param {object} request - Emulator request client.
 * @param {string} address - Unique test address.
 * @returns {Promise<void>} Resolved after closing the account dialog.
 */
async function signIn(page, request, address) {
  await openAccount(page);
  await emailSignIn(page, request, address);
  await page.getByTestId('account-close').click();
}

/**
 * Open the checklist creation dialog and select the blank source.
 * @param {object} page - Browser page.
 * @returns {Promise<void>} Resolved after dispatching the creation.
 */
async function createBlank(page) {
  await page.getByTestId('sidebar-new-checklist').click();
  await page.getByTestId('new-checklist-option-empty').click();
}

/**
 * Rename the selected checklist through its inline editor.
 * @param {object} page - Browser page.
 * @param {string} name - Proposed name.
 * @returns {Promise<void>} Resolved after the new name is visible.
 */
async function rename(page, name) {
  await page.getByTestId('checklist-name').click();
  await page.getByTestId('checklist-name-input').fill(name);
  await page.getByTestId('checklist-name-input').press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText(name);
}

/**
 * Inspect the original guest keys without changing them.
 * @param {object} page - Browser page.
 * @returns {Promise<Array<string|null>>} Stored guest data, templates and last-opened ID.
 */
async function guestData(page) {
  return page.evaluate(() => [
    localStorage.getItem('packingListApp'),
    localStorage.getItem('packingListTemplates'),
    localStorage.getItem('packingListLastOpenedChecklistId'),
  ]);
}

/**
 * Deliver a different account's Email link from an isolated browser to the chosen tab.
 * @param {object} page - Tab whose Auth session changes.
 * @param {object} request - Emulator request client.
 * @param {object} browser - Browser used for isolated link delivery.
 * @param {string} address - Receiving account.
 * @returns {Promise<void>} Resolved after the new account is visible.
 */
async function switchAccount(page, request, browser, address) {
  const sender = await browser.newContext();
  try {
    const source = await sender.newPage();
    await source.goto('/');
    await openAccount(source);
    await source.getByTestId('account-email').fill(address);
    await source.getByTestId('account-email-submit').click();
    await expect(source.getByTestId('account-status')).toContainText('sent');
    await page.goto(await latestEmailTarget(request, address));
    await page.getByTestId('account-use-link').click();
    await page.getByTestId('account-email').fill(address);
    await page.getByTestId('account-email-submit').click();
    await page.getByTestId('account-switch-confirm').click();
    await expect(page.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${address}`
    );
    await expect(page.getByTestId('account-dialog')).toHaveCount(0);
  } finally {
    await sender.close();
  }
}

test('G to A to B to G preserves stored guest data and the same confirmed account ID', async ({
  page,
  request,
  browser,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await createBlank(page);
  const guestInput = page.getByTestId('checklist-name-input');
  await guestInput.fill('Guest G');
  await guestInput.press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest G');
  await page.getByTestId('add-category-button').click();
  await page.getByTestId('category-name-input').fill('Guest clothes');
  await page.getByTestId('category-name-input').press('Enter');

  const guestRow = page
    .getByTestId('sidebar-checklist-item')
    .getByText('Guest G', { exact: true })
    .first();
  const guestId = await guestRow.evaluate((node) =>
    node.closest('[data-checklist-id]').getAttribute('data-checklist-id')
  );
  await page.getByTestId(`overflow-trigger-checklist-${guestId}`).first().click();
  await page.getByTestId(`overflow-action-save-template-checklist-${guestId}`).first().click();
  await page.getByTestId('save-template-name').fill('Guest template');
  await page.getByTestId('save-template-confirm').click();
  await expect(page.getByTestId('save-template-confirm')).toHaveCount(0);
  const originalGuest = await guestData(page);
  expect(originalGuest[1]).toContain('Guest template');
  expect(originalGuest[1]).toContain('Guest clothes');

  const alice = email();
  await signIn(page, request, alice);
  await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
  await expect(page.getByTestId('sidebar-templates-button')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await page.getByTestId('sidebar-new-checklist').click();
  await expect(page.getByTestId('new-checklist-option-template')).toHaveCount(0);
  await expect(page.getByTestId('new-checklist-option-recommended')).toHaveCount(0);
  await page.getByTestId('new-checklist-option-empty').click();
  await rename(page, 'Account A');
  const accountRow = page.getByTestId('sidebar-checklist-item');
  const listId = await accountRow.getAttribute('data-checklist-id');
  expect(listId).toBeTruthy();
  await expect(page.getByTestId('add-category-button')).toHaveCount(0);
  await expect(page.locator('[data-testid^="overflow-trigger-checklist-"]')).toHaveCount(0);
  await expect(accountRow).not.toHaveClass(/cursor-grab/);
  expect(await guestData(page)).toEqual(originalGuest);

  await page.reload();
  await expect(page.getByTestId('checklist-name')).toHaveText('Account A');
  await expect(accountRow).toHaveAttribute('data-checklist-id', listId);
  await switchAccount(page, request, browser, email());
  await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
  await expect(accountRow).toHaveCount(0);
  expect(await guestData(page)).toEqual(originalGuest);

  await openAccount(page);
  await page.getByTestId('account-sign-out').click();
  await page.getByTestId('account-close').click();
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest G');
  await expect(page.getByTestId('category-name')).toHaveText('Guest clothes');
  expect(await guestData(page)).toEqual(originalGuest);
  await page.getByTestId('sidebar-templates-button').click();
  await expect(page.getByTestId('sidebar-templates-dropdown')).toContainText('Guest template');
  await page.keyboard.press('Escape');
  await rename(page, 'Guest G after return');
  await page.reload();
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest G after return');
  expect(errors).toEqual([]);
});

test('a blocked initial reader waits, can retry, and can return to the guest', async ({
  page,
  request,
}) => {
  await page.route('http://127.0.0.1:8080/**', (route) => route.abort());
  await page.goto('/');
  await signIn(page, request, email());
  const preview = page.getByTestId('account-checklist-preview');
  await expect(preview).toContainText('Still waiting', { timeout: 12000 });
  await expect(page.getByTestId('account-checklists-empty')).toHaveCount(0);
  await page.getByTestId('account-checklists-retry').click();
  await expect(page.getByTestId('account-checklists-empty')).toHaveCount(0);
  await page.getByTestId('account-checklists-exit').click();
  await page.getByTestId('account-sign-out').click();
  await page.getByTestId('account-close').click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByTestId('sidebar-templates-button')).toBeVisible();
});

test('an offline rename preserves input and blocks exit until the SDK confirms it', async ({
  page,
  request,
  context,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  const title = page.getByTestId('checklist-name');
  await title.click();
  const input = page.getByTestId('checklist-name-input');
  await input.fill('Retained while offline');
  await context.setOffline(true);
  await input.press('Enter');
  await expect(input).toHaveValue('Retained while offline');
  await expect(input).toBeDisabled();
  await openAccount(page);
  await expect(page.getByTestId('account-sign-out')).toBeDisabled();
  await page.getByTestId('account-close').click();
  await context.setOffline(false);
  await expect(title).toHaveText('Retained while offline');
  await openAccount(page);
  await expect(page.getByTestId('account-sign-out')).toBeEnabled();
});

test('a rejected rename keeps the draft and supports keyboard cancellation on a narrow viewport', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  await expect(page.getByTestId('checklist-name')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('user-locale', 'zh-TW'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId('account-checklist-preview')).toContainText('帳戶預覽');
  const title = page.getByTestId('checklist-name');
  await expect(title).toBeVisible();
  const originalName = await title.textContent();
  await title.focus();
  await title.press('Enter');
  const input = page.getByTestId('checklist-name-input');
  await expect(input).toBeFocused();
  const rejectedName = 'x'.repeat(101);
  await input.fill(rejectedName);
  await input.press('Enter');
  await expect(page.getByTestId('account-checklist-preview').getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue(rejectedName);
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(title).toBeFocused();
  await expect(title).toHaveText(originalName);
});

test('a sibling tab switches accounts without exposing or changing the original rejected draft', async ({
  page,
  request,
  browser,
  context,
}) => {
  const alice = email();
  await page.goto('/');
  await signIn(page, request, alice);
  await createBlank(page);
  const title = page.getByTestId('checklist-name');
  await title.click();
  const input = page.getByTestId('checklist-name-input');
  const rawDraft = `  ${'x'.repeat(101)}  `;
  await input.fill(rawDraft);
  await input.press('Enter');
  await expect(page.getByTestId('account-checklist-preview').getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue(rawDraft);

  const sibling = await context.newPage();
  try {
    await sibling.goto('/');
    await expect(sibling.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${alice}`
    );
    await switchAccount(sibling, request, browser, email());
    await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
    await expect(input).toHaveCount(0);
    await expect(page.getByTestId('sidebar-checklist-item')).toHaveCount(0);

    await switchAccount(sibling, request, browser, alice);
    await expect(input).toHaveValue(rawDraft);
    await input.press('Escape');
    await expect(title).toBeVisible();
  } finally {
    await sibling.close();
  }
});

for (const state of ['editing', 'rejected']) {
  test(`can discard a retained ${state} rename when the returning account reader is blocked`, async ({
    page,
    request,
    browser,
    context,
  }) => {
    const owner = email();
    await page.goto('/');
    await signIn(page, request, owner);
    await createBlank(page);
    await page.getByTestId('checklist-name').click();
    const input = page.getByTestId('checklist-name-input');
    const draft = state === 'rejected' ? 'x'.repeat(101) : '   Keep this draft   ';
    await input.fill(draft);
    if (state === 'rejected') {
      await input.press('Enter');
      await expect(page.getByTestId('account-checklist-preview').getByRole('alert')).toBeVisible();
    }
    const sibling = await context.newPage();
    try {
      await sibling.goto('/');
      await expect(sibling.getByTestId('sidebar-account')).toHaveAccessibleName(
        `Signed in as ${owner}`
      );
      await switchAccount(sibling, request, browser, email());
      await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
      await page.route('http://127.0.0.1:8080/**', (route) => route.abort());
      await switchAccount(sibling, request, browser, owner);
      await expect(page.getByTestId('account-checklists-exit')).toBeVisible();
      await expect(input).toHaveCount(0);
      await page.getByTestId('account-checklists-exit').click();
      await expect(page.getByTestId('account-sign-out')).toBeDisabled();
      await page.getByTestId('account-close').click();
      await expect
        .poll(() => page.getByTestId('account-retained-rename').textContent())
        .toBe(draft);
      await page.getByTestId('account-discard-rename').click();
      await expect(page.getByTestId('account-retained-rename')).toHaveCount(0);
      await page.getByTestId('account-checklists-exit').click();
      await expect(page.getByTestId('account-sign-out')).toBeEnabled();
      await page.getByTestId('account-sign-out').click();
      await expect(page.getByTestId('account-checklist-preview')).toHaveCount(0);
    } finally {
      await sibling.close();
    }
  });
}

for (const mobile of [false, true]) {
  test(`account creation isolates the ${mobile ? 'mobile drawer' : 'desktop background'}`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await signIn(page, request, email());
    await expect(page.getByTestId('account-checklists-empty')).toBeVisible();

    if (mobile) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId('topbar-toggle').click();
    }

    const background = mobile
      ? page.getByTestId('overlay-sidebar')
      : page.locator('main').locator('..');
    const trigger = page.getByTestId('sidebar-new-checklist');
    const previousOverflow = await page.evaluate(() => document.body.style.overflow);
    await trigger.click();
    await expect(page.getByTestId('new-checklist-dialog')).toBeVisible();
    await expect(background).toHaveJSProperty('inert', true);
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await expect(page.getByTestId('new-checklist-option-empty')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('new-checklist-dialog')).toHaveCount(0);
    await expect(background).toHaveJSProperty('inert', false);
    await expect
      .poll(() => page.evaluate(() => document.body.style.overflow))
      .toBe(previousOverflow);
    await expect(trigger).toBeFocused();
  });
}

test('keyboard focus can reach Cancel without saving an account rename', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  const title = page.getByTestId('checklist-name');
  await expect(title).toBeVisible();
  const original = await title.textContent();
  await title.click();

  const input = page.getByTestId('checklist-name-input');
  const save = page.getByTestId('checklist-edit-confirm');
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  const draft = 'Keep this name unsaved';
  await input.fill(draft);
  await page.keyboard.press('Tab');
  await expect(save).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await expect(input).toHaveValue(draft);
  await expect(page.getByTestId('sidebar-checklist-item')).toHaveAccessibleName(original.trim());
  await page.keyboard.press('Enter');

  await expect(title).toHaveText(original);
  await expect(title).toBeFocused();
  await page.reload();
  await expect(title).toHaveText(original);
});
