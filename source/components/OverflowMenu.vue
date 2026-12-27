<!--
================================================================================
File: source/components/OverflowMenu.vue
Description: Overflow menu component - provides contextual actions for items,
             categories and checklists.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2025-09-19
================================================================================
-->

<template>
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
  <div
    ref="root"
    class="relative"
    :data-testid="`overflow-root-${props.menuType}-${props.itemId}`"
    @keydown.esc="handleRootEscape"
    @focusout="handleFocusOut"
  >
    <!-- Three-dot menu button or checkmark button when editing -->
    <button
      ref="buttonRef"
      type="button"
      :disabled="disabled"
      :class="buttonClass"
      :aria-label="props.isEditing && !inlineActions ? $t('common.save') : $t('common.moreOptions')"
      :aria-haspopup="inlineActions || isEditing ? undefined : 'true'"
      :aria-controls="inlineActions ? inlineControls : undefined"
      :aria-expanded="inlineActions ? inlineExpanded : isEditing ? undefined : showMenu"
      :data-inline-edit-confirm="isEditing && !inlineActions ? `${menuType}:${itemId}` : undefined"
      :data-testid="`overflow-trigger-${props.menuType}-${props.itemId}`"
      @pointerdown="preserveEditingFocus"
      @click.stop="handleTriggerClick"
      @focusout="$emit('focusout', $event)"
    >
      <!-- Checkmark icon when editing -->
      <AppIcon
        v-if="props.isEditing && !inlineActions"
        name="confirm"
        :size="triggerIconSize"
      />

      <!-- Three-dot menu icon when not editing -->
      <AppIcon
        v-else
        name="more"
        :size="triggerIconSize"
      />
    </button>

    <!-- Dropdown menu with edit and delete actions -->
    <Teleport :to="portalTarget">
      <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
      <div
        v-if="showMenu"
        ref="dropdownRef"
        :class="dropdownClass"
        :style="dropdownStyle"
        :data-testid="`overflow-dropdown-${props.menuType}-${props.itemId}`"
        @focusout="handleFocusOut"
        @keydown.esc.stop.prevent="dismissWithEscape"
      >
        <button
          class="flex w-full items-center px-3 py-2 text-base text-primary hover:bg-interactive-hover focus:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-interactive-focus md:text-sm"
          :data-testid="`overflow-action-edit-${props.menuType}-${props.itemId}`"
          @click="handleEdit"
        >
          <AppIcon
            class="mr-2"
            name="edit"
            size="inline"
          />
          {{ $t('common.edit') }}
        </button>

        <button
          v-if="!editOnly && props.menuType !== 'template'"
          class="flex w-full items-center px-3 py-2 text-base text-primary hover:bg-interactive-hover focus:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-interactive-focus md:text-sm"
          :data-testid="`overflow-action-copy-${props.menuType}-${props.itemId}`"
          @click="handleCopy"
        >
          <AppIcon
            class="mr-2"
            name="copy"
            size="inline"
          />
          {{ $t('common.copy') }}
        </button>

        <!-- Save as Template (checklist only) -->
        <button
          v-if="!editOnly && props.menuType === 'checklist'"
          class="flex w-full items-center px-3 py-2 text-base text-primary hover:bg-interactive-hover focus:bg-interactive-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-interactive-focus md:text-sm"
          :data-testid="`overflow-action-save-template-${props.menuType}-${props.itemId}`"
          @click="handleSaveAsTemplate"
        >
          <AppIcon
            class="mr-2"
            name="saveTemplate"
            size="inline"
          />
          {{ $t('template.saveAsTemplate') }}
        </button>

        <button
          v-if="!editOnly"
          class="flex w-full items-center px-3 py-2 text-base text-danger-text hover:bg-danger-bg focus:bg-danger-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-danger-focus md:text-sm"
          :data-testid="`overflow-action-delete-${props.menuType}-${props.itemId}`"
          @click="handleDelete"
        >
          <AppIcon
            class="mr-2"
            name="delete"
            size="inline"
          />
          {{ $t('common.delete') }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
// ------------------------------------------------------------------------------
// Imports
// ------------------------------------------------------------------------------

import type { PropType } from 'vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';

import { positionDropdownWithinViewport } from '../utils/positioning';
import AppIcon from './AppIcon.vue';

// ------------------------------------------------------------------------------
// Props & Emits
// ------------------------------------------------------------------------------

// Props
const props = defineProps({
  editOnly: Boolean,
  disabled: { type: Boolean, default: false },
  inlineActions: { type: Boolean, default: false },
  inlineExpanded: { type: Boolean, default: false },
  inlineControls: { type: String, default: undefined },
  focusTriggerOnOpen: { type: Boolean, default: false },
  touchMinimal: { type: Boolean, default: false },
  successSurface: { type: Boolean, default: false },
  itemId: {
    type: String,
    required: true,
  },
  menuType: {
    type: String,
    required: true,
    validator: (value: string) => ['item', 'category', 'checklist', 'template'].includes(value),
  },
  alignment: {
    type: String,
    default: 'left',
    validator: (value: string) => ['left', 'right'].includes(value),
  },
  forceVisible: {
    type: Boolean,
    default: false,
  },
  useGroupHover: {
    type: Boolean,
    default: true,
  },
  isEditing: {
    type: Boolean,
    default: false,
  },
  triggerIconSize: {
    type: String as PropType<'compact' | 'inline' | 'control' | 'feature' | 'navigation' | null>,
    default: null,
    validator: (value: string) =>
      value === null || ['compact', 'inline', 'control', 'feature', 'navigation'].includes(value),
  },
  transparentTrigger: {
    type: Boolean,
    default: false,
  },
  triggerFrameSize: {
    type: String,
    default: 'standard',
    validator: (value: string) => ['standard', 'spacious'].includes(value),
  },
});

// Emits
const emit = defineEmits<{
  'toggle-inline': [];
  edit: [];
  copy: [];
  'save-as-template': [];
  delete: [];
  'confirm-edit': [];
  focusout: [event: FocusEvent];
}>();

// ------------------------------------------------------------------------------
// States
// ------------------------------------------------------------------------------

// Menu state
const showMenu = ref(false);
const dropdownStyle = ref({});
const dropdownRef = ref<HTMLElement | null>(null);
const buttonRef = ref<HTMLButtonElement | null>(null);
const root = ref<HTMLElement | null>(null);

// ------------------------------------------------------------------------------
// Computed
// ------------------------------------------------------------------------------

// Button visibility based on props and menu state
const buttonClass = computed(() => {
  const frameSizeClass =
    props.triggerFrameSize === 'spacious' ? 'size-9 md:size-8' : 'size-9 md:size-6';
  const minimalSurface = props.menuType === 'item' || props.menuType === 'category';
  const feedbackClass = props.touchMinimal
    ? ''
    : props.successSurface
      ? 'hover:bg-success-state-control-hover'
      : 'hover:bg-control-hover';
  const baseClass = `touch-target ${frameSizeClass} flex items-center justify-center rounded-lg transition-colors duration-200 ${feedbackClass} focus:outline-none focus-visible:ring-2 focus-visible:ring-interactive-focus focus-visible:ring-offset-1`;
  const surfaceClass = minimalSurface
    ? 'bg-transparent'
    : props.inlineExpanded || (props.touchMinimal && showMenu.value)
      ? 'bg-interactive-hover'
      : props.transparentTrigger || props.touchMinimal
        ? 'bg-transparent'
        : 'bg-control-bg';

  // Green checkmark style when editing
  if (props.isEditing && !props.inlineActions) {
    return `${baseClass} ${surfaceClass} opacity-100 text-success-state-text hover:text-success-state-text-dark`;
  }

  // Gray three-dot style when not editing
  const normalClass = `${baseClass} ${surfaceClass} text-secondary hover:text-primary`;

  // Show the button when menu is open or forceVisible is true
  if (props.inlineActions || showMenu.value || props.forceVisible) {
    return `${normalClass} opacity-100`;
  }

  // If using group-hover behavior (default), show on ancestor hover
  if (props.useGroupHover) {
    return `${normalClass} md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 md:focus-visible:opacity-100`;
  }

  // Otherwise keep hidden unless forced or open
  // Mobile: always visible, Desktop: only when forced
  // Also ensure visible when focused (keyboard navigation)
  return `${normalClass} opacity-100 md:opacity-0 focus-visible:opacity-100 md:focus-visible:opacity-100`;
});

const triggerIconSize = computed(
  () => props.triggerIconSize ?? (props.menuType === 'item' ? 'inline' : 'control')
);

// Keep drawer commands inside its focus/inert owner, outside transformed cards.
const portalTarget = ref<HTMLElement | string>('body');

// Dropdown styling
const dropdownClass = computed(
  () => `bg-bg-primary border border-border-color-light rounded-md shadow-lg z-50 w-auto max-w-xs`
);

// ------------------------------------------------------------------------------
// Functions
// ------------------------------------------------------------------------------

/** Keep the target in place until its confirmation click has been delivered. */
function preserveEditingFocus(event: PointerEvent) {
  if (event.button === 0 && props.isEditing && !props.inlineActions && props.menuType !== 'item') {
    event.preventDefault();
  }
}

/** A touch tap can use inline actions even on a hybrid device with a mouse. */
function handleTriggerClick(event: PointerEvent) {
  if (props.menuType === 'item' && (props.inlineActions || event.pointerType === 'touch')) {
    showMenu.value = false;
    window.dispatchEvent(
      new CustomEvent('overflow-menu-open', { detail: { id: props.itemId, type: props.menuType } })
    );
    emit('toggle-inline');
  } else if (props.isEditing) {
    handleConfirmEdit();
  } else {
    if (props.focusTriggerOnOpen && !showMenu.value) focusTrigger();
    toggleMenu(event.detail === 0);
  }
}

/** Return focus only when a caller explicitly dismisses with Escape. */
function focusTrigger() {
  buttonRef.value?.focus({ preventScroll: true });
}
defineExpose({ focusTrigger });

// ---------- Menu Positioning ----------

/**
 * Calculate and apply dropdown position to avoid viewport overflow
 */
function positionDropdown() {
  if (!showMenu.value || !buttonRef.value || !dropdownRef.value) return;
  const btnRect = buttonRef.value.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  dropdownRef.value.style.maxWidth = `${Math.max(1, viewportWidth - 16)}px`;
  const ddRect = dropdownRef.value.getBoundingClientRect();
  const borders = dropdownRef.value.offsetHeight - dropdownRef.value.clientHeight;
  const actionHeights = Array.from(
    dropdownRef.value.querySelectorAll('button'),
    (button) => button.getBoundingClientRect().height
  );
  const minVisibleHeight = Math.max(0, ...actionHeights) + borders;
  dropdownStyle.value = positionDropdownWithinViewport(
    btnRect,
    { width: ddRect.width, height: dropdownRef.value.scrollHeight + borders },
    {
      left: viewport?.offsetLeft ?? 0,
      top: viewport?.offsetTop ?? 0,
      width: viewportWidth,
      height: viewport?.height ?? window.innerHeight,
    },
    minVisibleHeight
  );
}

/** Dismiss a keyboard-opened menu and return to its trigger. */
function dismissWithEscape() {
  showMenu.value = false;
  focusTrigger();
}

/** Let a closed menu pass Escape to its containing item or drawer. */
function handleRootEscape(event: KeyboardEvent) {
  if (!showMenu.value) return;
  event.stopPropagation();
  event.preventDefault();
  dismissWithEscape();
}

// ---------- Menu Actions ----------

/**
 * Toggle the overflow menu visibility and dispatch custom event
 */
function toggleMenu(focusFirst = false) {
  const willOpen = !showMenu.value;
  showMenu.value = willOpen;

  if (willOpen) {
    // First position dropdown off-screen to measure, then position correctly
    dropdownStyle.value = { position: 'fixed', left: '-9999px', top: '-9999px', zIndex: 9999 };

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        positionDropdown();
        if (showMenu.value && focusFirst)
          dropdownRef.value?.querySelector<HTMLButtonElement>('button')?.focus();
      });
    });

    const payload = { id: props.itemId, type: props.menuType };
    try {
      window.dispatchEvent(new CustomEvent('overflow-menu-open', { detail: payload }));
    } catch {
      // Fallback for older browsers that don't support CustomEvent constructor
      const ev = document.createEvent('CustomEvent');
      ev.initCustomEvent('overflow-menu-open', true, true, payload);
      window.dispatchEvent(ev);
    }
  }
}

/**
 * Emit edit event and close the menu
 */
function handleEdit() {
  showMenu.value = false;
  emit('edit');
}

/**
 * Emit copy event and close the menu
 */
function handleCopy() {
  showMenu.value = false;
  emit('copy');
}

/**
 * Emit save-as-template event and close the menu
 */
function handleSaveAsTemplate() {
  showMenu.value = false;
  emit('save-as-template');
}

/**
 * Emit delete event and close the menu
 */
function handleDelete() {
  showMenu.value = false;
  emit('delete');
}

/**
 * Emit confirm-edit event when checkmark is clicked
 */
function handleConfirmEdit() {
  emit('confirm-edit');
}

// ---------- Event Handlers ----------

/**
 * Close menu when focus leaves the component
 * @param {FocusEvent} event - The focus event
 */
function handleFocusOut(event: FocusEvent) {
  // Check if the new focus target is still within this component
  // event.relatedTarget is the element receiving focus
  const newFocus = event.relatedTarget;
  const isFocusInside =
    (root.value && root.value.contains(newFocus as Node | null)) ||
    (dropdownRef.value && dropdownRef.value.contains(newFocus as Node | null));

  if (!isFocusInside) {
    showMenu.value = false;
  }
}

/**
 * Close menu when user clicks outside the dropdown
 * @param {Event} event - The click event
 */
function closeMenu(event: MouseEvent) {
  const target = event.target;
  const clickedInsideRoot = root.value && root.value.contains(target as Node | null);
  const clickedInsideDropdown =
    dropdownRef.value && dropdownRef.value.contains(target as Node | null);

  if (!clickedInsideRoot && !clickedInsideDropdown) {
    showMenu.value = false;
  }
}

/**
 * Close menu when user scrolls the page
 */
function closeMenuOnScroll(event: Event) {
  if (event.target instanceof Node && dropdownRef.value?.contains(event.target)) return;
  showMenu.value = false;
}

/**
 * Close this menu when another overflow menu opens
 * @param {CustomEvent} event - The custom event with menu details
 */
function closeWhenOtherOpens(event: Event) {
  const detail = (event as CustomEvent<{ id?: string }>).detail || {};
  const otherId = detail.id;

  if (otherId && otherId !== props.itemId) {
    showMenu.value = false;
  }
}

// ------------------------------------------------------------------------------
// Lifecycle Hooks
// ------------------------------------------------------------------------------

// Set up event listeners
onMounted(() => {
  portalTarget.value = root.value?.closest<HTMLElement>('[aria-modal="true"]') ?? 'body';
  document.addEventListener('click', closeMenu);
  window.addEventListener('scroll', closeMenuOnScroll, true);
  window.addEventListener('overflow-menu-open', closeWhenOtherOpens);
  window.addEventListener('resize', positionDropdown);
  window.visualViewport?.addEventListener('resize', positionDropdown);
});

// Clean up event listeners
onUnmounted(() => {
  document.removeEventListener('click', closeMenu);
  window.removeEventListener('scroll', closeMenuOnScroll, true);
  window.removeEventListener('overflow-menu-open', closeWhenOtherOpens);
  window.removeEventListener('resize', positionDropdown);
  window.visualViewport?.removeEventListener('resize', positionDropdown);
});
</script>

<style scoped>
@media (any-pointer: coarse), (hover: none), (max-width: 767px) {
  [data-testid^='overflow-dropdown-'] > button {
    min-height: 44px;
    font-size: 1rem;
  }
}
</style>
