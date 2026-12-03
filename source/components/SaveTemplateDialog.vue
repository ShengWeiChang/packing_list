<!--
================================================================================
File: source/components/SaveTemplateDialog.vue
Description: Dialog for naming a checklist template before saving its snapshot.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-10-13
================================================================================
-->

<template>
  <div
    v-if="visible"
    class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm"
    :style="viewportStyle"
    role="presentation"
    @click.self="close"
  >
    <form
      ref="dialogRef"
      class="mx-4 w-full max-w-sm overflow-y-auto rounded-xl bg-bg-primary p-6 shadow-xl"
      style="max-height: calc(100% - 2rem)"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-labelledby="save-template-title"
      @submit.prevent="save"
    >
      <h2
        id="save-template-title"
        class="text-lg font-semibold text-primary"
      >
        {{ $t('template.saveAsTemplate') }}
      </h2>
      <p class="mt-4 block text-sm font-medium text-secondary">
        {{ $t('template.templateName') }}
      </p>
      <input
        ref="nameInput"
        v-model="name"
        :disabled="saving"
        class="mt-1 w-full rounded-lg border border-border-color-light bg-bg-primary px-3 py-2 text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus"
        maxlength="100"
        type="text"
        :aria-label="$t('template.templateName')"
        data-testid="save-template-name"
      />
      <p
        v-if="showError"
        class="mt-2 text-sm text-danger-text"
      >
        {{ $t('template.nameRequired') }}
      </p>
      <p
        v-if="saveError"
        class="mt-2 text-sm text-danger-text"
        role="alert"
      >
        {{
          $t(
            errorCode === 'conflict' || errorCode === 'quota' || errorCode === 'lock-unavailable'
              ? `storage.${errorCode}`
              : 'common.saveFailed'
          )
        }}
      </p>
      <div class="mt-6 flex justify-end gap-2">
        <button
          class="rounded-lg px-4 py-2 text-sm text-secondary hover:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus"
          type="button"
          :disabled="saving"
          @click="close"
        >
          {{ $t('common.cancel') }}
        </button>
        <button
          class="rounded-lg bg-theme-primary px-4 py-2 text-sm text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus"
          data-testid="save-template-confirm"
          type="submit"
          :disabled="saving"
        >
          {{ $t('common.save') }}
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
// ------------------------------------------------------------------------------
// Imports
// ------------------------------------------------------------------------------

import type { PropType } from 'vue';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { useVisualViewport } from '../composables/useVisualViewport';

// ------------------------------------------------------------------------------
// Props & Emits
// ------------------------------------------------------------------------------

const props = defineProps({
  initialName: { type: String, default: '' },
  visible: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  saveError: { type: Boolean, default: false },
  errorCode: { type: String as PropType<string | null>, default: null },
});
const viewportStyle = useVisualViewport();

const emit = defineEmits<{ close: []; save: [name: string] }>();

// ------------------------------------------------------------------------------
// State
// ------------------------------------------------------------------------------

const name = ref('');
const nameInput = ref<HTMLInputElement | null>(null);
const showError = ref(false);
const dialogRef = ref<HTMLElement | null>(null);
const previouslyFocusedElement = ref<HTMLElement | SVGElement | null>(null);

// ------------------------------------------------------------------------------
// Functions
// ------------------------------------------------------------------------------

/**
 * Validate and emit the requested template name.
 */
function save() {
  if (props.saving) return;
  if (!name.value.trim()) {
    showError.value = true;
    return;
  }
  emit('save', name.value.trim());
}

/** Close only when no save is in flight. */
function close() {
  if (!props.saving) emit('close');
}

/**
 * Handle Escape and keep Tab focus inside the visible modal.
 * @param {KeyboardEvent} event - Document keyboard event
 */
function handleDialogKeydown(event: KeyboardEvent) {
  if (!props.visible) return;
  if (event.key === 'Escape') {
    close();
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = dialogRef.value?.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  if (!focusable?.length) {
    event.preventDefault();
    dialogRef.value?.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last!.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first!.focus();
  }
}

// ------------------------------------------------------------------------------
// Watchers
// ------------------------------------------------------------------------------

watch(
  () => props.visible,
  async (visible) => {
    if (visible) {
      previouslyFocusedElement.value = document.activeElement as HTMLElement | SVGElement | null;
      name.value = props.initialName;
      showError.value = false;
      await nextTick();
      nameInput.value?.focus();
      nameInput.value?.select();
    } else {
      await nextTick();
      previouslyFocusedElement.value?.focus();
    }
  },
  { immediate: true }
);

// ------------------------------------------------------------------------------
// Lifecycle Hooks
// ------------------------------------------------------------------------------

onMounted(() => document.addEventListener('keydown', handleDialogKeydown));
onUnmounted(() => document.removeEventListener('keydown', handleDialogKeydown));
</script>
