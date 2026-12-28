import { expect } from '@playwright/test';

const projectId = 'demo-packinglist-p2';
const emulator = `http://127.0.0.1:9099/emulator/v1/projects/${projectId}`;
export const openAccount = async (page) => {
  await page.getByTestId('sidebar-account').click();
  await expect(page.getByTestId('account-dialog')).toBeVisible();
};
export const latestEmailAction = async (request, email) => {
  const response = await request.get(`${emulator}/oobCodes`);
  expect(response.ok()).toBeTruthy();
  const { oobCodes } = await response.json();
  const code = oobCodes.filter((entry) => entry.email === email).at(-1);
  expect(code).toBeTruthy();
  return code.oobLink;
};
export const latestEmailTarget = async (request, email) => {
  // Construct the app callback when the test needs to inspect it before navigating.
  const action = new URL(await latestEmailAction(request, email));
  const target = new URL(action.searchParams.get('continueUrl'));
  for (const key of ['apiKey', 'mode', 'oobCode'])
    target.searchParams.set(key, action.searchParams.get(key));
  return target.href;
};
export const emailSignIn = async (page, request, email) => {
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
