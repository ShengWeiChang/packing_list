import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import {
  emailSignIn,
  latestEmailAction,
  latestEmailTarget,
  openAccount,
} from './authPreviewHelpers.js';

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
 * Sign out through the account dialog and return to the guest editor.
 * @param {object} page - Browser page.
 * @returns {Promise<void>} Resolved after closing the account dialog.
 */
async function signOut(page) {
  await openAccount(page);
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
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
 * Submit a new category through the shared inline editor.
 * @param {object} page - Browser page.
 * @param {string} name - Category name.
 * @returns {Promise<void>} Resolves once the saved heading appears.
 */
async function addCategory(page, name) {
  await page.getByTestId('add-category-button').click();
  const input = page.getByTestId('category-name-input');
  await expect(input).toBeFocused();
  await input.fill(name);
  await input.press('Enter');
  await expect(page.getByTestId('category-name').filter({ hasText: name })).toHaveText(name);
}

/**
 * Add an item to the selected category, including when other categories are present.
 * @param {object} page - Browser page.
 * @param {string} category - Category heading.
 * @param {string} name - Item name.
 * @returns {Promise<void>} Resolves once the saved item appears.
 */
async function addItem(page, category, name) {
  const card = page.getByTestId('category-card').filter({ hasText: category });
  await card.getByTestId('add-item-button').click();
  const input = card.getByTestId('item-edit-input');
  await expect(input).toBeFocused();
  await input.fill(name);
  await input.press('Enter');
  await expect(card.getByTestId('item-name').filter({ hasText: name })).toHaveText(name);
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
 * Check the persisted guest source and its selection after a complete move.
 * @param {object} page - Browser page.
 * @returns {Promise<void>} Resolved once the published source is gone.
 */
async function expectGuestSourceRemoved(page) {
  await expect
    .poll(async () => {
      const [raw, , selected] = await guestData(page);
      const { checklists = [], categories = [], items = [] } = JSON.parse(raw ?? '{}');
      return { checklists, categories, items, selected };
    })
    .toEqual({ checklists: [], categories: [], items: [], selected: null });
}

/**
 * Deliver a different account's Email link from an isolated browser to the chosen tab.
 * @param {object} page - Tab whose Auth session changes.
 * @param {object} request - Emulator request client.
 * @param {object} browser - Browser used for isolated link delivery.
 * @param {string} address - Receiving account.
 * @param {boolean} blocked - Expect an unresolved edit to prevent switching.
 * @returns {Promise<void>} Resolved after the new account is visible.
 */
async function switchAccount(page, request, browser, address, blocked = false) {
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
    if (blocked) {
      await expect(page.getByTestId('account-handoff-blocked')).toBeVisible({ timeout: 4000 });
      expect(new URL(page.url()).searchParams.has('oobCode')).toBe(true);
      return;
    }
    await expect(page.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${address}`
    );
    await expect(page.getByTestId('account-dialog')).toHaveCount(0);
  } finally {
    await sender.close();
  }
}

test('G to A to B to G moves the list, keeps the guest template and retains the account ID', async ({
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
  const accountRow = page.getByTestId('sidebar-checklist-item');
  await expect(accountRow).toHaveAccessibleName('Guest G');
  await accountRow.click();
  await expect(page.getByTestId('category-name')).toHaveText('Guest clothes');
  await expect(page.getByTestId('sidebar-templates-button')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await page.getByTestId('sidebar-new-checklist').click();
  await expect(page.getByTestId('new-checklist-option-template')).toHaveCount(0);
  await expect(page.getByTestId('new-checklist-option-recommended')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('new-checklist-dialog')).toHaveCount(0);
  await rename(page, 'Account A');
  const retiredRoot = await rootPath(page);
  const listId = await accountRow.getAttribute('data-checklist-id');
  expect(listId).toBeTruthy();
  await expect(page.getByTestId('add-category-button')).toBeVisible();
  await expect(accountRow.locator('[data-testid^="overflow-trigger-checklist-"]')).toHaveCount(0);
  await page.getByTestId(`overflow-trigger-checklist-${listId}`).click();
  const actions = page.getByTestId(`overflow-dropdown-checklist-${listId}`);
  await expect(actions.getByRole('button')).toHaveCount(1);
  await expect(actions.getByTestId(`overflow-action-edit-checklist-${listId}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);
  await expect(accountRow).not.toHaveClass(/cursor-grab/);
  await expectGuestSourceRemoved(page);
  expect((await guestData(page))[1]).toBe(originalGuest[1]);

  await page.reload();
  await expect(page.getByTestId('checklist-name')).toHaveText('Account A');
  await expect(accountRow).toHaveAttribute('data-checklist-id', listId);
  await switchAccount(page, request, browser, email());
  await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
  await expect(accountRow).toHaveCount(0);
  const cached = await page.evaluate(async (path) => {
    const { getFirebaseClient } = await import('/source/services/firebaseClient.ts');
    const { openAccountSession } = await import('/source/services/accountSession.ts');
    const { db } = await openAccountSession(getFirebaseClient().auth.currentUser.uid);
    const sdk = await import(
      performance
        .getEntriesByType('resource')
        .find((e) => e.name.includes('/firebase_firestore.js')).name
    );
    return sdk.getDocFromCache(sdk.doc(db, path)).then(
      (d) => d.exists(),
      (e) => e.code
    );
  }, retiredRoot.split('/documents/')[1]);
  expect(cached).toBe('unavailable');
  await expectGuestSourceRemoved(page);
  expect((await guestData(page))[1]).toBe(originalGuest[1]);

  await signOut(page);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(accountRow).toHaveCount(0);
  await page.getByTestId('sidebar-templates-button').click();
  await expect(page.getByTestId('sidebar-templates-dropdown')).toContainText('Guest template');
  await page.keyboard.press('Escape');
  await createBlank(page);
  const newGuestName = page.getByTestId('checklist-name-input');
  await newGuestName.fill('Guest G after return');
  await newGuestName.press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest G after return');
  await expect
    .poll(async () => JSON.parse((await guestData(page))[0]).checklists[0]?.name)
    .toBe('Guest G after return');
  await page.reload();
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest G after return');
  expect(errors).toEqual([]);
});

test('an email callback continues while the signed-out sibling dialog stays open', async ({
  page,
  context,
  request,
}) => {
  await page.goto('/');
  await createBlank(page);
  const title = page.getByTestId('checklist-name-input');
  await title.fill('Tokyo in account A');
  await title.press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Tokyo in account A');
  const alice = email();
  await signIn(page, request, alice);
  await expect(page.getByTestId('sidebar-checklist-item')).toHaveAccessibleName(
    'Tokyo in account A'
  );
  await expectGuestSourceRemoved(page);

  await openAccount(page);
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
  await expect(page.getByTestId('account-google')).toBeEnabled();

  const next = await context.newPage();
  try {
    const bob = email();
    await next.goto('/');
    await openAccount(next);
    await next.getByTestId('account-email').fill(bob);
    await next.getByTestId('account-email-submit').click();
    await expect(next.getByTestId('account-status')).toContainText('sent');
    await next.goto(await latestEmailAction(request, bob));

    await expect(next.getByTestId('sidebar-account')).toHaveAccessibleName(`Signed in as ${bob}`);
    await expect(next.getByTestId('account-handoff-blocked')).toHaveCount(0);
    await expect(next.getByTestId('account-checklists-empty')).toBeVisible();
    await expect(page.getByTestId('account-dialog')).toBeVisible();
  } finally {
    await next.close();
  }
});

test('a failed email callback restores idle Google readiness and an active popup keeps its lock', async ({
  page,
  context,
  request,
}) => {
  await page.goto('/');
  await openAccount(page);
  const google = page.getByTestId('account-google');
  await expect(google).toBeEnabled();
  const callback = await context.newPage();
  try {
    await callback.goto('/');
    const bob = email();
    const sendLink = async () => {
      await openAccount(callback);
      await callback.getByTestId('account-email').fill(bob);
      await callback.getByTestId('account-email-submit').click();
      await expect(callback.getByTestId('account-status')).toContainText('sent');
    };
    await sendLink();
    const invalid = new URL(await latestEmailTarget(request, bob));
    invalid.searchParams.set('oobCode', 'invalid-synthetic-code');
    await callback.goto(invalid.href);
    await expect(callback.getByTestId('account-error')).toBeVisible();
    await expect(google).toBeEnabled();

    await callback.goto('/');
    await sendLink();
    await page.evaluate(async () => {
      const { popup } = await import('/source/services/accountSession.ts');
      const { promise, resolve } = Promise.withResolvers();
      window.releaseTestPopup = resolve;
      void popup(() => promise);
    });
    await callback.goto(await latestEmailAction(request, bob));
    await expect(callback.getByTestId('account-handoff-blocked')).toBeVisible();
    expect(new URL(callback.url()).searchParams.has('oobCode')).toBe(true);
    const locks = await callback.evaluate(() => navigator.locks.query());
    expect(locks.held.some(({ name }) => name.endsWith(':auth'))).toBe(true);
    expect(locks.pending.some(({ name }) => name.endsWith(':auth'))).toBe(false);
    await page.evaluate(() => window.releaseTestPopup());
    await expect(callback.getByTestId('sidebar-account')).toHaveAttribute(
      'data-account-status',
      'signed-out'
    );
    await callback.getByTestId('account-email-submit').click();
    await expect(callback.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${bob}`
    );
  } finally {
    await page.evaluate(() => window.releaseTestPopup?.());
    await callback.close();
  }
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
  await expect(title).toHaveText('Retained while offline');
  await expect(page.getByTestId('account-pending-write')).toHaveAttribute('hidden', '');
  await openAccount(page);
  await expect(page.getByTestId('account-sign-out')).toBeDisabled();
  await page.getByTestId('account-close').click();
  await context.setOffline(false);
  await expect(page.getByTestId('account-synced')).toBeVisible({ timeout: 15000 });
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
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  await expect(page.getByTestId('account-checklist-preview')).not.toContainText('帳戶預覽');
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

test('a sibling tab blocks switching until the original rejected draft is resolved', async ({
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
    const bob = email();
    await switchAccount(sibling, request, browser, bob, true);
    await expect(input).toHaveValue(rawDraft);
    await input.press('Escape');
    await expect(title).toBeVisible();
    await sibling.getByTestId('account-switch-confirm').click();
    await expect(sibling.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${bob}`
    );
    await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
    await expect(input).toHaveCount(0);
    await expect(page.getByTestId('sidebar-checklist-item')).toHaveCount(0);
    await switchAccount(sibling, request, browser, alice);
    await expect(title).toBeVisible();
  } finally {
    await sibling.close();
  }
});

for (const state of ['editing', 'rejected']) {
  test(`can discard a retained ${state} rename when the returning account reader lacks its root`, async ({
    page,
    request,
    browser,
    context,
  }) => {
    const owner = email();
    await page.goto('/');
    await signIn(page, request, owner);
    await createBlank(page);
    // Exceed the name limit so blur cannot commit this second draft.
    const privateDraft = 'Original private draft'.padEnd(101, 'a');
    await page.getByTestId('add-category-button').click();
    await page.getByTestId('category-name-input').fill(privateDraft);
    await page.getByTestId('checklist-name').click();
    const input = page.getByTestId('checklist-name-input');
    const draft = state === 'rejected' ? 'x'.repeat(101) : '   Keep this draft   ';
    await input.fill(draft);
    if (state === 'rejected') {
      await input.press('Enter');
      await expect(
        page
          .getByTestId('account-checklist-preview')
          .getByRole('alert')
          .filter({ hasText: 'Could not save' })
      ).toBeVisible();
    }
    const sibling = await context.newPage();
    try {
      await sibling.goto('/');
      await expect(sibling.getByTestId('sidebar-account')).toHaveAccessibleName(
        `Signed in as ${owner}`
      );
      const path = await rootPath(sibling);
      // Simulate an uncoordinated Auth change outside App's handoff protocol.
      const outsider = await browser.newPage();
      try {
        await outsider.goto('/');
        await signIn(outsider, request, email());
        const session = async (tab) =>
          tab.evaluate(() => {
            const key = Object.keys(localStorage).find((k) => k.startsWith('firebase:authUser:'));
            return [key, localStorage.getItem(key)];
          });
        const replace = ([key, value]) => localStorage.setItem(key, value);
        await sibling.evaluate(replace, await session(outsider));
        await expect(page.getByTestId('account-handoff-blocked')).toBeVisible();
        await expect(input).toHaveCount(0);
        await expect(page.getByTestId('sidebar-checklist-item')).toHaveCount(0);
        const restarted = await context.newPage();
        await restarted.goto('/');
        await expect(restarted.getByTestId('account-handoff-blocked')).toBeVisible();
        await expect(restarted.getByTestId('account-details')).toHaveCount(0);
        await expect(restarted.getByText(privateDraft)).toHaveCount(0);
        await expect(restarted.getByTestId('category-name-input')).toHaveCount(0);
        // Even with the remembered email, quarantine must require explicit return.
        await restarted.getByTestId('account-email').fill(owner);
        await restarted.getByTestId('account-email-submit').click();
        await expect(restarted.getByTestId('account-status')).toContainText('sent');
        await restarted.goto(await latestEmailTarget(request, owner));
        await expect(restarted.getByTestId('account-handoff-blocked')).toBeVisible();
        await expect(restarted.getByTestId('account-email')).toHaveValue('');
        await restarted.getByTestId('account-email').fill(owner);
        await restarted.getByTestId('account-email-submit').click();
        await expect(restarted.getByTestId('account-switch-confirm')).toBeVisible();
        expect(new URL(restarted.url()).searchParams.has('oobCode')).toBe(true);
        // Simulate a reader that can no longer see this root on return.
        const root = await request.get(path, { headers: ownerHeaders });
        expect(root.ok()).toBeTruthy();
        const fields = (await root.json()).fields;
        expect((await request.delete(path, { headers: ownerHeaders })).ok()).toBeTruthy();
        if (state === 'editing') {
          const other = path.slice(0, path.lastIndexOf('/')) + '/other';
          expect(
            (
              await request.patch(other, {
                headers: ownerHeaders,
                data: { fields: { ...fields, name: { stringValue: 'Other' } } },
              })
            ).ok()
          ).toBeTruthy();
        }
        await restarted.getByTestId('account-switch-confirm').click();
        await expect(restarted.getByTestId('sidebar-account')).toHaveAccessibleName(
          'Signed in as ' + owner
        );
        await restarted.close();
        await expect(page.getByTestId('account-handoff-blocked')).toHaveCount(0);
        await page.getByTestId('account-close').click();
        await expect
          .poll(() => page.getByTestId('account-retained-rename').textContent())
          .toBe(draft);
        await openAccount(page);
        await expect(page.getByTestId('account-sign-out')).toBeDisabled();
        await page.getByTestId('account-close').click();
        await page.getByTestId('account-discard-rename').click();
        await expect(page.getByTestId('account-retained-rename')).toHaveCount(0);
        const displaced = page.getByTestId('account-displaced-list');
        await expect(displaced).toContainText(privateDraft);
        await openAccount(page);
        await expect(page.getByTestId('account-sign-out')).toBeDisabled();
        await page.getByTestId('account-close').click();
        await displaced.getByRole('button').click();
        await expect(displaced).toHaveCount(0);
        expect(
          (await request.patch(path, { headers: ownerHeaders, data: { fields } })).ok()
        ).toBeTruthy();
        await expect(page.getByTestId('checklist-name')).toBeVisible();
        await openAccount(page);
        await expect(page.getByTestId('account-sign-out')).toBeEnabled();
        await page.getByTestId('account-sign-out').click();
        await expect(page.getByTestId('account-checklist-preview')).toHaveCount(0);
      } finally {
        await outsider.close();
      }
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
  const save = page.locator('[data-inline-edit-confirm^="checklist:"]');
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  const draft = 'Keep this name unsaved';
  await input.fill(draft);
  await page.keyboard.press('Tab');
  await expect(page.locator('input[id$="-start-date"]')).toBeFocused();
  // A native date input can expose several keyboard stops per field.
  for (
    let stop = 0;
    stop < 12 && !(await save.evaluate((el) => el === document.activeElement));
    stop++
  )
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

// Independent, Emulator-only fixture and oracle. Never use a browser cache to assert delivery.
const ownerHeaders = { Authorization: 'Bearer owner' };
const documents =
  'http://127.0.0.1:8080/v1/projects/demo-packinglist-p2/databases/(default)/documents';
const firestoreCommits = /http:\/\/127\.0\.0\.1:8080\/.*\/documents:commit(?:\?|$)/;

/**
 * Resolve the current account's checklist collection in the Firestore Emulator.
 * @param {object} page - Signed-in preview.
 * @returns {Promise<string>} Loopback REST URL.
 */
async function checklistCollectionPath(page) {
  const uid = await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/source/services/firebaseClient.ts');
    return getFirebaseClient().auth.currentUser.uid;
  });
  return `${documents}/users/${uid}/checklists`;
}

/**
 * Identify the owner and selected document independently of item names.
 * @param {object} page - Signed-in preview.
 * @returns {Promise<string>} Loopback REST URL.
 */
async function rootPath(page) {
  const row = page.getByTestId('sidebar-checklist-item');
  await expect(row).toHaveCount(1);
  return `${await checklistCollectionPath(page)}/${await row.getAttribute('data-checklist-id')}`;
}

/**
 * Read all documents in a small test collection through the independent REST API.
 * @param {object} request - Emulator client.
 * @param {string} path - Loopback path.
 * @returns {Promise<Array<object>>} Server documents.
 */
async function serverRows(request, path) {
  const response = await request.get(path, { headers: ownerHeaders });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).documents ?? [];
}

test('guest import moves only the signed-in snapshot and preserves same-name account lists', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const alice = email();
  await signIn(page, request, alice);
  await createBlank(page);
  await rename(page, 'Guest weekend');
  const existingRoot = await rootPath(page);
  const existingId = existingRoot.split('/').at(-1);
  await signOut(page);

  await createBlank(page);
  const name = page.getByTestId('checklist-name-input');
  await name.fill('Guest weekend');
  await page.locator('input[id$="-start-date"]').fill('2027-05-12');
  await page.locator('input[id$="-end-date"]').fill('2027-05-18');
  await page.locator('[data-inline-edit-confirm^="checklist:"]').click();
  await addCategory(page, 'Electronics');
  await addItem(page, 'Electronics', 'Camera');
  await addItem(page, 'Electronics', 'Charger');
  const camera = page.getByTestId('item-row').filter({ hasText: 'Camera' });
  await camera.getByTestId('item-checkbox').click();
  await expect(camera.getByTestId('item-checkbox')).toBeChecked();
  const charger = page.getByTestId('item-row').filter({ hasText: 'Charger' });
  await charger.hover();
  await charger.getByTestId('item-quantity-increment').click();
  await charger.getByTestId('item-pending-toggle').click();
  const pending = page.getByTestId('pending-item-row').filter({ hasText: 'Charger' });
  await expect(pending.getByTestId('pending-item-quantity')).toHaveText(/2/);
  await signIn(page, request, alice);
  const rows = page.getByTestId('sidebar-checklist-item');
  const byId = (id) => rows.and(page.locator(`[data-checklist-id="${id}"]`));
  const imported = rows.and(
    page.locator(`[data-checklist-id]:not([data-checklist-id="${existingId}"])`)
  );
  await expect(
    rows.and(page.getByRole('button', { name: 'Guest weekend', exact: true }))
  ).toHaveCount(2);
  await expect(byId(existingId)).toHaveAccessibleName('Guest weekend');
  await imported.click();
  await expect(page.getByTestId('category-name')).toHaveText('Electronics');
  await expect(camera.getByTestId('item-checkbox')).toBeChecked();
  await expect(page.getByTestId('item-name')).toHaveText(['Camera', 'Charger']);
  await expect(pending.getByTestId('pending-item-quantity')).toHaveText(/2/);
  const aliceCollection = await checklistCollectionPath(page);
  const originalCopyId = await imported.getAttribute('data-checklist-id');
  const aliceRows = await serverRows(request, aliceCollection);
  expect(aliceRows.map(({ fields }) => fields.name.stringValue)).toEqual([
    'Guest weekend',
    'Guest weekend',
  ]);
  const aliceCopy = aliceRows.find(({ name }) => name.endsWith(`/${originalCopyId}`));
  expect(aliceCopy.fields.startDate.stringValue).toBe('2027-05-12');
  expect(aliceCopy.fields.endDate.stringValue).toBe('2027-05-18');
  const aliceExisting = aliceRows.find(({ name }) => name.endsWith(`/${existingId}`));
  expect(await serverRows(request, existingRoot + '/categories')).toEqual([]);
  expect(aliceExisting.fields.name.stringValue).toBe('Guest weekend');
  await expectGuestSourceRemoved(page);

  await rename(page, 'Alice weekend');
  await addItem(page, 'Electronics', 'Alice notebook');
  await expect(page.getByTestId('account-synced')).toBeVisible();
  await signOut(page);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(rows).toHaveCount(0);

  await signIn(page, request, alice);
  await expect(rows).toHaveCount(2);
  await expect(byId(originalCopyId)).toHaveAccessibleName('Alice weekend');
  await byId(originalCopyId).click();
  await expect(page.getByText('Alice notebook', { exact: true })).toBeVisible();
  await expect(page.getByTestId('account-synced')).toBeVisible();
  await expect(page.getByTestId('guest-import-pending')).toHaveCount(0);
  await expect(page.getByTestId('guest-import-error')).toHaveCount(0);
  expect((await serverRows(request, aliceCollection)).map(({ name }) => name).sort()).toEqual(
    aliceRows.map(({ name }) => name).sort()
  );

  await signOut(page);
  const bob = email();
  await signIn(page, request, bob);
  await expect(page.getByTestId('account-checklists-empty')).toBeVisible();
  await expect(rows).toHaveCount(0);
  const bobCollection = await checklistCollectionPath(page);
  expect(bobCollection).not.toBe(aliceCollection);
  expect(await serverRows(request, bobCollection)).toEqual([]);

  await signOut(page);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await createBlank(page);
  await name.fill('New guest list');
  await name.press('Enter');
  await addCategory(page, 'Travel');
  await addItem(page, 'Travel', 'Bob ticket');
  await signIn(page, request, bob);
  await expect(rows).toHaveAccessibleName('New guest list');
  await rows.click();
  await expect(page.getByTestId('item-name')).toHaveText(['Bob ticket']);
  const bobRows = await serverRows(request, bobCollection);
  expect(bobRows.map(({ fields }) => fields.name.stringValue)).toEqual(['New guest list']);
  await expectGuestSourceRemoved(page);

  await signOut(page);
  await createBlank(page);
  await name.fill('Guest weekend updated');
  await name.press('Enter');
  await addCategory(page, 'Travel');
  await addItem(page, 'Travel', 'Camera');
  await openAccount(page);
  await page.getByTestId('account-email').fill(alice);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText('sent');
  await page.getByTestId('account-close').click();
  await rename(page, 'Guest weekend after request');
  const latestGuest = await guestData(page);
  await page.goto(await latestEmailTarget(request, alice));
  await expect(rows).toHaveCount(3);
  await rows.and(page.getByRole('button', { name: 'Guest weekend updated', exact: true })).click();
  await expect(page.getByTestId('item-name')).toHaveText(['Camera']);
  await expect(byId(existingId)).toHaveAccessibleName('Guest weekend');
  await expect(byId(originalCopyId)).toHaveAccessibleName('Alice weekend');
  await byId(originalCopyId).click();
  await expect(page.getByText('Alice notebook', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('sidebar-account')).toHaveAccessibleName(`Signed in as ${alice}`);
  await expect(page.getByText('Alice notebook', { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(3);
  expect(
    (await serverRows(request, aliceCollection)).map(({ fields }) => fields.name.stringValue).sort()
  ).toEqual(['Alice weekend', 'Guest weekend', 'Guest weekend updated']);
  await signOut(page);
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest weekend after request');
  expect(await guestData(page)).toEqual(latestGuest);
});

test('guest move clears the moved source from an older unused email attempt', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await createBlank(page);
  const name = page.getByTestId('checklist-name-input');
  await name.fill('Synthetic Kyoto');
  await name.press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Synthetic Kyoto');
  await addCategory(page, 'Synthetic travel');
  await addItem(page, 'Synthetic travel', 'Synthetic charger');

  const unused = email();
  await openAccount(page);
  await page.getByTestId('account-email').fill(unused);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText('sent');
  const older = await page.evaluate((recipient) => {
    const key = Object.keys(localStorage).find(
      (name) =>
        name.startsWith('packingListGuestImportAttempt:') &&
        JSON.parse(localStorage.getItem(name)).recipient === recipient
    );
    return { key, attempt: JSON.parse(localStorage.getItem(key)) };
  }, unused);
  expect(older.attempt.capture.raw).toContain('Synthetic charger');
  const expired = await page.evaluate(({ key, attempt }) => {
    const expiredKey = key.replace(/:[^:]+$/, ':synthetic-expired');
    localStorage.setItem(expiredKey, JSON.stringify({ ...attempt, createdAt: 0 }));
    return expiredKey;
  }, older);

  await page.reload();
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), expired)).toBeNull();
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.capture?.raw, older.key)
  ).toBe(older.attempt.capture.raw);
  await signIn(page, request, email());
  await expect(page.getByTestId('sidebar-checklist-item')).toHaveAccessibleName('Synthetic Kyoto');
  await expectGuestSourceRemoved(page);
  await expect
    .poll(() =>
      page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.capture?.raw, older.key)
    )
    .toBeNull();
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.recipient, older.key)
  ).toBe(unused);
});

test('guest import requires an email link requested in its own browser context', async ({
  page,
  request,
  browser,
}) => {
  const recipient = await browser.newContext();
  try {
    const callback = await recipient.newPage();
    await page.goto('/');
    await createBlank(page);
    await page.getByTestId('checklist-name-input').fill('Sender guest list');
    await page.getByTestId('checklist-name-input').press('Enter');
    await expect(page.getByTestId('checklist-name')).toHaveText('Sender guest list');

    await callback.goto('/');
    await createBlank(callback);
    await callback.getByTestId('checklist-name-input').fill('Recipient guest list');
    await callback.getByTestId('checklist-name-input').press('Enter');
    await expect(callback.getByTestId('checklist-name')).toHaveText('Recipient guest list');
    const senderGuest = await guestData(page);
    const recipientGuest = await guestData(callback);

    const address = email();
    await openAccount(page);
    await page.getByTestId('account-email').fill(address);
    await page.getByTestId('account-email-submit').click();
    await expect(page.getByTestId('account-status')).toContainText('sent');
    await callback.goto(await latestEmailTarget(request, address));
    await expect(callback.getByTestId('account-email')).toHaveValue('');
    await callback.getByTestId('account-email').fill(address);
    await callback.getByTestId('account-email-submit').click();
    await expect(callback.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${address}`
    );
    await expect(callback.getByTestId('account-checklists-empty')).toBeVisible();
    await expect(callback.getByTestId('guest-import-pending')).toHaveCount(0);
    expect(await serverRows(request, await checklistCollectionPath(callback))).toEqual([]);

    await signOut(callback);
    await expect(callback.getByTestId('checklist-name')).toHaveText('Recipient guest list');
    await page.getByTestId('account-close').click();
    await expect(page.getByTestId('checklist-name')).toHaveText('Sender guest list');
    expect(await guestData(callback)).toEqual(recipientGuest);
    expect(await guestData(page)).toEqual(senderGuest);
  } finally {
    await recipient.close();
  }
});

test('a failed move keeps the changed guest source local while another account moves a new list', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const owner = email();
  await signIn(page, request, owner);
  await createBlank(page);
  await rename(page, 'Already in account');
  const existingRoot = await rootPath(page);
  const collection = await checklistCollectionPath(page);
  const manifests = collection.replace(/\/checklists$/, '/imports');
  await signOut(page);

  await createBlank(page);
  await page.getByTestId('checklist-name-input').fill('Guest to resume');
  await page.getByTestId('checklist-name-input').press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest to resume');
  await addCategory(page, 'Essentials');
  await addItem(page, 'Essentials', 'Passport');
  const original = await guestData(page);
  const aliceManifestPath = manifests.split('/documents/').at(-1);

  // Interrupt Alice's publication while other accounts and ordinary edits remain online.
  let deniedPublications = 0;
  await page.route(firestoreCommits, async (route) => {
    const body = route.request().postData();
    if (!body?.includes(`/${aliceManifestPath}/import-`) || !body.includes('"published"')) {
      await route.continue();
      return;
    }
    deniedPublications++;
    await route.fulfill({
      status: 403,
      headers: {
        'access-control-allow-origin': new URL(page.url()).origin,
        'access-control-allow-credentials': 'true',
      },
      json: { error: { code: 403, message: 'Test interrupt', status: 'PERMISSION_DENIED' } },
    });
  });
  await signIn(page, request, owner);
  await expect(page.getByTestId('guest-import-error')).toBeVisible({ timeout: 15_000 });
  expect(await guestData(page)).toEqual(original);
  const [staged] = await serverRows(request, manifests);
  expect(staged.fields.state.stringValue).toBe('building');
  expect(Number(staged.fields.cursor.integerValue)).toBeGreaterThan(0);
  expect(staged.fields.cursor.integerValue).toBe(staged.fields.total.integerValue);
  const rows = page.getByTestId('sidebar-checklist-item');
  await expect(rows).toHaveAccessibleName('Already in account');
  expect(await serverRows(request, collection)).toHaveLength(1);
  await rows.click();
  await rename(page, 'Edited during import failure');
  await expect
    .poll(async () => {
      const response = await request.get(existingRoot, { headers: ownerHeaders });
      return (await response.json()).fields.name.stringValue;
    })
    .toBe('Edited during import failure');

  await signOut(page);
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest to resume');
  await rename(page, 'Newer guest version');
  await addItem(page, 'Essentials', 'Newer guest ticket');
  const [latestGuest] = await guestData(page);
  await createBlank(page);
  const newGuestName = page.getByTestId('checklist-name-input');
  await newGuestName.fill('Independent guest list');
  await newGuestName.press('Enter');
  await addCategory(page, 'Travel');
  await addItem(page, 'Travel', 'Independent ticket');
  await signIn(page, request, email());
  await expect(rows).toHaveAccessibleName('Independent guest list', { timeout: 15_000 });
  await rows.click();
  await expect(page.getByTestId('item-name')).toHaveText(['Independent ticket']);
  await expect(page.getByTestId('guest-import-error')).toHaveCount(0);
  await expect(page.getByTestId('checklist-name-input')).toHaveCount(0);
  const bobRows = await serverRows(request, await checklistCollectionPath(page));
  expect(bobRows.map(({ fields }) => fields.name.stringValue)).toEqual(['Independent guest list']);
  expect(await serverRows(request, manifests)).toEqual([staged]);
  await expect
    .poll(async () => JSON.parse((await guestData(page))[0]))
    .toEqual(JSON.parse(latestGuest));

  await switchAccount(page, request, browser, owner);
  const retry = page.getByTestId('guest-import-error').getByRole('button');
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(rows).toHaveAccessibleName('Edited during import failure');
  const attempts = deniedPublications;
  await retry.click();
  await expect.poll(() => deniedPublications).toBeGreaterThan(attempts);
  await expect(retry).toBeVisible({ timeout: 15_000 });
  expect(await serverRows(request, manifests)).toEqual([staged]);
  await page.unroute(firestoreCommits);
  await page.reload();
  await expect(rows).toHaveCount(2, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Guest to resume', exact: true }).click();
  await expect(page.getByTestId('category-name')).toHaveText('Essentials');
  await expect(page.getByTestId('item-name')).toHaveText('Passport');
  await expect(page.getByTestId('guest-import-error')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edited during import failure' })).toBeVisible();
  const publishedManifests = await serverRows(request, manifests);
  expect(publishedManifests).toHaveLength(1);
  const [published] = publishedManifests;
  expect(published.name).toBe(staged.name);
  expect(published.fields.state.stringValue).toBe('published');
  await signOut(page);
  await expect(rows).toHaveAccessibleName('Newer guest version');
  await rows.click();
  await expect(page.getByTestId('item-name')).toHaveText(['Passport', 'Newer guest ticket']);
  expect(JSON.parse((await guestData(page))[0])).toEqual(JSON.parse(latestGuest));
});

test('guest import can publish in a sibling tab after the callback tab closes', async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(60_000);
  const address = email();
  await page.goto('/');
  await createBlank(page);
  await page.getByTestId('checklist-name-input').fill('Guest from another tab');
  await page.getByTestId('checklist-name-input').press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest from another tab');

  const sibling = await context.newPage();
  const { promise: callbackClosed, resolve: allowSiblingImport } = Promise.withResolvers();
  try {
    // Hold the sibling's import reads until the callback tab has tried to publish and closed.
    await sibling.route(
      /http:\/\/127\.0\.0\.1:8080\/.*\/documents:batchGet(?:\?|$)/,
      async (route) => {
        if (route.request().postData()?.includes('/imports/import-')) await callbackClosed;
        await route.continue();
      }
    );
    await sibling.goto('/');
    await expect(sibling.getByTestId('checklist-name')).toHaveText('Guest from another tab');
    let initiatingCommits = 0;
    await page.route(firestoreCommits, async (route) => {
      if (!route.request().postData()?.includes('/imports/import-')) {
        await route.continue();
        return;
      }
      initiatingCommits++;
      await route.abort();
    });
    await openAccount(page);
    await page.getByTestId('account-email').fill(address);
    await page.getByTestId('account-email-submit').click();
    await expect(page.getByTestId('account-status')).toContainText('sent');
    await page.goto(await latestEmailTarget(request, address));
    await expect.poll(() => initiatingCommits, { timeout: 15_000 }).toBeGreaterThan(0);
    await page.close();
    allowSiblingImport();

    await expect(sibling.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${address}`
    );
    const copy = sibling.getByTestId('sidebar-checklist-item');
    await expect(copy).toHaveAccessibleName('Guest from another tab', { timeout: 15_000 });
    const saved = await serverRows(request, await checklistCollectionPath(sibling));
    expect(saved.map(({ fields }) => fields.name.stringValue)).toEqual(['Guest from another tab']);
    await expectGuestSourceRemoved(sibling);
    await signOut(sibling);
    await expect(sibling.getByTestId('empty-state')).toBeVisible();
  } finally {
    allowSiblingImport();
    await sibling.close();
  }
});

test('account details survive Firestore-only offline edits, pending handoff and restart', async ({
  browser,
  page,
  request,
  context,
}) => {
  test.setTimeout(60000);
  await page.goto('/');
  const original = await guestData(page);
  const alice = email();
  await signIn(page, request, alice);
  await createBlank(page);
  const root = await rootPath(page);
  const at = (id) => page.getByTestId('account-' + id);
  await page.getByTestId('checklist-name').click();
  await page.locator('input[id$="-start-date"]').fill('2027-05-12');
  await page.locator('input[id$="-end-date"]').fill('2027-05-18');
  await page.locator('[data-inline-edit-confirm^="checklist:"]').click();
  await expect(page.locator('input[type=date]')).toHaveCount(0);
  await addCategory(page, 'Clothes');
  await page.getByTestId('category-name').click();
  await page.getByTestId('category-name-input').fill('Outerwear');
  await page.getByTestId('category-name-input').press('Enter');
  await expect
    .poll(async () => (await serverRows(request, root + '/categories'))[0]?.fields.name.stringValue)
    .toBe('Outerwear');
  const fields = (await (await request.get(root, { headers: ownerHeaders })).json()).fields;
  expect(fields.startDate.stringValue).toBe('2027-05-12');
  expect(fields.endDate.stringValue).toBe('2027-05-18');
  const block = (route) => route.abort();
  await context.route('http://127.0.0.1:8080/**', block);
  await page.reload();
  await expect(at('incomplete')).toBeVisible();
  await addCategory(page, 'Travel');
  await expect(page.getByTestId('category-card')).toHaveCount(2);
  await addItem(page, 'Travel', 'Hat');
  await page.getByTestId('item-row').hover();
  await expect(page.getByTestId('item-quantity-value')).toHaveText('x1');
  await expect(page.getByTestId('item-quantity-decrement')).toBeDisabled();
  for (const n of ['2', '3']) {
    await page.getByTestId('item-quantity-increment').click();
    await expect(page.getByTestId('item-quantity-value')).toHaveText('x' + n);
  }
  await page.getByTestId('item-name').click();
  await page.getByTestId('item-edit-input').fill('Sun hat');
  await page.getByTestId('item-edit-input').press('Enter');
  await expect(page.getByTestId('item-name')).toHaveText('Sun hat');
  await expect(at('pending-write')).toHaveAttribute('hidden', '');
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const { getFirebaseClient } = await import('/source/services/firebaseClient.ts');
        const { openAccountSession } = await import('/source/services/accountSession.ts');
        const uid = getFirebaseClient().auth.currentUser.uid;
        const { db } = await openAccountSession(uid);
        const sdk = await import(
          performance
            .getEntriesByType('resource')
            .find((e) => e.name.includes('/firebase_firestore.js')).name
        );
        const id = document.querySelector('[data-checklist-id]').dataset.checklistId;
        const result = await sdk.getDocsFromCache(
          sdk.collection(db, 'users', uid, 'checklists', id, 'items')
        );
        return result.docs.map((d) => [
          d.metadata.hasPendingWrites,
          d.data().name,
          d.data().quantity,
        ]);
      })
    )
    .toEqual([[true, 'Sun hat', 3]]);
  expect(await serverRows(request, root + '/items')).toEqual([]);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByTestId('account-pending-write')).toHaveAttribute('hidden', '');
  await openAccount(second);
  await expect(second.getByTestId('account-sign-out')).toBeDisabled();
  await second.getByTestId('account-close').click();
  await switchAccount(second, request, browser, email(), true);
  await expect(page.getByTestId('sidebar-account')).toHaveAccessibleName('Signed in as ' + alice);
  await second.close();
  await page.reload();
  await expect(page.getByTestId('item-quantity-value')).toHaveText('x3');
  await expect(page.getByTestId('item-name')).toHaveText('Sun hat');
  await page.getByTestId('item-quantity-increment').click();
  await expect(page.getByTestId('item-quantity-value')).toHaveText('x4');
  await page.getByTestId('item-pending-toggle').click();
  await expect(page.getByTestId('item-pending-toggle')).toHaveAccessibleName('In To Buy');
  await expect(page.getByTestId('item-pending-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('item-pending-toggle').click();
  await expect(page.getByTestId('item-pending-toggle')).toHaveAccessibleName('Add to To Buy');
  await expect(page.getByTestId('item-pending-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('item-checkbox')).not.toBeChecked();
  await page.getByTestId('item-checkbox').check();
  await expect(page.getByTestId('item-checkbox')).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: test.info().outputPath('offline-mobile.png'), fullPage: true });
  await context.unroute('http://127.0.0.1:8080/**', block);
  await expect
    .poll(
      async () =>
        (await serverRows(request, root + '/items')).map((r) => [
          r.fields.name.stringValue,
          r.fields.quantity.integerValue,
          r.fields.status.stringValue,
        ]),
      { timeout: 20000 }
    )
    .toEqual([['Sun hat', '4', 'packed']]);
  const categories = await serverRows(request, root + '/categories');
  expect(categories).toHaveLength(2);
  const items = await serverRows(request, root + '/items');
  expect(items[0].fields.categoryId.stringValue).toBe(
    categories
      .find((c) => c.fields.name.stringValue === 'Travel')
      .name.split('/')
      .at(-1)
  );
  await expect(at('recovery').first()).toBeVisible();
  await expect(
    at('recovery')
      .filter({ has: page.getByTestId('recovery-name').and(page.locator('[readonly]')) })
      .first()
  ).toBeVisible();
  await expect(page.getByTestId('recovery-retry')).toHaveCount(0);
  await expect(at('pending-write')).toHaveCount(0);
  const count = await page.getByTestId('recovery-discard').count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++)
    await page.getByTestId('recovery-discard').first().click();
  await expect(at('recovery')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('item-checkbox')).toBeChecked();
  expect(await serverRows(request, root + '/items')).toEqual(items);
  expect(await guestData(page)).toEqual(original);
});

test('a partial cache preserves hidden items and a rejected creation survives reload for correction', async ({
  page,
  request,
  context,
}) => {
  test.setTimeout(60000);
  const at = (id) => page.getByTestId('account-' + id);
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  const root = await rootPath(page);
  await addCategory(page, 'Coats');
  await expect.poll(async () => (await serverRows(request, root + '/categories')).length).toBe(1);
  const [parent] = await serverRows(request, root + '/categories');
  const id = parent.name.split('/').at(-1);
  const category = root + '/categories/' + id;
  const block = (route) => route.abort();
  await context.route('http://127.0.0.1:8080/**', block);
  await page.reload();
  await expect(page.getByTestId('category-name')).toHaveText('Coats');
  await expect(at('incomplete')).toBeVisible();
  const hidden = {
    name: { stringValue: 'Hidden' },
    order: { integerValue: '2' },
    quantity: { integerValue: '7' },
    deletedAt: { nullValue: null },
    status: { stringValue: 'packed' },
    categoryId: { stringValue: id },
  };
  expect(
    (
      await request.patch(root + '/items/hidden', {
        headers: ownerHeaders,
        data: { fields: hidden },
      })
    ).ok()
  ).toBeTruthy();
  await expect(page.getByTestId('item-row')).toHaveCount(0);
  await addItem(page, 'Coats', 'Jacket');
  await expect(page.getByTestId('item-name')).toHaveText('Jacket');
  await context.unroute('http://127.0.0.1:8080/**', block);
  await expect(page.getByTestId('item-row')).toHaveCount(2, { timeout: 15000 });
  await expect(at('synced')).toBeVisible();
  const items = await serverRows(request, root + '/items');
  expect(items).toHaveLength(2);
  expect(items.find((row) => row.name.endsWith('/hidden')).fields).toEqual(hidden);
  // Remove the parent only on the Emulator, leaving the offline browser with a real stale reference.
  await context.route('http://127.0.0.1:8080/**', block);
  await page.reload();
  await expect(page.getByTestId('category-name')).toHaveText('Coats');
  expect((await request.delete(category, { headers: ownerHeaders })).ok()).toBeTruthy();
  await addItem(page, 'Coats', 'Retained scarf');
  await expect(page.getByTestId('item-row')).toHaveCount(3);
  await expect(at('pending-write')).toHaveAttribute('hidden', '');
  await context.unroute('http://127.0.0.1:8080/**', block);
  await expect(page.getByTestId('recovery-retry')).toBeVisible({ timeout: 15000 });
  expect(await serverRows(request, root + '/items')).toEqual(items);
  await page.reload();
  const name = page.getByTestId('recovery-name');
  await expect(name).toHaveValue('Retained scarf');
  await openAccount(page);
  await expect(at('sign-out')).toBeDisabled();
  await at('close').click();
  expect(
    (await request.patch(category, { headers: ownerHeaders, data: { fields: parent.fields } })).ok()
  ).toBeTruthy();
  await expect(page.getByTestId('category-name')).toHaveText('Coats');
  await name.fill('Corrected scarf');
  await addCategory(page, 'Another group');
  await expect.poll(async () => (await serverRows(request, root + '/categories')).length).toBe(2);
  await expect(at('pending-write')).toHaveCount(0);
  await expect(name).toHaveValue('Corrected scarf');
  await page.getByTestId('recovery-retry').click();
  await expect(at('recovery')).toHaveCount(0);
  await expect(page.getByTestId('item-row')).toHaveCount(3);
  await expect(at('synced')).toBeVisible();
  const after = await serverRows(request, root + '/items');
  expect(after.map((row) => row.fields.name.stringValue).sort()).toEqual([
    'Corrected scarf',
    'Hidden',
    'Jacket',
  ]);
});

test('recovery storage failure keeps text visible and dispatches nothing', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  const root = await rootPath(page);
  await expect(page.getByTestId('account-synced')).toBeVisible();
  const title = page.getByTestId('checklist-name');
  const before = await title.boundingBox();
  await page.evaluate(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...args) {
      if (name.startsWith('packingListRecovery:'))
        throw new DOMException('unavailable', 'SecurityError');
      return open.call(this, name, ...args);
    };
  });
  await page.getByTestId('add-category-button').click();
  const input = page.getByTestId('category-name-input');
  await input.fill('Keep this text');
  await input.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Not saved locally' })).toBeVisible();
  const notice = page.getByTestId('account-checklist-preview');
  await expect(notice).toHaveCSS('position', 'fixed');
  const bounds = await notice.boundingBox();
  expect(bounds.y + bounds.height).toBeGreaterThan(page.viewportSize().height - 40);
  expect((await title.boundingBox()).y).toBe(before.y);
  await expect(input).toHaveValue('Keep this text');
  await expect(page.getByTestId('category-name')).toHaveCount(0);
  expect(await serverRows(request, root + '/categories')).toEqual([]);

  await page.setViewportSize({ width: 390, height: 500 });
  await expect(page.getByTestId('topbar-toggle')).toBeVisible();
  const main = page.locator('main');
  const clearance = () =>
    main.evaluate((el) => parseFloat(getComputedStyle(el, '::after').height) || 0);
  const noticeBounds = await notice.boundingBox();
  await expect.poll(clearance).toBeGreaterThan(noticeBounds.height);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const addCategory = page.getByTestId('add-category-button');
  const addBounds = await addCategory.boundingBox();
  const mobileNoticeBounds = await notice.boundingBox();
  expect(addBounds.y).toBeGreaterThanOrEqual(0);
  expect(addBounds.y + addBounds.height).toBeLessThanOrEqual(mobileNoticeBounds.y);
  await page.screenshot({ path: test.info().outputPath('storage-notice-mobile.png') });
  await notice.getByRole('button', { name: 'Discard input' }).click();
  await expect(addCategory).toBeEnabled();
  await page.reload();
  await expect(addCategory).toBeEnabled();
  await expect.poll(clearance).toBe(0);
});

test('the account editor fits seven locales with keyboard and narrow touch input', async ({
  browser,
  request,
}) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 1280, height: 840 } });
  try {
    await page.goto('/');
    for (const mode of ['guest', 'account']) {
      if (mode === 'account') await signIn(page, request, email());
      await createBlank(page);
      if (mode === 'account') await page.getByTestId('checklist-name').click();
      const title = page.getByTestId('checklist-name-input');
      await title.fill('Spring trip');
      await page.locator('input[id$="-start-date"]').fill('2027-05-12');
      await page.locator('input[id$="-end-date"]').fill('2027-05-18');
      await page.locator('[data-inline-edit-confirm^="checklist:"]').click();
      await expect(page.getByTestId('checklist-name')).toHaveText('Spring trip');
      await addCategory(page, 'Clothing');
      const category = page.getByTestId('category-name');
      await category.click();
      const editor = page.getByTestId('category-name-input');
      await editor.fill('Cancel this');
      await editor.press('Escape');
      await expect(category).toHaveText('Clothing');
      await page.getByTestId('add-item-button').tap();
      const input = page.getByTestId('item-edit-input');
      await expect(input).toBeFocused();
      await input.fill('Rain jacket');
      await input.press('Enter');
      await expect(page.getByTestId('item-name')).toHaveText('Rain jacket');
      await expect(page.locator('main input:not([type=checkbox]):visible')).toHaveCount(0);
      if (mode === 'account') {
        await expect(page.getByTestId('account-synced')).toHaveClass(/\bsr-only\b/);
        await expect(page.locator('main')).not.toContainText('Account preview');
      }
      await page.screenshot({
        path: test.info().outputPath(mode + '-desktop.png'),
        fullPage: true,
        animations: 'disabled',
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByTestId('topbar-toggle')).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath(mode + '-mobile.png'),
        fullPage: true,
        animations: 'disabled',
      });
      if (mode === 'guest') await page.setViewportSize({ width: 1280, height: 840 });
    }
    for (const locale of ['en', 'zh-TW', 'ja', 'ko', 'pt-BR', 'fr', 'es']) {
      await page.evaluate((value) => localStorage.setItem('user-locale', value), locale);
      await page.reload();
      await expect(page.getByTestId('item-name')).toHaveText('Rain jacket');
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const details = page.getByTestId('account-details');
      await expect(details).not.toContainText('account.');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390
      );
      if (locale === 'zh-TW' || locale === 'fr')
        await page.screenshot({ path: test.info().outputPath(locale + '.png'), fullPage: true });
    }
    await page.locator('[data-testid^="overflow-trigger-item-"]').tap();
    await expect(page.getByTestId('item-action-delete')).toHaveCount(0);
    await expect(page.getByTestId('item-action-copy')).toHaveCount(0);
    await page.getByTestId('item-quantity-increment').tap();
    await expect(page.getByTestId('item-quantity-value')).toHaveText('×2');
  } finally {
    await page.close();
  }
});

test('an interrupted handoff restores the original account before a new clean sign-out', async ({
  page,
  request,
  context,
}) => {
  await page.goto('/');
  const owner = email();
  await signIn(page, request, owner);
  await createBlank(page);
  await rename(page, 'Keep this list');
  await expect(page.getByTestId('account-synced')).toBeVisible();
  const key = 'packingListAccount:demo-packinglist-p2';
  // Keep an independent live SDK lease until the initiating tab is closed.
  const lease = await context.newPage();
  await lease.goto('/favicon.ico');
  await lease.evaluate(
    (key) =>
      new Promise((resolve) => {
        void navigator.locks.request(
          key + ':sdk',
          { mode: 'shared' },
          () => new Promise(() => resolve(true))
        );
      }),
    key
  );
  await openAccount(page);
  await page.getByTestId('account-sign-out').click();
  await lease.waitForFunction((k) => Boolean(localStorage.getItem(k + ':stop')), key);
  await page.close();
  const resumed = await context.newPage();
  await resumed.goto('/');
  await expect(resumed.getByTestId('sidebar-account')).toHaveAccessibleName(
    'Signed in as ' + owner
  );
  await expect(resumed.getByTestId('checklist-name')).toHaveText('Keep this list');
  await lease.close();
  await openAccount(resumed);
  await resumed.getByTestId('account-sign-out').click();
  await expect(resumed.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
});

test('checking an item keeps the checklist steady while the change syncs', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  const root = await rootPath(page);
  await addCategory(page, 'Clothes');
  await addItem(page, 'Clothes', 'Jacket');
  await expect(page.getByTestId('account-synced')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(2);
  await page.evaluate(() => {
    const notices = [];
    const selector =
      '[data-testid="account-pending-write"]:not([hidden]), [data-testid="account-incomplete"], [role="progressbar"]';
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes)
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector)))
            notices.push('a notice or progress bar appeared');
        for (const node of record.removedNodes)
          if (
            node instanceof Element &&
            (node.matches('[role=progressbar]') || node.querySelector('[role=progressbar]'))
          )
            notices.push('a progress bar disappeared');
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.noticeChanges = notices;
  });
  const item = page.getByTestId('item-checkbox');
  await item.click();
  await expect(item).toBeChecked();
  await expect
    .poll(async () => (await serverRows(request, root + '/items'))[0]?.fields.status.stringValue)
    .toBe('packed');
  await expect(page.getByTestId('account-synced')).toBeVisible();
  expect(await page.evaluate(() => window.noticeChanges)).toEqual([]);
});

test('a failing detail reader can recover with a healthy checklist summary', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, request, email());
  await createBlank(page);
  await addCategory(page, 'Clothes');
  await addItem(page, 'Clothes', 'Jacket');
  const root = await rootPath(page);
  await expect.poll(async () => (await serverRows(request, root + '/items')).length).toBe(1);
  const [item] = await serverRows(request, root + '/items');
  const itemPath = root + '/items/' + item.name.split('/').at(-1);
  const editFixture = async (fields) =>
    expect(
      (await request.patch(itemPath, { headers: ownerHeaders, data: { fields } })).ok()
    ).toBeTruthy();

  // Inject malformed detail data through the independent Emulator-only fixture.
  await editFixture({ ...item.fields, quantity: { stringValue: 'invalid' } });
  const retry = page.getByTestId('account-details-retry');
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('checklist-name')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await retry.click();
  await expect(retry).toBeVisible();
  await editFixture({ ...item.fields, name: { stringValue: 'Coat' } });
  await expect(page.getByTestId('item-name')).toHaveText('Coat');
  await expect(retry).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(2);
});
