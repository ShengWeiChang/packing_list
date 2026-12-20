<!--
================================================================================
File: source/components/AppIcon.vue
Description: Centralized semantic icon wrapper for the application's UI icons.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-10-24
================================================================================
-->

<template>
  <component
    :is="iconComponent"
    :class="iconClass"
    :aria-hidden="isDecorative ? 'true' : undefined"
    :aria-label="isDecorative ? undefined : label"
    :role="isDecorative ? undefined : 'img'"
    :focusable="'false'"
    :stroke-width="2"
    v-bind="forwardedAttrs"
  />
</template>

<script setup lang="ts">
// ------------------------------------------------------------------------------
// Imports
// ------------------------------------------------------------------------------

import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clipboard,
  ClipboardCheck,
  Copy,
  Ellipsis,
  FilePlus2,
  Files,
  Filter,
  Globe,
  Menu,
  Minus,
  Moon,
  Pencil,
  Plus,
  Redo2,
  Sun,
  Trash2,
  Undo2,
  UserRound,
  X,
} from '@lucide/vue';
import type { PropType } from 'vue';
import { computed, useAttrs } from 'vue';

// ------------------------------------------------------------------------------
// Constants
// ------------------------------------------------------------------------------

const icons = {
  account: UserRound,
  add: Plus,
  back: ArrowLeft,
  undo: Undo2,
  redo: Redo2,
  clipboard: Clipboard,
  clipboardCheck: ClipboardCheck,
  close: X,
  collapse: ChevronUp,
  confirm: Check,
  copy: Copy,
  decrease: Minus,
  delete: Trash2,
  edit: Pencil,
  more: Ellipsis,
  expand: ChevronDown,
  filter: Filter,
  language: Globe,
  menu: Menu,
  saveTemplate: FilePlus2,
  templateLibrary: Files,
  themeDark: Moon,
  themeLight: Sun,
};

const sizeClasses = {
  compact: 'size-3.5',
  inline: 'size-4',
  control: 'size-5',
  feature: 'size-8',
  navigation: 'size-6',
};

// ------------------------------------------------------------------------------
// Props
// ------------------------------------------------------------------------------

const props = defineProps({
  decorative: {
    type: Boolean,
    default: true,
  },
  label: {
    type: String,
    default: '',
  },
  name: {
    type: String as PropType<keyof typeof icons>,
    required: true,
    validator: (value: string) =>
      [
        'account',
        'add',
        'back',
        'clipboard',
        'clipboardCheck',
        'close',
        'collapse',
        'confirm',
        'copy',
        'decrease',
        'delete',
        'edit',
        'expand',
        'filter',
        'language',
        'menu',
        'more',
        'undo',
        'redo',
        'saveTemplate',
        'templateLibrary',
        'themeDark',
        'themeLight',
      ].includes(value),
  },
  size: {
    type: String as PropType<keyof typeof sizeClasses>,
    default: 'control',
    validator: (value: string) =>
      ['compact', 'inline', 'control', 'feature', 'navigation'].includes(value),
  },
});

// ------------------------------------------------------------------------------
// Attributes and computed values
// ------------------------------------------------------------------------------

const attrs = useAttrs();

const forwardedAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== 'class'))
);

const iconClass = computed(() => [sizeClasses[props.size], attrs.class]);
const iconComponent = computed(() => icons[props.name]);
const isDecorative = computed(() => props.decorative || props.label.trim().length === 0);
</script>
