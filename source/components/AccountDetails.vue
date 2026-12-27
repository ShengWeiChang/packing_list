<script lang="ts">
import { type Draft, draftKey, retained } from '../services/accountDrafts';

/** Check for unresolved detail input in any account in this tab. */
export function hasDetailDraft() {
  return retained.size > 0;
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

import type { CategoryDTO, ChecklistDTO, ItemDTO } from '../models/contracts';
import type { AccountChecklistSource } from '../services/accountChecklistRepository';
import type { AccountCommand } from '../services/accountRecovery';
import Checklist from './Checklist.vue';
import type { EditKind } from './componentContracts';

const props = defineProps<{
  checklist: ChecklistDTO;
  source: AccountChecklistSource;
  summaryIncomplete?: boolean;
  storageWarningVisible?: boolean;
  noticeTarget?: string;
  accountNameDraft?: string;
  accountNamePending?: boolean;
  saveName?: (row: ChecklistDTO) => Promise<ChecklistDTO | null>;
}>();
const emit = defineEmits<{
  dirty: [value: boolean];
  'name-input': [id: string, name: string];
  'cancel-name': [];
}>();
// App keys this component by the active account and checklist.
const {
  source,
  checklist: { id: listId },
} = props;
const scope = draftKey(source.selectionKey, listId);
const drafts = retained.get(scope) ?? reactive(new Map<string, Draft>());
const categories = ref<CategoryDTO[]>([]);
const items = ref<ItemDTO[]>([]);
const complete = ref(false);
const failed = ref(false);
// Local dispatch resolves before the SDK listener runs. Bridge this gap for
// relative edits only. A display echo never confirms or clears a receipt.
const optimistic = reactive(new Map<string, string>());
const categoryLimit = 20;
const itemLimit = 25;
const groups = computed(() =>
  categories.value.map((category) => ({
    category,
    rows: items.value.filter((row) => row.categoryId === category.id),
  }))
);
const orphans = computed(() =>
  items.value.filter((row) => !categories.value.some((category) => category.id === row.categoryId))
);
// A partial snapshot may temporarily remove an editor. Expose only this
// account/list's displaced input until the matching row becomes available.
const displaced = computed(() => {
  if (!drafts.size) return [];
  const visible = new Set(['startDate', 'endDate', 'new:', 'name']);
  for (const { category, rows } of groups.value) {
    visible.add('category:' + category.id);
    visible.add('new:' + category.id);
    for (const row of rows) {
      visible.add('item:' + row.id);
      visible.add('quantity:' + row.id);
      visible.add('status:' + row.id);
    }
  }
  return [...drafts].filter(([key]) => !visible.has(key));
});
let active = true;
let stop: (() => void) | undefined;
let readerGeneration = 0;

/** Restart only this checklist's details, leaving drafts and receipts intact. */
function readDetails() {
  const generation = ++readerGeneration;
  stop?.();
  stop = undefined;
  failed.value = false;
  complete.value = false;
  const current = () => active && readerGeneration === generation;
  let lastItems: ItemDTO[] | undefined;
  try {
    stop = source.subscribeDetails?.(
      listId,
      (snapshot) => {
        if (!current()) return;
        if (snapshot.complete) failed.value = false;
        categories.value = snapshot.categories;
        items.value = snapshot.items;
        complete.value = snapshot.complete;
        if (snapshot.items === lastItems) return;
        lastItems = snapshot.items;
        for (const row of snapshot.items) {
          const values = {
            quantity: String(row.quantity),
            status: row.isPacked ? 'packed' : row.isPending ? 'pending' : 'unpacked',
          };
          for (const [field, value] of Object.entries(values)) {
            const key = field + ':' + row.id;
            if (snapshot.itemsConfirmed || optimistic.get(key) === value) optimistic.delete(key);
          }
        }
      },
      () => {
        if (current()) failed.value = true;
      }
    );
  } catch {
    failed.value = true;
  }
}
onMounted(readDetails);
onBeforeUnmount(() => {
  active = false;
  stop?.();
});
watch(
  () => drafts.size > 0,
  (dirty) => {
    if (dirty) retained.set(scope, drafts);
    else retained.delete(scope);
    emit('dirty', dirty);
  },
  { immediate: true, flush: 'sync' }
);

const errors = computed(
  () => new Set(Array.from(drafts.values(), (draft) => draft.error).filter(Boolean))
);
const visibleErrors = computed(() =>
  [...errors.value].filter((error) => error !== 'storageFailed' || !props.storageWarningVisible)
);
const saving = computed(() => Array.from(drafts.values()).some((draft) => draft.saving));
/** Transfer one version of the edited fields to durable recovery. */
async function save(
  keys: string[],
  command: Omit<AccountCommand, 'listId' | 'create'>,
  create = false
) {
  const submitted = keys.map((key) => ({ key, draft: drafts.get(key) }));
  for (const { draft } of submitted)
    if (draft) {
      draft.saving = true;
      draft.error = undefined;
    }
  try {
    if (!source.write || !active) throw new Error('Account unavailable');
    await source.write({
      ...command,
      label:
        command.kind === 'item'
          ? items.value.find((row) => row.id === command.id)?.name
          : categories.value.find((row) => row.id === command.id)?.name,
      listId,
      create,
    });
    // A local dispatch never clears later edits, even if the text is identical.
    for (const { key, draft } of submitted) if (drafts.get(key) === draft) drafts.delete(key);
    if (!drafts.size && retained.get(scope) === drafts) retained.delete(scope);
    return true;
  } catch {
    for (const { key, draft } of submitted)
      if (draft) {
        if (drafts.get(key) === draft) optimistic.delete(key);
        draft.saving = false;
        draft.error = 'storageFailed';
      }
    return false;
  }
}
const editorVersion = ref(0);
const fullGroups = computed(() => groups.value.filter((group) => group.rows.length >= itemLimit));
const fullCategoryIds = computed(() => fullGroups.value.map((group) => group.category.id));
const nextOrder = (rows: { order: number }[]) =>
  rows.reduce((next, row) => Math.max(next, row.order + 1), 0);

/** Allocate the document ID when opening a local blank row. */
function begin(categoryId?: string) {
  const key = 'new:' + (categoryId ?? '');
  if (drafts.has(key)) return;
  if (categoryId) {
    if (
      !categories.value.some((row) => row.id === categoryId) ||
      fullCategoryIds.value.includes(categoryId)
    )
      return;
  } else if (categories.value.length >= categoryLimit) return;
  drafts.set(key, { value: '', newId: source.allocateId() });
}
const newCategory = computed(() => {
  const id = drafts.get('new:')?.newId;
  return id ? { id, name: '', checklistId: listId, order: nextOrder(categories.value) } : undefined;
});
const newItems = computed(() => {
  const pending: ItemDTO[] = [];
  for (const { category, rows } of groups.value) {
    const id = drafts.get('new:' + category.id)?.newId;
    if (id)
      pending.push({
        id,
        categoryId: category.id,
        name: '',
        quantity: 1,
        isPacked: false,
        isPending: false,
        checklistId: listId,
        order: nextOrder(rows),
      });
  }
  return pending;
});
const newItemsByCategory = computed(() =>
  Object.fromEntries(newItems.value.map((row) => [row.categoryId!, row.id]))
);
const displayCategories = computed(() => {
  const temp = newCategory.value;
  return temp && !categories.value.some((row) => row.id === temp.id)
    ? [...categories.value, temp]
    : categories.value;
});
const displayItems = computed(() => {
  const rows = items.value.map((row) => {
    const status = drafts.get('status:' + row.id)?.value ?? optimistic.get('status:' + row.id);
    return {
      ...row,
      quantity: Number(
        drafts.get('quantity:' + row.id)?.value ??
          optimistic.get('quantity:' + row.id) ??
          row.quantity
      ),
      isPacked: status ? status === 'packed' : row.isPacked,
      isPending: status ? status === 'pending' : row.isPending,
    };
  });
  for (const temp of newItems.value) if (!rows.some((row) => row.id === temp.id)) rows.push(temp);
  return rows;
});
/** Find the local field or unsaved row for a shared editor. */
function keyFor(kind: EditKind, id: string, field: string) {
  if (kind === 'checklist') return field;
  if (kind === 'category' && id === newCategory.value?.id) return 'new:';
  if (kind === 'item') {
    const temp = newItems.value.find((row) => row.id === id);
    if (temp) return 'new:' + temp.categoryId;
  }
  return kind + ':' + id;
}
/** Restore a field after a snapshot or account transition. */
function readDraft(kind: EditKind, id: string, field: string) {
  return drafts.get(keyFor(kind, id, field))?.value;
}
/** Protect raw input before validation or dispatch. */
function draftInput(kind: EditKind, id: string, field: string, value: string) {
  if (!active) return;
  if (kind === 'checklist' && field === 'name' && props.saveName) {
    emit('name-input', id, value);
    return;
  }
  const key = keyFor(kind, id, field);
  drafts.set(key, { value, newId: drafts.get(key)?.newId });
}
/** Release the editor the user closed. */
function cancel(kind: EditKind, id: string) {
  if (!active) return;
  if (kind === 'checklist') {
    emit('cancel-name');
    drafts.delete('startDate');
    drafts.delete('endDate');
  }
  drafts.delete(keyFor(kind, id, 'name'));
}
/** Dismiss failed or displaced drafts while keeping other editors. */
function discardFailed() {
  for (const [key, draft] of drafts)
    if (draft.error || displaced.value.some(([missing]) => missing === key)) drafts.delete(key);
  editorVersion.value++;
}
/** Save all changed header fields together, leaving untouched fields alone. */
async function saveHeader(row: ChecklistDTO, previous: ChecklistDTO) {
  const keys = (['startDate', 'endDate'] as const).filter((key) => row[key] !== previous[key]);
  if (keys.length) {
    const start = String(keys.includes('startDate') ? row.startDate : props.checklist.startDate);
    const end = String(keys.includes('endDate') ? row.endDate : props.checklist.endDate);
    if (!start || !end || start > end) {
      for (const key of keys) drafts.set(key, { value: String(row[key]), error: 'invalidDetails' });
      return null;
    }
    const fields = Object.fromEntries(keys.map((key) => [key, row[key]]));
    if (row.name !== previous.name) fields.name = row.name;
    if (!(await save(['startDate', 'endDate', 'name'], { kind: 'root', id: listId, fields })))
      return null;
  } else {
    drafts.delete('startDate');
    drafts.delete('endDate');
    if (active && row.name !== previous.name && props.saveName) return props.saveName(row);
  }
  if (!active) return null;

  emit('cancel-name');
  return row;
}
/** Recheck visible capacity before sending a creation or rename. */
async function saveRow<T extends ItemDTO | CategoryDTO>(kind: 'category' | 'item', row: T) {
  const key = keyFor(kind, row.id, 'name');
  const create = key.startsWith('new:');
  const fields: AccountCommand['fields'] = { name: row.name };
  if (create) {
    const parent = 'categoryId' in row ? row.categoryId : null;
    const rows = parent
      ? groups.value.find((group) => group.category.id === parent)?.rows
      : categories.value;
    if (!rows || rows.length >= (parent ? itemLimit : categoryLimit)) return null;
    fields.order = nextOrder(rows);
    if (parent) Object.assign(fields, { categoryId: parent, quantity: 1, status: 'unpacked' });
  }
  return (await save([key], { kind, id: row.id, fields }, create)) ? row : null;
}
const saveCategory = (row: CategoryDTO) => saveRow('category', row);
const saveItem = (row: ItemDTO) => saveRow('item', row);
/** Translate the shared item controls into field-level patches. */
async function updateItem(row: ItemDTO, previous?: ItemDTO) {
  const before = previous ?? displayItems.value.find((item) => item.id === row.id);
  if (!before || !active || newItems.value.some((temp) => temp.id === row.id)) return null;
  const fields: AccountCommand['fields'] = {};
  if (before.quantity !== row.quantity) fields.quantity = row.quantity;
  if (before.isPacked !== row.isPacked || before.isPending !== row.isPending)
    fields.status = row.isPacked ? 'packed' : row.isPending ? 'pending' : 'unpacked';
  const keys = Object.entries(fields).map(([field, value]) => {
    const key = field + ':' + row.id;
    drafts.set(key, { value: String(value) });
    optimistic.set(key, String(value));
    return key;
  });
  if (!keys.length) return row;
  return (await save(keys, { kind: 'item', id: row.id, fields })) ? row : null;
}
</script>
<template>
  <div data-testid="account-details">
    <p
      v-for="row in orphans"
      :key="row.id"
      class="break-words"
    >
      {{ row.name }} × {{ row.quantity }}
    </p>
    <div
      v-if="displaced.length"
      role="alert"
      data-testid="account-displaced"
    >
      <p>{{ $t('storage.displacedDraft') }}</p>
      <p
        v-for="[key, draft] in displaced"
        :key="key"
        class="whitespace-pre-wrap break-words"
      >
        {{
          key.startsWith('status:')
            ? $t(draft.value === 'pending' ? 'item.pending' : 'account.' + draft.value)
            : draft.value
        }}
      </p>
    </div>

    <p
      v-for="group in fullGroups"
      :key="group.category.id"
      role="status"
    >
      {{ group.category.name }} · {{ $t('account.itemLimit') }}
    </p>
    <Checklist
      :key="editorVersion"
      account-mode
      :checklist="checklist"
      :categories="displayCategories"
      :items="displayItems"
      :account-name-draft="accountNameDraft"
      :account-name-pending="accountNamePending"
      :partial="summaryIncomplete || !complete || Boolean(orphans.length) || failed"
      :newly-created-category-id="newCategory?.id"
      :new-items-by-category="newItemsByCategory"
      :category-limit-reached="categories.length >= categoryLimit || Boolean(newCategory)"
      :full-category-ids="fullCategoryIds"
      :draft-input="draftInput"
      :read-draft="readDraft"
      :edit-cancelled="cancel"
      :save-checklist-edit="saveHeader"
      :save-category-edit="saveCategory"
      :save-item-edit="saveItem"
      :update-item-action="updateItem"
      @create:category="begin()"
      @create:item="begin"
      @update:item="updateItem"
    />
    <p
      v-if="categories.length >= categoryLimit"
      role="status"
    >
      {{ $t('account.categoryLimit') }}
    </p>
    <Teleport
      :to="noticeTarget || 'body'"
      :disabled="!noticeTarget"
    >
      <p
        v-if="failed"
        role="alert"
      >
        {{ $t('account.checklistsReadFailed') }}
        <button
          type="button"
          class="touch-target underline"
          data-testid="account-details-retry"
          @click="readDetails"
        >
          {{ $t('storage.retry') }}
        </button>
      </p>
      <p
        v-if="!summaryIncomplete && (!complete || orphans.length || failed)"
        role="status"
        class="text-sm text-secondary"
      >
        {{ $t('account.incomplete') }}
      </p>
      <div v-if="errors.size || displaced.length">
        <p
          v-for="error in visibleErrors"
          :key="error"
          role="alert"
        >
          {{ $t('account.' + error) }}
        </p>
        <button
          type="button"
          :disabled="saving"
          @click="discardFailed"
        >
          {{ $t('account.discardInput') }}
        </button>
      </div>
    </Teleport>
  </div>
</template>
