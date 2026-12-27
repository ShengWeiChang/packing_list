<template>
  <span
    v-if="pending"
    hidden
    data-testid="account-pending-write"
  />
  <p
    v-else-if="confirmed && !receipts.length && !detached.length"
    class="sr-only"
    data-testid="account-synced"
  >
    {{ $t('account.confirmed') }}
  </p>
  <section
    v-for="[key, draft] in detached"
    :key="key"
  >
    <p role="alert">{{ $t('storage.displacedDraft') }}</p>
    <p class="whitespace-pre-wrap break-words">
      {{ draft.label }} · {{ Object.values(draft.values).join(' · ') }}
    </p>
    <button
      type="button"
      class="touch-target underline"
      :disabled="busy"
      @click="corrections.delete(key)"
    >
      {{ $t('account.discardInput') }}
    </button>
  </section>
  <section
    v-for="entry in actionable"
    :key="entry.token"
    class="mt-3 rounded-lg border border-border-color-medium p-3 text-primary"
    data-testid="account-recovery"
  >
    <p role="alert">
      {{ $t(entry.state === 'rejected' ? 'account.rejectedInput' : 'account.unknownResult') }}
    </p>
    <p class="break-words">
      {{ rows.find((row) => row.id === entry.listId)?.name ?? entry.listId }}
      · {{ $t(nameKey[entry.kind]) }} · {{ entry.label || entry.fields.name || entry.id }}
    </p>
    <form
      class="mt-2 flex flex-wrap items-end gap-2"
      @input="edit(entry, $event)"
      @submit.prevent="resolve(entry, $event)"
    >
      <label
        v-if="entry.fields.name !== undefined"
        class="min-w-0"
        :for="entry.token + '-name'"
      >
        {{ $t(nameKey[entry.kind]) }}
        <input
          :id="entry.token + '-name'"
          name="name"
          class="block w-full rounded border border-border-color-medium bg-bg-primary p-2"
          data-testid="recovery-name"
          :value="corrections.get(keyOf(entry))?.values.name ?? entry.fields.name"
          :readonly="busy || entry.state !== 'rejected'"
          required
        />
      </label>
      <label
        v-if="entry.fields.quantity !== undefined"
        :for="entry.token + '-quantity'"
      >
        {{ $t('account.quantity') }}
        <input
          :id="entry.token + '-quantity'"
          name="quantity"
          class="block rounded border border-border-color-medium bg-bg-primary p-2"
          type="number"
          min="1"
          max="999"
          :value="corrections.get(keyOf(entry))?.values.quantity ?? entry.fields.quantity"
          :readonly="busy || entry.state !== 'rejected'"
          required
        />
      </label>
      <label
        v-for="key in dates.filter((field) => entry.fields[field] !== undefined)"
        :key="key"
        :for="entry.token + '-' + key"
      >
        {{ $t('checklist.' + key) }}
        <input
          :id="entry.token + '-' + key"
          :name="key"
          class="block rounded border border-border-color-medium bg-bg-primary p-2"
          type="date"
          :value="corrections.get(keyOf(entry))?.values[key] ?? entry.fields[key]"
          :readonly="busy || entry.state !== 'rejected'"
          required
        />
      </label>
      <span v-if="entry.fields.status">
        {{
          $t(entry.fields.status === 'pending' ? 'item.pending' : 'account.' + entry.fields.status)
        }}
      </span>
      <button
        v-if="entry.state === 'rejected'"
        class="touch-target underline"
        type="submit"
        data-testid="recovery-retry"
        :disabled="busy"
      >
        {{ $t('account.retryInput') }}
      </button>
      <button
        class="touch-target underline"
        type="button"
        data-testid="recovery-discard"
        :disabled="busy"
        @click="resolve(entry)"
      >
        {{ $t(entry.state === 'rejected' ? 'account.discardInput' : 'account.reviewedInput') }}
      </button>
    </form>
    <p
      v-if="failure === entry.token"
      role="alert"
    >
      {{ $t('common.saveFailed') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import type { ChecklistDTO } from '../models/contracts';
import type {
  AccountChecklistSource,
  AccountCommand,
  AccountReceipt,
} from '../services/accountChecklistRepository';
import { corrections } from '../services/accountDrafts';

const props = defineProps<{
  source: AccountChecklistSource;
  receipts: AccountReceipt[];
  rows: ChecklistDTO[];
  confirmed: boolean;
}>();
const nameKey = { root: 'checklist.name', category: 'category.name', item: 'item.name' };
const dates = ['startDate', 'endDate'] as const;
const pending = computed(() => props.receipts.some((entry) => entry.state === 'pending'));
const actionable = computed(() => props.receipts.filter((entry) => entry.state !== 'pending'));
// Never bind the editable correction directly to a fresh polling snapshot.
const owner = props.source.selectionKey;
const keyOf = (entry: AccountReceipt) =>
  JSON.stringify([owner, entry.token, Object.keys(entry.fields).sort()]);
const detached = computed(() =>
  Array.from(corrections).filter(
    ([key, draft]) =>
      draft.owner === owner && !actionable.value.some((entry) => keyOf(entry) === key)
  )
);
/** Retain corrections independently of other receipts and subscription refreshes. */
function edit(entry: AccountReceipt, event: Event) {
  const input = event.target as HTMLInputElement;
  const key = keyOf(entry);
  corrections.set(key, {
    owner,
    label: entry.label || entry.fields.name || entry.id,
    values: { ...corrections.get(key)?.values, [input.name]: input.value },
  });
}
const busy = ref(false);
const failure = ref('');

/** Only a rejected operation may be sent again. Unknown results require explicit reconciliation. */
async function resolve(entry: AccountReceipt, event?: Event) {
  if (busy.value || entry.state === 'pending') return;
  const key = keyOf(entry);
  const submitted = corrections.get(key);
  busy.value = true;
  failure.value = '';
  try {
    if (!event) {
      await props.source.discard?.(entry.token);
    } else if (entry.state === 'rejected') {
      const values = new FormData(event.currentTarget as HTMLFormElement);
      const fields: AccountCommand['fields'] = {};
      if (values.has('name')) fields.name = String(values.get('name')).trim();
      if (values.has('quantity')) fields.quantity = Number(values.get('quantity'));
      for (const key of dates) if (values.has(key)) fields[key] = String(values.get(key));
      if (fields.startDate || fields.endDate) {
        const current = props.rows.find((row) => row.id === entry.listId);
        const start = fields.startDate ?? current?.startDate;
        const end = fields.endDate ?? current?.endDate;
        if (typeof start === 'string' && typeof end === 'string' && start > end)
          throw new Error('Invalid date range');
      }
      await props.source.retry?.(entry.token, fields);
    }
    if (corrections.get(key) === submitted) corrections.delete(key);
  } catch {
    failure.value = entry.token;
  } finally {
    busy.value = false;
  }
}
</script>
