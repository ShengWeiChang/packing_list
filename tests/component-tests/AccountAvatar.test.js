/*
File: tests/component-tests/AccountAvatar.test.js
Description: Account photo rendering, privacy policy and failed-source recovery.
License: MIT (SPDX: MIT)
Created: 2026-12-10
*/

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import AccountAvatar from '../../source/components/AccountAvatar.vue';

describe('AccountAvatar', () => {
  // Test Case 1: renders a fixed-size decorative profile without leaking the current URL as referrer
  it('renders a fixed-size decorative profile without leaking the current URL as referrer', () => {
    const wrapper = mount(AccountAvatar, {
      props: { photoUrl: 'https://profiles.example/photo.png', size: 'profile' },
    });
    const image = wrapper.get('img');
    expect(image.attributes()).toMatchObject({
      src: 'https://profiles.example/photo.png',
      alt: '',
      referrerpolicy: 'no-referrer',
      width: '48',
      height: '48',
    });
    wrapper.unmount();
  });

  // Test Case 2: falls back for missing or unsupported image sources
  it('falls back for missing or unsupported image sources', async () => {
    const wrapper = mount(AccountAvatar);
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-avatar-fallback"]').exists()).toBe(true);
    await wrapper.setProps({ photoUrl: 'http://profiles.example/photo.png' });
    expect(wrapper.find('img').exists()).toBe(false);
    wrapper.unmount();
  });

  // Test Case 3: recovers from a failed image when a different profile photo arrives
  it('recovers from a failed image when a different profile photo arrives', async () => {
    const wrapper = mount(AccountAvatar, {
      props: { photoUrl: 'https://profiles.example/old.png' },
    });
    await wrapper.get('img').trigger('error');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-avatar-fallback"]').exists()).toBe(true);
    await wrapper.setProps({ photoUrl: 'https://profiles.example/new.png' });
    expect(wrapper.get('img').attributes('src')).toBe('https://profiles.example/new.png');
    wrapper.unmount();
  });
});
