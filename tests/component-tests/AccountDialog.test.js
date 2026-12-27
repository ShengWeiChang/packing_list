import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AccountDialog from '../../source/components/AccountDialog.vue';

const mocks = vi.hoisted(() => ({
  service: {
    subscribe: vi.fn(),
    signInWithGoogle: vi.fn(),
    sendEmailLink: vi.fn(),
    isEmailLink: vi.fn(),
    isInvalidEmailLink: vi.fn(),
    discardEmailLink: vi.fn(),
    getPendingEmail: vi.fn(),
    completeEmailLink: vi.fn(),
    signOut: vi.fn(),
  },
  unsubscribe: vi.fn(),
}));
vi.mock('../../source/services/authService', () => ({ getAuthService: () => mocks.service }));
// Reka portals into body. Query that rendered DOM while retaining the mounted
// controller for emitted events, prop updates and teardown; no UI primitive is mocked.
const render = (options) => {
  const wrapper = mount(AccountDialog, { attachTo: document.body, ...options });
  const dom = new DOMWrapper(document.body);
  return {
    get: (selector) => dom.get(selector),
    find: (selector) => dom.find(selector),
    text: () => dom.text(),
    emitted: (...args) => wrapper.emitted(...args),
    setProps: (props) => wrapper.setProps(props),
    unmount: () => wrapper.unmount(),
  };
};
enableAutoUnmount(afterEach);
let notify;
const account = { uid: 'account-a', email: 'a@example.com', displayName: null };
const open = async (user = null) => {
  const wrapper = render({ props: { visible: true }, attachTo: document.body });
  notify(user);
  await flushPromises();
  return wrapper;
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.service.subscribe.mockImplementation((next) => {
    notify = next;
    return mocks.unsubscribe;
  });
});

describe('AccountDialog', () => {
  // Test Case 1: waits for the auth observer rather than showing a signed-out guess
  it('waits for the auth observer rather than showing a signed-out guess', async () => {
    const wrapper = render({ props: { visible: true } });
    await flushPromises();
    expect(wrapper.text()).toContain('account.restoring');
    expect(wrapper.find('[data-testid="account-google"]').exists()).toBe(false);
    notify(null);
    await flushPromises();
    expect(wrapper.find('[data-testid="account-google"]').exists()).toBe(true);
  });

  // Test Case 2: shows email sent without claiming that the user signed in
  it('shows email sent without claiming that the user signed in', async () => {
    const wrapper = await open();
    await wrapper.get('[data-testid="account-email"]').setValue('guest@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.service.sendEmailLink).toHaveBeenCalledWith('guest@example.com');
    expect(wrapper.text()).toContain('account.sent');
    expect(wrapper.find('[data-testid="account-identity"]').exists()).toBe(false);
  });

  // Test Case 3: opens email-link completion and requires the recipient address
  it('opens email-link completion and requires the recipient address', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    const wrapper = await open();
    expect(wrapper.emitted('request-open')).toHaveLength(1);
    expect(wrapper.get('[data-testid="account-email"]').attributes('required')).toBeDefined();
    await wrapper.get('[data-testid="account-email"]').setValue('guest@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.service.completeEmailLink).toHaveBeenCalledWith('guest@example.com');
  });

  // Test Case 4: handles popup cancellation as a visible retryable error
  it('handles popup cancellation as a visible retryable error', async () => {
    mocks.service.signInWithGoogle.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
    const wrapper = await open();
    await wrapper.get('[data-testid="account-google"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('account.popup');
    expect(wrapper.get('[data-testid="account-google"]').attributes('disabled')).toBeUndefined();
  });

  // Test Case 5: removes the auth observer after unmount
  it('removes the auth observer after unmount', async () => {
    const wrapper = await open(account);
    wrapper.unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
  });

  // Test Case 6: closes with Escape and restores the trigger focus
  it('closes with Escape and restores the trigger focus', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const wrapper = await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(wrapper.emitted('close')).toHaveLength(1);
    await wrapper.setProps({ visible: false });
    await flushPromises();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});

describe('AccountDialog recovery', () => {
  // Test Case 7: can request a new link after the current link expires
  it('can request a new link after the current link expires', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.completeEmailLink.mockRejectedValue({ code: 'auth/expired-action-code' });
    const wrapper = await open();
    await wrapper.get('[data-testid="account-email"]').setValue('guest@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('account.expired');
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    Object.defineProperty(submit, 'submitter', {
      value: wrapper.get('[data-testid="account-email-resend"]').element,
    });
    wrapper.get('form').element.dispatchEvent(submit);
    await flushPromises();
    expect(mocks.service.sendEmailLink).toHaveBeenCalledWith('guest@example.com');
    expect(mocks.service.completeEmailLink).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('account.sent');
  });

  // Test Case 8: restores an explicit trigger even if the app became inert before lazy mounting
  it('restores an explicit trigger even if the app became inert before lazy mounting', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    const wrapper = render({
      props: { visible: true, returnFocus: trigger },
      attachTo: document.body,
    });
    notify(null);
    await flushPromises();
    await wrapper.setProps({ visible: false });
    await flushPromises();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});

describe('Login completion flow', () => {
  // Test Case 9: closes only after initiated Google success even when the observer fires first
  it('closes only after initiated Google success even when the observer fires first', async () => {
    let resolve;
    mocks.service.signInWithGoogle.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    const wrapper = await open();
    await wrapper.get('[data-testid="account-google"]').trigger('click');
    notify(account);
    await flushPromises();
    expect(wrapper.emitted('signed-in')).toBeUndefined();
    resolve();
    await flushPromises();
    expect(wrapper.emitted('signed-in')).toHaveLength(1);
  });
  // Test Case 10: does not close or open Account for restoration or external sign-in
  it('does not close or open Account for restoration or external sign-in', async () => {
    const wrapper = await open(account);
    notify(null);
    notify({ uid: 'account-b', email: 'b@example.com' });
    await flushPromises();
    expect(wrapper.emitted('signed-in')).toBeUndefined();
    expect(wrapper.emitted('request-open')).toBeUndefined();
    expect(wrapper.emitted('close')).toBeUndefined();
  });
  // Test Case 11: automatically completes a cached callback without requesting a dialog
  it('automatically completes a cached callback without requesting a dialog', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('guest@example.com');
    const wrapper = await open();
    expect(mocks.service.completeEmailLink).toHaveBeenCalledExactlyOnceWith('guest@example.com');
    expect(wrapper.emitted('request-open')).toBeUndefined();
    expect(wrapper.emitted('signed-in')).toHaveLength(1);
  });
  // Test Case 12: opens correction after one automatic failure and permits manual retry
  it('opens correction after one automatic failure and permits manual retry', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('old@example.com');
    mocks.service.completeEmailLink.mockRejectedValue({ code: 'auth/invalid-action-code' });
    const wrapper = await open();
    expect(wrapper.emitted('request-open')).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe('account.linkFailed');
    expect(mocks.service.completeEmailLink).toHaveBeenCalledTimes(1);
    mocks.service.completeEmailLink.mockResolvedValue();
    await wrapper.get('[data-testid="account-email"]').setValue('correct@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.service.completeEmailLink).toHaveBeenLastCalledWith('correct@example.com');
    expect(wrapper.emitted('signed-in')).toHaveLength(1);
  });
  // Test Case 13: keeps cancellation visible and does not report successful login
  it('keeps cancellation visible and does not report successful login', async () => {
    mocks.service.signInWithGoogle.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
    const wrapper = await open();
    await wrapper.get('[data-testid="account-google"]').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('signed-in')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('account.popup');
  });
});

// Test Case 14: surfaces callback setup failure instead of leaving automatic completion silent
it('surfaces callback setup failure instead of leaving automatic completion silent', async () => {
  mocks.service.isEmailLink.mockReturnValue(true);
  mocks.service.getPendingEmail.mockReturnValue('guest@example.com');
  const wrapper = render({ props: { visible: false } });
  mocks.service.subscribe.mock.calls[0][1](new Error('Auth unavailable'));
  await flushPromises();
  expect(wrapper.emitted('request-open')).toHaveLength(1);
  expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
  await wrapper.setProps({ visible: true });
  await flushPromises();
  expect(wrapper.get('[role="alert"]').text()).toBe('account.unavailable');
});

const resendEmail = async (wrapper) => {
  const submit = new Event('submit', { bubbles: true, cancelable: true });
  Object.defineProperty(submit, 'submitter', {
    value: wrapper.get('[data-testid="account-email-resend"]').element,
  });
  wrapper.get('form').element.dispatchEvent(submit);
  await flushPromises();
};

describe('Complete account presentation states', () => {
  // Test Case 15: shows the current identity and explains local checklist storage
  it('shows the current identity and explains local checklist storage', async () => {
    const wrapper = await open(account);
    expect(wrapper.get('[data-testid="account-identity"]').text()).toContain('account.signedIn');
    expect(wrapper.text()).toContain('account.localOnly');
    expect(wrapper.get('[data-testid="account-sign-out"]').exists()).toBe(true);
  });
  // Test Case 16: publishes restoring, signed-in, signed-out and unavailable states from the existing observer
  it('publishes restoring, signed-in, signed-out and unavailable states from the existing observer', async () => {
    const wrapper = render({ props: { visible: true } });
    expect(wrapper.emitted('session-state')).toEqual([['restoring', '', '']]);
    notify(account);
    await flushPromises();
    expect(wrapper.emitted('session-state').at(-1)).toEqual(['signed-in', 'a@example.com', '']);
    notify(null);
    await flushPromises();
    expect(wrapper.emitted('session-state').at(-1)).toEqual(['signed-out', '', '']);
    mocks.service.subscribe.mock.calls[0][1](new Error('Unavailable'));
    expect(wrapper.emitted('session-state').at(-1)).toEqual(['unavailable', '', '']);
  });
  // Test Case 17: shows sending then sent, blocks duplicate sending, and permits explicit resend and change
  it('shows sending then sent, blocks duplicate sending, and permits explicit resend and change', async () => {
    let finish;
    mocks.service.sendEmailLink.mockReturnValue(
      new Promise((done) => {
        finish = done;
      })
    );
    const wrapper = await open();
    await wrapper.get('[data-testid="account-email"]').setValue('guest@example.com');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.sendingLink');
    expect(
      wrapper.get('[data-testid="account-email-submit"]').attributes('disabled')
    ).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(mocks.service.sendEmailLink).toHaveBeenCalledTimes(1);
    finish();
    await flushPromises();
    expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.linkSent');
    expect(
      wrapper.get('[data-testid="account-email-submit"]').attributes('disabled')
    ).toBeDefined();
    await wrapper.get('[data-testid="account-email-submit"]').trigger('click');
    expect(mocks.service.sendEmailLink).toHaveBeenCalledTimes(1);
    mocks.service.sendEmailLink.mockResolvedValue();
    await resendEmail(wrapper);
    await flushPromises();
    expect(mocks.service.sendEmailLink).toHaveBeenCalledTimes(2);
    await wrapper.get('[data-testid="account-email-change"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.sendLink');
    expect(wrapper.get('[data-testid="account-email"]').attributes('readonly')).toBeUndefined();
    expect(document.activeElement).toBe(wrapper.get('[data-testid="account-email"]').element);
  });
  // Test Case 18: retains sent identity and retry controls when a deliberate resend fails
  it('retains sent identity and retry controls when a deliberate resend fails', async () => {
    const wrapper = await open();
    await wrapper.get('[data-testid="account-email"]').setValue('guest@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    mocks.service.sendEmailLink.mockRejectedValue({ code: 'auth/network-request-failed' });
    await resendEmail(wrapper);
    await flushPromises();
    expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.linkSent');
    expect(wrapper.get('[data-testid="account-email"]').element.value).toBe('guest@example.com');
    expect(
      wrapper.get('[data-testid="account-email-resend"]').attributes('disabled')
    ).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('account.network');
  });
});

// Test Case 19: does not let an obsolete send clear a newer sending state after external account changes
it('does not let an obsolete send clear a newer sending state after external account changes', async () => {
  let finishA, finishB;
  mocks.service.sendEmailLink
    .mockReturnValueOnce(
      new Promise((done) => {
        finishA = done;
      })
    )
    .mockReturnValueOnce(
      new Promise((done) => {
        finishB = done;
      })
    );
  const wrapper = await open();
  await wrapper.get('[data-testid="account-email"]').setValue('a@example.com');
  await wrapper.get('form').trigger('submit');
  notify(account);
  await flushPromises();
  notify(null);
  await flushPromises();
  expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.sendLink');
  await wrapper.get('[data-testid="account-email"]').setValue('b@example.com');
  await wrapper.get('form').trigger('submit');
  finishA();
  await flushPromises();
  expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.sendingLink');
  expect(wrapper.get('[data-testid="account-email-submit"]').attributes('disabled')).toBeDefined();
  finishB();
  await flushPromises();
  expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.linkSent');
});

// Test Case 20: publishes and displays Google profile photos and clears them on sign-out
it('publishes and displays Google profile photos and clears them on sign-out', async () => {
  const profile = { ...account, photoURL: 'https://profiles.example/avatar.png' };
  const wrapper = await open(profile);
  expect(wrapper.emitted('session-state').at(-1)).toEqual([
    'signed-in',
    'a@example.com',
    profile.photoURL,
  ]);
  expect(wrapper.get('[data-testid="account-avatar-image"]').attributes('src')).toBe(
    profile.photoURL
  );
  notify(null);
  await flushPromises();
  expect(wrapper.emitted('session-state').at(-1)).toEqual(['signed-out', '', '']);
  expect(wrapper.find('[data-testid="account-avatar-image"]').exists()).toBe(false);
});

// Test Case 21: uses a linked Google provider photo when the top-level profile has none
it('uses a linked Google provider photo when the top-level profile has none', async () => {
  const photoURL = 'https://profiles.example/linked.png';
  const wrapper = await open({
    ...account,
    photoURL: null,
    providerData: [{ providerId: 'google.com', photoURL }],
  });
  expect(wrapper.get('[data-testid="account-avatar-image"]').attributes('src')).toBe(photoURL);
  expect(wrapper.emitted('session-state').at(-1)[2]).toBe(photoURL);
});

describe('Callback account context and cancellation', () => {
  // Test Case 22: explains browser isolation and shows the current account without guessing the recipient
  it('explains browser isolation and shows the current account without guessing the recipient', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    const wrapper = await open(account);
    expect(wrapper.find('[data-testid="account-email"]').exists()).toBe(false);
    await wrapper.get('[data-testid="account-use-link"]').trigger('click');
    expect(wrapper.get('[data-testid="account-email"]').element).toBe(document.activeElement);
    expect(wrapper.get('[data-testid="account-current-identity"]').text()).toBe(
      'account.currentAccount'
    );
    expect(wrapper.text()).toContain('account.callbackContext');
    expect(wrapper.get('[data-testid="account-email"]').element.value).toBe('');
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="account-email"]').setValue('b@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[data-testid="account-switch-warning"]').text()).toBe(
      'account.switchWarning'
    );
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="account-switch-confirm"]').trigger('click');
    await flushPromises();
    expect(mocks.service.completeEmailLink).toHaveBeenCalledExactlyOnceWith('b@example.com');
    expect(wrapper.emitted('signed-in')).toHaveLength(1);
  });

  // Test Case 23: requires explicit confirmation for a cached different recipient
  it('requires explicit confirmation for a cached different recipient', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('b@example.com');
    const wrapper = await open(account);
    expect(wrapper.emitted('request-open')).toHaveLength(1);
    expect(wrapper.find('[data-testid="account-switch-confirm"]').exists()).toBe(false);
    await wrapper.get('[data-testid="account-use-link"]').trigger('click');
    expect(wrapper.get('[data-testid="account-email"]').element.value).toBe('b@example.com');
    expect(wrapper.find('[data-testid="account-switch-confirm"]').exists()).toBe(true);
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="account-switch-confirm"]').trigger('click');
    await flushPromises();
    expect(mocks.service.completeEmailLink).toHaveBeenCalledExactlyOnceWith('b@example.com');
  });

  // Test Case 24: automatically completes the same cached recipient case-insensitively
  it('automatically completes the same cached recipient case-insensitively', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('A@EXAMPLE.COM');
    const wrapper = await open(account);
    expect(mocks.service.completeEmailLink).toHaveBeenCalledExactlyOnceWith('A@EXAMPLE.COM');
    expect(wrapper.emitted('request-open')).toBeUndefined();
  });

  // Test Case 25: invalidates account-switch consent when the recipient is edited
  it('invalidates account-switch consent when the recipient is edited', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    const wrapper = await open(account);
    await wrapper.get('[data-testid="account-use-link"]').trigger('click');
    await wrapper.get('[data-testid="account-email"]').setValue('b@example.com');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.find('[data-testid="account-switch-confirm"]').exists()).toBe(true);
    await wrapper.get('[data-testid="account-email"]').setValue('c@example.com');
    expect(wrapper.find('[data-testid="account-switch-confirm"]').exists()).toBe(false);
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
  });

  // Test Cases 26–27: discards an idle callback via %s while preserving the restored account
  it.each(['cancel', 'escape'])(
    'discards an idle callback via %s while preserving the restored account',
    async (method) => {
      mocks.service.isEmailLink.mockReturnValue(true);
      const wrapper = await open(account);
      if (method === 'cancel') {
        await wrapper.get('[data-testid="account-use-link"]').trigger('click');
        await wrapper.get('[data-testid="account-link-cancel"]').trigger('click');
      } else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flushPromises();
      expect(mocks.service.discardEmailLink).toHaveBeenCalledOnce();
      expect(mocks.service.signOut).not.toHaveBeenCalled();
      expect(wrapper.emitted('close')).toHaveLength(1);
      await wrapper.setProps({ visible: false });
      await wrapper.setProps({ visible: true });
      await flushPromises();
      expect(wrapper.find('[data-testid="account-identity"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="account-email"]').exists()).toBe(false);
    }
  );

  // Test Case 28: does not discard a callback before a resend is accepted
  it('does not discard a callback before a resend is accepted', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.sendEmailLink.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    const wrapper = await open();
    await wrapper.get('[data-testid="account-email"]').setValue('a@example.com');
    await resendEmail(wrapper);
    expect(mocks.service.discardEmailLink).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="account-link-cancel"]').exists()).toBe(true);
    mocks.service.sendEmailLink.mockResolvedValue();
    await resendEmail(wrapper);
    expect(mocks.service.discardEmailLink).toHaveBeenCalledOnce();
    expect(wrapper.find('[data-testid="account-link-cancel"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="account-email-submit"]').text()).toBe('account.linkSent');
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
  });

  // Test Case 29: discards malformed callback parameters without losing the auth observer or recovery controls
  it('discards malformed callback parameters without losing the auth observer or recovery controls', async () => {
    mocks.service.isInvalidEmailLink.mockReturnValue(true);
    const wrapper = await open();
    expect(mocks.service.discardEmailLink).toHaveBeenCalledOnce();
    expect(mocks.service.subscribe).toHaveBeenCalledOnce();
    expect(wrapper.emitted('request-open')).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe('account.invalidLink');
    expect(wrapper.find('[data-testid="account-google"]').exists()).toBe(true);
    await wrapper.get('[data-testid="account-email"]').setValue('a@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(mocks.service.sendEmailLink).toHaveBeenCalledWith('a@example.com');
  });

  // Test Case 30: suppresses a late automatic error after intentional dismissal without claiming SDK cancellation
  it('suppresses a late automatic error after intentional dismissal without claiming SDK cancellation', async () => {
    let reject;
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('a@example.com');
    mocks.service.completeEmailLink.mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      })
    );
    const wrapper = await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wrapper.setProps({ visible: false });
    expect(mocks.service.discardEmailLink).not.toHaveBeenCalled();
    reject({ code: 'auth/network-request-failed' });
    await flushPromises();
    expect(wrapper.emitted('request-open')).toBeUndefined();
    expect(wrapper.emitted('signed-in')).toBeUndefined();
    await wrapper.setProps({ visible: true });
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-link-cancel"]').exists()).toBe(true);
  });

  // Test Case 31: does not reopen or report an obsolete automatic failure after another account signs in
  it('does not reopen or report an obsolete automatic failure after another account signs in', async () => {
    let reject;
    mocks.service.isEmailLink.mockReturnValue(true);
    mocks.service.getPendingEmail.mockReturnValue('a@example.com');
    mocks.service.completeEmailLink.mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      })
    );
    const wrapper = await open();
    notify({ uid: 'account-b', email: 'b@example.com' });
    await flushPromises();
    reject({ code: 'auth/invalid-action-code' });
    await flushPromises();
    expect(wrapper.emitted('request-open')).toBeUndefined();
    expect(wrapper.emitted('signed-in')).toBeUndefined();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-identity"]').exists()).toBe(true);
    expect(mocks.service.discardEmailLink).toHaveBeenCalledOnce();
  });
});

// Test Case 32: completes an initiated email login even when its own observer arrives before the SDK promise
it('completes an initiated email login even when its own observer arrives before the SDK promise', async () => {
  let finish;
  mocks.service.isEmailLink.mockReturnValue(true);
  mocks.service.getPendingEmail.mockReturnValue('a@example.com');
  mocks.service.completeEmailLink.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  const wrapper = await open();
  notify(account);
  await flushPromises();
  expect(wrapper.emitted('signed-in')).toBeUndefined();
  finish();
  await flushPromises();
  expect(wrapper.emitted('signed-in')).toHaveLength(1);
  expect(wrapper.find('[data-testid="account-identity"]').exists()).toBe(true);
});

// Test Case 33: does not treat repeated observations of the same UID as an external account switch
it('does not treat repeated observations of the same UID as an external account switch', async () => {
  let reject;
  mocks.service.isEmailLink.mockReturnValue(true);
  mocks.service.getPendingEmail.mockReturnValue('a@example.com');
  mocks.service.completeEmailLink.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail;
    })
  );
  const wrapper = await open(account);
  notify({ ...account });
  await flushPromises();
  reject({ code: 'auth/network-request-failed' });
  await flushPromises();
  expect(wrapper.emitted('request-open')).toHaveLength(1);
  expect(wrapper.get('[role="alert"]').text()).toBe('account.network');
});

// Test Case 34: clears a dismissed invalid-callback error while retaining the signed-in account
it('clears a dismissed invalid-callback error while retaining the signed-in account', async () => {
  mocks.service.isInvalidEmailLink.mockReturnValue(true);
  const wrapper = await open(account);
  expect(wrapper.get('[role="alert"]').text()).toBe('account.invalidLink');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wrapper.setProps({ visible: false });
  await wrapper.setProps({ visible: true });
  await flushPromises();
  expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="account-identity"]').exists()).toBe(true);
  expect(mocks.service.signOut).not.toHaveBeenCalled();
});

// Test Case 35: does not overwrite an unavailable observer state with a late automatic error
it('does not overwrite an unavailable observer state with a late automatic error', async () => {
  let reject;
  mocks.service.isEmailLink.mockReturnValue(true);
  mocks.service.getPendingEmail.mockReturnValue('a@example.com');
  mocks.service.completeEmailLink.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail;
    })
  );
  const wrapper = await open();
  mocks.service.subscribe.mock.calls[0][1](new Error('Observer unavailable'));
  await flushPromises();
  expect(wrapper.get('[role="alert"]').text()).toBe('account.unavailable');
  reject({ code: 'auth/invalid-action-code' });
  await flushPromises();
  expect(wrapper.get('[role="alert"]').text()).toBe('account.unavailable');
  expect(wrapper.emitted('request-open')).toHaveLength(1);
  expect(wrapper.emitted('signed-in')).toBeUndefined();
});

// Test Case 36: does not let pending observer restoration overwrite a later observer error
it('does not let pending observer restoration overwrite a later observer error', async () => {
  const wrapper = render({ props: { visible: true } });
  notify(null);
  mocks.service.subscribe.mock.calls[0][1](new Error('Observer unavailable'));
  await flushPromises();
  expect(wrapper.get('[role="alert"]').text()).toBe('account.unavailable');
  expect(wrapper.find('[data-testid="account-google"]').exists()).toBe(false);
  expect(wrapper.emitted('session-state').at(-1)).toEqual(['unavailable', '', '']);
});

describe('Signed-in callback choice', () => {
  // Test Case 37: continues the existing account without consuming the link or calling authentication
  it('continues the existing account without consuming the link or calling authentication', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    const wrapper = await open(account);
    expect(wrapper.find('[data-testid="account-email"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-email-resend"]').exists()).toBe(false);
    await wrapper.get('[data-testid="account-continue-current"]').trigger('click');
    expect(mocks.service.discardEmailLink).toHaveBeenCalledOnce();
    expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
    expect(mocks.service.signInWithGoogle).not.toHaveBeenCalled();
    expect(mocks.service.signOut).not.toHaveBeenCalled();
    expect(wrapper.emitted('continue-current')).toHaveLength(1);
    expect(wrapper.emitted('signed-in')).toBeUndefined();
  });

  // Test Case 38: withdraws the expanded form on external account change and returns to email on logout
  it('withdraws the expanded form on external account change and returns to email on logout', async () => {
    mocks.service.isEmailLink.mockReturnValue(true);
    const wrapper = await open(account);
    await wrapper.get('[data-testid="account-use-link"]').trigger('click');
    await wrapper.get('[data-testid="account-email"]').setValue('target@example.com');
    await wrapper.get('form').trigger('submit');
    notify({ uid: 'new-account', email: 'new@example.com' });
    await flushPromises();
    expect(wrapper.find('[data-testid="account-email"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-switch-confirm"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-continue-current"]').exists()).toBe(true);
    notify(null);
    await flushPromises();
    expect(wrapper.get('[data-testid="account-email"]').element.value).toBe('');
    expect(wrapper.find('[data-testid="account-continue-current"]').exists()).toBe(false);
  });
});

// Test Case 39: quarantined callbacks require explicit consent without disclosing a saved address
it('asks for the original account and explicit confirmation before redeeming a quarantined callback', async () => {
  mocks.service.isEmailLink.mockReturnValue(true);
  mocks.service.getPendingEmail.mockReturnValue('cached@example.com');
  const wrapper = render({ props: { visible: true } });
  notify(null, true);
  await flushPromises();
  expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
  expect(mocks.service.discardEmailLink).not.toHaveBeenCalled();
  expect(wrapper.emitted('session-state').at(-1)).toEqual(['restoring', '', '']);
  const email = wrapper.get('[data-testid="account-email"]');
  expect(email.element.value).toBe('');
  await email.setValue('return@example.com');
  await wrapper.get('form').trigger('submit');
  expect(wrapper.get('[data-testid="account-switch-warning"]').text()).toBe(
    'account.confirmReturn'
  );
  expect(mocks.service.completeEmailLink).not.toHaveBeenCalled();
  await wrapper.get('[data-testid="account-switch-confirm"]').trigger('click');
  expect(mocks.service.completeEmailLink).toHaveBeenCalledWith('return@example.com', true);
});
