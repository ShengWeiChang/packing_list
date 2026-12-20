<!--
================================================================================
File: source/components/AppDialog.vue
Description: Theme-aware accessible modal built with Reka UI Dialog primitives.
License: MIT (SPDX: MIT)
Created: 2026-12-09
Presentation follows the MIT-licensed shadcn-vue Dialog pattern:
https://github.com/unovue/shadcn-vue/tree/dev/apps/v4/registry/new-york-v4/ui/dialog
================================================================================
-->

<template>
  <DialogRoot
    :open="visible"
    @update:open="onOpenChange"
  >
    <DialogPortal v-if="visible">
      <DialogOverlay
        class="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm"
        :style="viewportStyle"
      />
      <div
        v-if="visible"
        class="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4"
        :style="viewportStyle"
      >
        <DialogContent
          as-child
          @close-auto-focus="restoreFocus"
        >
          <section
            class="pointer-events-auto relative flex max-h-full w-full max-w-md flex-col rounded-xl border border-border-color-light bg-bg-primary text-primary shadow-xl focus:outline-none"
            :data-testid="`${testId}-dialog`"
            aria-modal="true"
            v-bind="descriptionAttributes"
          >
            <header class="shrink-0 px-6 pb-4 pt-6">
              <DialogTitle class="pr-10 text-xl font-semibold leading-tight">
                {{ title }}
              </DialogTitle>
              <DialogDescription
                v-if="description"
                class="mt-3 text-sm leading-relaxed text-secondary"
              >
                {{ description }}
              </DialogDescription>
            </header>
            <div class="min-h-0 overflow-y-auto overscroll-contain px-6 pb-6">
              <slot />
            </div>
            <DialogClose as-child>
              <button
                class="absolute right-3 top-3 flex size-11 items-center justify-center rounded-lg text-secondary hover:bg-interactive-hover hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus"
                type="button"
                :aria-label="closeLabel"
                :data-testid="`${testId}-close`"
              >
                <AppIcon name="close" />
              </button>
            </DialogClose>
          </section>
        </DialogContent>
      </div>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { computed, nextTick } from 'vue';

import { useVisualViewport } from '../composables/useVisualViewport';
import AppIcon from './AppIcon.vue';

const props = withDefaults(
  defineProps<{
    visible: boolean;
    title: string;
    description?: string;
    closeLabel: string;
    returnFocus?: HTMLElement | null;
    testId?: string;
  }>(),
  { description: undefined, returnFocus: null, testId: 'app' }
);
const emit = defineEmits<{ close: [] }>();
const viewportStyle = useVisualViewport();
const descriptionAttributes = computed(() =>
  props.description ? {} : { 'aria-describedby': undefined }
);

const onOpenChange = (open: boolean) => {
  if (!open) emit('close');
};

const restoreFocus = (event: Event) => {
  if (!props.returnFocus) return;
  event.preventDefault();
  const target = props.returnFocus;
  // App removes its background inert state during the same update cycle.
  void nextTick(() => {
    if (target.isConnected) target.focus();
  });
};
</script>
