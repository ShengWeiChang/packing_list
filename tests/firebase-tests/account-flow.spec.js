import { expect, test } from '@playwright/test';

const projectId = 'demo-packinglist-p2';
const emulator = `http://127.0.0.1:9099/emulator/v1/projects/${projectId}`;
const pageErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const state = { errors: [], runtimeErrors: [] };
  pageErrors.set(page, state);
  await page.exposeFunction('__p2RuntimeError', (event) => state.runtimeErrors.push(event));
  await page.addInitScript(() => {
    window.addEventListener('error', (event) => {
      if (typeof event.message === 'string') {
        void window.__p2RuntimeError({
          type: 'error',
          message: event.message,
          stack: event.error?.stack,
        });
      }
    });
    window.addEventListener('unhandledrejection', (event) => {
      void window.__p2RuntimeError({
        type: 'unhandledrejection',
        message: String(event.reason),
        stack: event.reason?.stack,
      });
    });
  });
  page.on('pageerror', (error) => {
    state.errors.push({ name: error.name, message: error.message, stack: error.stack });
  });
});
test.afterEach(({ page }) => {
  const state = pageErrors.get(page);
  expect(state.runtimeErrors).toEqual([]);
  expect(state.errors).toEqual([]);
});

const openAccount = async (page) => {
  await page.getByTestId('sidebar-account').click();
  await expect(page.getByTestId('account-dialog')).toBeVisible();
};
const latestEmailTarget = async (request, email) => {
  const response = await request.get(`${emulator}/oobCodes`);
  expect(response.ok()).toBeTruthy();
  const { oobCodes } = await response.json();
  const code = oobCodes.filter((entry) => entry.email === email).at(-1);
  expect(code).toBeTruthy();
  // Auth Emulator stores the action URL, just as the email would deliver it.
  const action = new URL(code.oobLink);
  const target = new URL(action.searchParams.get('continueUrl'));
  for (const key of ['apiKey', 'mode', 'oobCode'])
    target.searchParams.set(key, action.searchParams.get(key));
  return target.href;
};
const emailSignIn = async (page, request, email) => {
  await page.getByTestId('account-email').fill(email);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText(/sent|寄出/);
  await page.goto(await latestEmailTarget(request, email));
  await expect.poll(() => new URL(page.url()).searchParams.has('oobCode')).toBe(false);
  await expect(page.getByTestId('account-dialog')).not.toBeVisible();
  if (await page.getByTestId('topbar-toggle').isVisible()) {
    await expect(page.getByTestId('overlay-sidebar')).not.toBeVisible();
    await page.getByTestId('topbar-toggle').click();
  }
  await openAccount(page);
  await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-in'
  );
  await expect(page.getByTestId('account-identity')).toContainText(email);
};

test('email login, session restoration and guest preservation', async ({
  page,
  request,
  browser,
}, testInfo) => {
  await page.addInitScript(() => {
    // Seed once so later navigations cannot conceal loss of guest data.
    if (window.sessionStorage.getItem('p2-guest-seeded')) return;
    window.sessionStorage.setItem('p2-guest-seeded', 'true');
    localStorage.setItem(
      'packingListApp',
      JSON.stringify({
        checklists: [
          { id: 'guest-trip', name: 'Guest trip', startDate: '', endDate: '', order: 0 },
        ],
        categories: [],
        items: [],
      })
    );
    localStorage.setItem('packingListLastOpenedChecklistId', 'guest-trip');
  });
  await page.goto('/');
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest trip');
  await openAccount(page);
  const email = `p2-${Date.now()}@example.com`;
  await emailSignIn(page, request, email);
  await page.screenshot({ path: testInfo.outputPath('account-desktop.png') });
  await page.reload();
  await openAccount(page);
  await expect(page.getByTestId('account-identity')).toContainText(email);

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto('/');
  await phone.getByTestId('topbar-toggle').click();
  await openAccount(phone);
  await emailSignIn(phone, request, email);
  await phone.getByTestId('account-sign-out').click();
  await expect(phone.getByTestId('account-google')).toBeVisible();
  await expect(phone.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
  // Logging out another browser does not invalidate this browser's local session.
  await expect(page.getByTestId('account-identity')).toContainText(email);
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByTestId('account-google')).toBeVisible();
  await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
  await page.getByTestId('account-close').click();
  await expect(page.getByTestId('checklist-name')).toHaveText('Guest trip');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('packingListApp')).checklists[0].name)
  ).toBe('Guest trip');
  await other.close();
});

test('Chinese account dialog traps focus and returns focus to the trigger', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('user-locale', 'zh-TW'));
  await page.goto('/');
  await openAccount(page);
  await expect(page.getByRole('heading', { name: '登入', exact: true })).toBeVisible();
  // The loading dialog only has Close. Check the ready-state focus loop.
  await expect(page.getByTestId('account-google')).toBeVisible();
  await page.getByTestId('account-close').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('account-google')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('account-dialog')).not.toBeVisible();
  await expect(page.getByTestId('sidebar-account')).toBeFocused();
});

test('sign-in and sign-out in another tab preserve an unsaved template draft', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'packingListTemplates',
      JSON.stringify([
        { id: 'guest-template', name: 'Local template', order: 0, categories: [], items: [] },
      ])
    );
  });
  await page.goto('/');
  await page.getByTestId('sidebar-templates-button').click();
  await page.getByTestId('sidebar-template-use-guest-template').click();
  await page.getByTestId('checklist-name').click();
  await page.getByTestId('checklist-name-input').fill('Unsaved travel draft');
  await page.getByTestId('checklist-name-input').press('Enter');
  await expect(page.getByTestId('checklist-name')).toHaveText('Unsaved travel draft');

  const sibling = await page.context().newPage();
  await sibling.goto('/');
  await openAccount(sibling);
  const email = `draft-${Date.now()}@example.com`;
  await emailSignIn(sibling, request, email);
  await openAccount(page);
  await expect(page.getByTestId('account-identity')).toContainText(email);
  await page.getByTestId('account-close').click();
  await expect(page.getByTestId('checklist-name')).toHaveText('Unsaved travel draft');
  await sibling.getByTestId('account-sign-out').click();
  await openAccount(page);
  await expect(page.getByTestId('account-google')).toBeVisible();
  await page.getByTestId('account-close').click();
  await expect(page.getByTestId('checklist-name')).toHaveText('Unsaved travel draft');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('packingListTemplates'))[0].name)
  ).toBe('Local template');
  await sibling.close();
});

test('mobile dialog stays inside the viewport and returns focus to its drawer opener', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('topbar-toggle').click();
  await openAccount(page);
  const bounds = await page.getByTestId('account-dialog').boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: testInfo.outputPath('account-mobile.png') });
  await page.getByTestId('account-close').click();
  await expect(page.getByTestId('sidebar-account')).toBeFocused();
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  await page.getByTestId('sidebar-toggle').click();
  await expect(page.getByTestId('overlay-sidebar')).not.toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('account stays at the bottom below a divider in expanded and collapsed sidebars', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const sidebar = page.locator('[data-sidebar-root]');
  const account = page.getByTestId('sidebar-account');
  const footer = page.getByTestId('sidebar-account-footer');
  await expect(footer).toHaveCSS('border-top-width', '1px');
  await expect(footer).toHaveCSS('border-top-style', 'solid');
  const languageBounds = await page.getByTestId('sidebar-language-button').boundingBox();
  const accountBounds = await account.boundingBox();
  const sidebarBounds = await sidebar.boundingBox();
  expect(accountBounds.y).toBeGreaterThan(languageBounds.y + languageBounds.height);
  expect(
    sidebarBounds.y + sidebarBounds.height - accountBounds.y - accountBounds.height
  ).toBeLessThanOrEqual(12);
  const geometry = await page.evaluate(() => {
    const buttons = ['sidebar-theme-button', 'sidebar-language-button', 'sidebar-account'].map(
      (id) => document.querySelector(`[data-testid="${id}"]`)
    );
    return buttons.map((button) => {
      const icon = button.querySelector('svg').getBoundingClientRect();
      const label = button.querySelector('span.truncate').getBoundingClientRect();
      return { iconX: icon.x + icon.width / 2, labelX: label.x };
    });
  });
  for (const row of geometry) {
    expect(Math.abs(row.iconX - geometry[0].iconX)).toBeLessThan(1);
    expect(Math.abs(row.labelX - geometry[0].labelX)).toBeLessThan(1);
  }
  await sidebar.screenshot({ path: testInfo.outputPath('sidebar-expanded.png') });
  await page.getByTestId('sidebar-toggle').click();
  await expect(sidebar).toHaveAttribute('data-expanded', 'false');
  await account.click();
  await expect(page.getByTestId('account-dialog')).toBeVisible();
  await page.getByTestId('account-close').click();
  await expect(account).toBeFocused();
  await sidebar.screenshot({ path: testInfo.outputPath('sidebar-collapsed.png') });
});

for (const variant of [
  { locale: 'en', theme: 'light', width: 1280, height: 800 },
  { locale: 'zh-TW', theme: 'dark', width: 390, height: 560 },
  { locale: 'pt-BR', theme: 'light', width: 320, height: 480 },
]) {
  test(`login presentation and dismissal: ${variant.locale}/${variant.theme}`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript(({ locale, theme }) => {
      localStorage.setItem('user-locale', locale);
      localStorage.setItem('user-theme', theme);
    }, variant);
    await page.setViewportSize({ width: variant.width, height: variant.height });
    await page.goto('/');
    if (variant.width < 768) await page.getByTestId('topbar-toggle').click();
    await openAccount(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', variant.theme);
    await expect(page.getByTestId('account-google')).toBeVisible();
    const logo = page.getByTestId('account-google').locator('img');
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    const dialog = page.getByTestId('account-dialog');
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(variant.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(variant.height);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('login-presentation.png') });
    await page.getByTestId('account-close').click();
    await expect(page.getByTestId('sidebar-account')).toBeFocused();
    if (variant.width < 768) {
      await page.getByTestId('sidebar-toggle').click();
      await expect(page.getByTestId('overlay-sidebar')).not.toBeVisible();
    }
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
    await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
  });
}

test('email callback in a new tab completes quietly; restored and external sessions stay quiet', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await openAccount(page);
  const email = `new-tab-${Date.now()}@example.com`;
  await page.getByTestId('account-email').fill(email);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText('sent');
  await page.getByTestId('account-close').click();
  const callback = await page.context().newPage();
  await callback.goto(await latestEmailTarget(request, email));
  await expect.poll(() => new URL(callback.url()).searchParams.has('oobCode')).toBe(false);
  await expect(callback.getByTestId('account-dialog')).not.toBeVisible();
  await expect(page.getByTestId('account-dialog')).not.toBeVisible();
  expect(
    await callback.evaluate(() => localStorage.getItem('packingListEmailForSignIn'))
  ).toBeNull();
  await callback.reload();
  await expect(callback.getByTestId('account-dialog')).not.toBeVisible();
  await openAccount(callback);
  await expect(callback.getByTestId('account-identity')).toContainText(email);
  await callback.close();
});

test('another browser asks for receiving email, then closes on successful completion', async ({
  page,
  request,
  browser,
}) => {
  await page.goto('/');
  await openAccount(page);
  const email = `cross-browser-${Date.now()}@example.com`;
  await page.getByTestId('account-email').fill(email);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText('sent');
  const other = await browser.newContext();
  const callback = await other.newPage();
  await callback.goto(await latestEmailTarget(request, email));
  await expect(callback.getByTestId('account-dialog')).toBeVisible();
  await expect(callback.getByTestId('account-email')).toHaveValue('');
  await callback.getByTestId('account-email').fill(email);
  await callback.getByTestId('account-email-submit').click();
  await expect(callback.getByTestId('account-dialog')).not.toBeVisible();
  await openAccount(callback);
  await expect(callback.getByTestId('account-identity')).toContainText(email);
  await expect(page.getByTestId('account-google')).toBeVisible();
  await other.close();
});

test('default account is concise and sidebar reflects the current identity', async ({
  page,
  request,
}, testInfo) => {
  await page.goto('/');
  const footer = page.getByTestId('sidebar-account');
  await expect(footer).toHaveAttribute('data-account-status', 'signed-out');
  await expect(footer).toHaveAccessibleName('Sign in');
  await openAccount(page);
  const email = `presentation-${Date.now()}@example.com`;
  await page.getByTestId('account-email').fill(email);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-email-submit')).toHaveText('Sent');
  await expect(page.getByTestId('account-email-submit')).toBeDisabled();
  await expect(page.getByTestId('account-email-resend')).toHaveText('Resend link');
  await page.screenshot({ path: testInfo.outputPath('email-sent.png') });
  await page.getByTestId('account-email-change').click();
  await expect(page.getByTestId('account-email')).toBeFocused();
  await expect(page.getByTestId('account-email-submit')).toBeEnabled();
  await page.goto(await latestEmailTarget(request, email));
  await expect.poll(() => new URL(page.url()).searchParams.has('oobCode')).toBe(false);
  await expect(footer).toHaveAttribute('data-account-status', 'signed-in');
  await expect(footer).toHaveAccessibleName(`Signed in as ${email}`);
  await openAccount(page);
  await expect(page.getByTestId('account-identity')).toContainText(email);
  await expect(page.getByTestId('account-sign-out')).toHaveText('Sign out');
  await expect(
    page.getByText('Lists are currently saved on this device.', { exact: true })
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('account-default.png') });
  await page.getByTestId('account-close').click();
  await page.getByTestId('sidebar-toggle').click();
  await expect(footer).toHaveAccessibleName(`Signed in as ${email}`);
  await expect(page.getByTestId('sidebar-account-signed-in')).toHaveCount(0);
});

test('profile photo reaches sidebar and account, including collapsed and mobile views', async ({
  page,
  request,
}, testInfo) => {
  const imageRequests = [];
  await page.route('https://profiles.example/avatar.svg', async (route) => {
    imageRequests.push(route.request().headers());
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#2f6b46"/></svg>',
    });
  });
  await page.goto('/');
  await openAccount(page);
  await emailSignIn(page, request, `avatar-${Date.now()}@example.com`);
  // Seed only this Emulator identity's profile, then let the normal observer
  // restore it. No Google API or production account is accessed by this test.
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/source/services/firebaseClient.ts');
    const user = getFirebaseClient().auth.currentUser;
    const response = await fetch(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken: await user.getIdToken(),
          displayName: 'Avatar Traveler',
          photoUrl: 'https://profiles.example/avatar.svg',
          returnSecureToken: true,
        }),
      }
    );
    if (!response.ok) throw new Error('Emulator profile setup failed.');
    await user.reload();
  });
  await page.reload();
  const sidebarImage = page.getByTestId('sidebar-account').getByTestId('account-avatar-image');
  await expect(sidebarImage).toBeVisible();
  await expect
    .poll(() => sidebarImage.evaluate((image) => image.complete && image.naturalWidth > 0))
    .toBe(true);
  await page.getByTestId('sidebar-toggle').click();
  await expect(sidebarImage).toBeVisible();
  await openAccount(page);
  await expect(
    page.getByTestId('account-dialog').getByTestId('account-avatar-image')
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('avatar-desktop.png') });
  await page.getByTestId('account-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('topbar-toggle').click();
  await expect(sidebarImage).toBeVisible();
  await openAccount(page);
  await expect(
    page.getByTestId('account-dialog').getByTestId('account-avatar-image')
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('avatar-mobile.png') });
  expect(imageRequests.length).toBeGreaterThan(0);
  for (const headers of imageRequests) expect(headers.referer).toBeUndefined();
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
    'data-account-status',
    'signed-out'
  );
  await expect(page.getByTestId('account-avatar-image')).toHaveCount(0);
});

test('a link from another browser requires consent before replacing the current account', async ({
  page,
  request,
  browser,
}, testInfo) => {
  const current = `current-${Date.now()}@example.com`;
  const next = `switch-${Date.now()}@example.com`;
  await page.goto('/');
  await openAccount(page);
  await emailSignIn(page, request, current);
  await page.getByTestId('account-close').click();
  const isolated = await browser.newContext();
  try {
    const sender = await isolated.newPage();
    await sender.goto('/');
    await openAccount(sender);
    await sender.getByTestId('account-email').fill(next);
    await sender.getByTestId('account-email-submit').click();
    await expect(sender.getByTestId('account-status')).toContainText('sent');
    const target = await latestEmailTarget(request, next);
    await page.goto(target);
    await expect(page.getByTestId('account-email')).not.toBeVisible();
    await expect(page.getByTestId('account-current-identity')).toContainText(current);
    await page.screenshot({ path: testInfo.outputPath('account-current-choice.png') });
    await page.getByTestId('account-use-link').click();
    await expect(page.getByTestId('account-email')).toBeFocused();
    await expect(page.getByTestId('account-email')).toHaveValue('');
    await expect(page.getByTestId('account-current-identity')).toContainText(current);
    await page.getByTestId('account-email').fill(next);
    await page.getByTestId('account-email-submit').click();
    await expect(page.getByTestId('account-switch-warning')).toContainText(next);
    await expect(page.getByTestId('sidebar-account')).toHaveAttribute(
      'data-account-status',
      'signed-in'
    );
    await expect(page.getByTestId('account-current-identity')).toContainText(current);
    await page.screenshot({ path: testInfo.outputPath('account-switch-consent.png') });
    await page.getByTestId('account-link-cancel').click();
    await expect.poll(() => new URL(page.url()).searchParams.has('oobCode')).toBe(false);
    await expect(page.getByTestId('account-dialog')).not.toBeVisible();
    await openAccount(page);
    await expect(page.getByTestId('account-identity')).toContainText(current);
    await page.reload();
    // Wait for Firebase to restore the current account before leaving this page.
    await expect(page.getByTestId('sidebar-account')).toHaveAccessibleName(
      `Signed in as ${current}`
    );
    await expect(page.getByTestId('account-dialog')).not.toBeVisible();
    // Cancelling presentation did not consume the code or sign the current user out.
    await page.goto(target);
    await page.getByTestId('account-use-link').click();
    await page.getByTestId('account-email').fill(next);
    await page.getByTestId('account-email-submit').click();
    await page.getByTestId('account-switch-confirm').click();
    await expect(page.getByTestId('account-dialog')).not.toBeVisible();
    await openAccount(page);
    await expect(page.getByTestId('account-identity')).toContainText(next);
    await expect(sender.getByTestId('account-google')).toBeVisible();
  } finally {
    await isolated.close();
  }
});

test('cached recipient cannot silently replace an existing account', async ({
  page,
  request,
  browser,
}) => {
  const current = `cached-current-${Date.now()}@example.com`;
  const next = `cached-next-${Date.now()}@example.com`;
  await page.goto('/');
  await openAccount(page);
  await emailSignIn(page, request, current);
  const isolated = await browser.newContext();
  try {
    const sender = await isolated.newPage();
    await sender.goto('/');
    await openAccount(sender);
    await sender.getByTestId('account-email').fill(next);
    await sender.getByTestId('account-email-submit').click();
    await expect(sender.getByTestId('account-status')).toContainText('sent');
    await page.evaluate((email) => localStorage.setItem('packingListEmailForSignIn', email), next);
    await page.goto(await latestEmailTarget(request, next));
    await expect(page.getByTestId('account-email')).not.toBeVisible();
    await page.getByTestId('account-use-link').click();
    await expect(page.getByTestId('account-switch-warning')).toContainText(next);
    await expect(page.getByTestId('account-current-identity')).toContainText(current);
    await page.getByTestId('account-close').click();
    await openAccount(page);
    await expect(page.getByTestId('account-identity')).toContainText(current);
  } finally {
    await isolated.close();
  }
});

test('malformed queries remain usable and invalid callbacks can be abandoned', async ({ page }) => {
  await page.goto('/?ordinary=%E0%A4%A');
  await openAccount(page);
  await expect(page.getByTestId('account-google')).toBeEnabled();
  await page.goto('/?mode=signIn&oobCode=broken&unused=%ZZ&keep=packing');
  await expect(page.getByTestId('account-dialog')).toBeVisible();
  await expect(page.getByTestId('account-error')).toBeVisible();
  await page.getByTestId('account-close').click();
  await expect.poll(() => new URL(page.url()).searchParams.has('oobCode')).toBe(false);
  expect(new URL(page.url()).searchParams.get('keep')).toBe('packing');
  await page.reload();
  await expect(page.getByTestId('account-dialog')).not.toBeVisible();
  await openAccount(page);
  await expect(page.getByTestId('account-google')).toBeEnabled();
});

test('callback navigation never sends the action code through Referer', async ({
  page,
  request,
}) => {
  const email = `referrer-${Date.now()}@example.com`;
  await page.goto('/');
  await openAccount(page);
  await page.getByTestId('account-email').fill(email);
  await page.getByTestId('account-email-submit').click();
  await expect(page.getByTestId('account-status')).toContainText('sent');
  await page.evaluate(() => localStorage.removeItem('packingListEmailForSignIn'));
  await page.goto(await latestEmailTarget(request, email));
  await expect(page.getByTestId('account-email')).toBeVisible();
  expect(await page.locator('meta[name="referrer"]').getAttribute('content')).toBe('no-referrer');
  let observed;
  await page.route('https://audit.example/referrer-probe', async (route) => {
    observed = route.request().headers();
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
  });
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const image = new Image();
        image.onload = image.onerror = resolve;
        image.src = 'https://audit.example/referrer-probe';
        document.body.append(image);
      })
  );
  expect(observed).toBeDefined();
  expect(observed.referer).toBeUndefined();
});

test('same-account link from a private profile offers continuing the existing session', async ({
  page,
  request,
  browser,
}, testInfo) => {
  const email = `same-profile-choice-${Date.now()}@example.com`;
  await page.goto('/');
  await openAccount(page);
  await emailSignIn(page, request, email);
  const isolated = await browser.newContext();
  try {
    const sender = await isolated.newPage();
    await sender.goto('/');
    await openAccount(sender);
    await sender.getByTestId('account-email').fill(email);
    await sender.getByTestId('account-email-submit').click();
    await expect(sender.getByTestId('account-status')).toContainText('sent');
    const target = await latestEmailTarget(request, email);
    await page.goto(target);
    await expect(page.getByTestId('account-current-identity')).toContainText(email);
    await expect(page.getByTestId('account-email')).not.toBeVisible();
    await expect(page.getByTestId('account-email-resend')).not.toBeVisible();
    await page.getByTestId('account-continue-current').click();
    await expect(page.getByTestId('account-dialog')).not.toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.has('oobCode')).toBe(false);
    await page.reload();
    await expect(page.getByTestId('account-dialog')).not.toBeVisible();
    await openAccount(page);
    await expect(page.getByTestId('account-identity')).toContainText(email);
    // Choosing the current session did not consume the private profile's code.
    await sender.goto(target);
    await expect.poll(() => new URL(sender.url()).searchParams.has('oobCode')).toBe(false);
    await openAccount(sender);
    await expect(sender.getByTestId('account-identity')).toContainText(email);
    // The explicit alternate path remains usable with a narrow viewport.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(target);
    await expect(page.getByTestId('account-continue-current')).toBeVisible();
    await page.getByTestId('account-use-link').click();
    await expect(page.getByTestId('account-email')).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath('account-link-expanded-mobile.png') });
  } finally {
    await isolated.close();
  }
});
