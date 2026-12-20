import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AppDialog from '../../source/components/AppDialog.vue';

enableAutoUnmount(afterEach);
afterEach(() => {
  document.querySelectorAll('[data-test-opener]').forEach((element) => element.remove());
});

const open = async (props = {}, body = '<button data-test-action>Continue</button>') => {
  const wrapper = mount(AppDialog, {
    props: {
      visible: true,
      title: 'Account',
      description: 'Sign in to sync.',
      closeLabel: 'Close',
      ...props,
    },
    slots: { default: body },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
};
const dialog = () => document.querySelector('[role="dialog"]');

describe('AppDialog with real Reka Dialog', () => {
  // Test Case 1: portals a labelled modal with translated text and initial action focus
  it('portals a labelled modal with translated text and initial action focus', async () => {
    await open({
      title: '帳戶',
      description: '登入以同步清單',
      closeLabel: '關閉',
      testId: 'account',
    });
    const content = dialog();
    expect(content.getAttribute('aria-modal')).toBe('true');
    expect(content.dataset.testid).toBe('account-dialog');
    expect(document.getElementById(content.getAttribute('aria-labelledby')).textContent).toBe(
      '帳戶'
    );
    expect(document.getElementById(content.getAttribute('aria-describedby')).textContent).toBe(
      '登入以同步清單'
    );
    expect(document.querySelector('[data-testid="account-close"]').getAttribute('aria-label')).toBe(
      '關閉'
    );
    expect(document.activeElement).toBe(document.querySelector('[data-test-action]'));
  });

  // Test Case 2: requests controlled dismissal through the native close button and Escape
  it('requests controlled dismissal through the native close button and Escape', async () => {
    const wrapper = await open();
    document.querySelector('[data-testid="app-close"]').click();
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(dialog()).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(2);
    await wrapper.setProps({ visible: false });
    expect(dialog()).toBeNull();
  });

  // Test Case 3: loops Tab between the final close control and the primary action
  it('loops Tab between the final close control and the primary action', async () => {
    await open();
    const close = document.querySelector('[data-testid="app-close"]');
    const action = document.querySelector('[data-test-action]');
    close.focus();
    close.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(action);
    action.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(close);
  });

  // Test Case 4: returns focus to the explicit opener after the controlled dialog closes
  it('returns focus to the explicit opener after the controlled dialog closes', async () => {
    const opener = document.createElement('button');
    opener.dataset.testOpener = '';
    document.body.append(opener);
    const wrapper = await open({ returnFocus: opener });
    await wrapper.setProps({ visible: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  });

  // Test Case 5: tracks available space when the keyboard reduces the visual viewport
  it('tracks available space when the keyboard reduces the visual viewport', async () => {
    const viewport = new EventTarget();
    Object.assign(viewport, { width: 390, height: 700, offsetTop: 0, offsetLeft: 0 });
    const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    try {
      const wrapper = await open();
      viewport.height = 350;
      viewport.offsetTop = 40;
      viewport.dispatchEvent(new Event('resize'));
      await flushPromises();
      expect(dialog().parentElement.style.height).toBe('350px');
      expect(dialog().parentElement.style.top).toBe('40px');
      wrapper.unmount();
    } finally {
      if (originalViewport) Object.defineProperty(window, 'visualViewport', originalViewport);
      else delete window.visualViewport;
    }
  });

  // Test Case 6: keeps close focusable during loading and restores the previous body styles
  it('keeps close focusable during loading and restores the previous body styles', async () => {
    const originalOverflow = document.body.style.overflow;
    const originalPadding = document.body.style.paddingRight;
    const originalPointerEvents = document.body.style.pointerEvents;
    const wrapper = await open(
      { description: undefined },
      '<p role="status">Restoring session…</p>'
    );
    expect(document.activeElement).toBe(document.querySelector('[data-testid="app-close"]'));
    expect(dialog().getAttribute('aria-describedby')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');
    await wrapper.setProps({ visible: false });
    // The parent drawer resumes its lock at this tick, before any later microtask.
    expect(document.body.style.overflow).toBe(originalOverflow);
    expect(document.body.style.paddingRight).toBe(originalPadding);
    expect(document.body.style.pointerEvents).toBe(originalPointerEvents);
    await wrapper.setProps({ visible: true });
    await flushPromises();
    expect(document.body.style.overflow).toBe('hidden');
    await wrapper.setProps({ visible: false });
    expect(document.body.style.overflow).toBe(originalOverflow);
    expect(document.body.style.paddingRight).toBe(originalPadding);
    expect(document.body.style.pointerEvents).toBe(originalPointerEvents);
  });
});
