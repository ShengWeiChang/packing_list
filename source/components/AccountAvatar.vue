<!--
File: source/components/AccountAvatar.vue
Description: Runtime account photo with fixed geometry and a resilient icon fallback.
License: MIT (SPDX: MIT)
Created: 2026-12-10
-->

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center"
    :class="size === 'profile' ? 'size-12' : 'size-6'"
    aria-hidden="true"
  >
    <!-- Set the policy before src so it applies to the first request. -->
    <img
      v-if="imageUrl && failedUrl !== imageUrl"
      referrerpolicy="no-referrer"
      :src="imageUrl"
      class="size-full rounded-full object-cover"
      :width="size === 'profile' ? 48 : 24"
      :height="size === 'profile' ? 48 : 24"
      alt=""
      data-testid="account-avatar-image"
      @error="failedUrl = imageUrl"
    />
    <AppIcon
      v-else
      class="text-secondary"
      name="account"
      :size="size === 'profile' ? 'feature' : 'control'"
      data-testid="account-avatar-fallback"
    />
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import AppIcon from './AppIcon.vue';

const props = withDefaults(
  defineProps<{ photoUrl?: string | null; size?: 'control' | 'profile' }>(),
  {
    photoUrl: '',
    size: 'control',
  }
);
const failedUrl = ref('');
const imageUrl = computed(() => {
  try {
    const url = new URL(props.photoUrl || '');
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
});
watch(imageUrl, () => {
  failedUrl.value = '';
});
</script>
