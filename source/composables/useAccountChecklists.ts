import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue';

import type { ChecklistDTO } from '../models/contracts';
import type {
  AccountChecklistSource,
  AccountReceipt,
} from '../services/accountChecklistRepository';
import { corrections, retained } from '../services/accountDrafts';

interface ChecklistEdit {
  kind: 'create' | 'rename';
  id: string;
  name: string;
  order: number;
  state: 'editing' | 'pending' | 'rejected';
}

const CONNECTION_WAIT_MS = 8000;

/** Own the scoped checklist view for one account and retain only open edits across UID changes. */
export function useAccountChecklists(openSource: (uid: string) => Promise<AccountChecklistSource>) {
  const uid = ref<string | null>(null);
  const rows = shallowRef<ChecklistDTO[]>([]);
  const selectedId = ref<string | null>(null);
  const readState = ref<'loading' | 'waiting' | 'ready' | 'error'>('loading');
  const edits = reactive(new Map<string, ChecklistEdit>());
  const edit = computed(() => (uid.value ? edits.get(uid.value) : undefined));
  const selected = computed(() => rows.value.find((row) => row.id === selectedId.value));
  const awaitingCreatedId = ref<string | null>(null);
  const sourceRef = shallowRef<AccountChecklistSource>();
  const complete = ref(false);
  const receipts = shallowRef<AccountReceipt[]>([]);
  const recoveryFailed = ref(false);
  const hasEdits = computed(() => edits.size > 0 || retained.size > 0 || corrections.size > 0);
  let stopRecovery: (() => void) | undefined;
  let source: AccountChecklistSource | undefined;
  let stop: (() => void) | undefined;
  let waitTimer: ReturnType<typeof setTimeout> | undefined;
  let reader = 0;

  const stopReader = () => {
    reader++;
    stop?.();
    stop = undefined;
    stopRecovery?.();
    stopRecovery = undefined;
    complete.value = false;
    clearTimeout(waitTimer);
  };

  /** Replace the previous subscription and wait for authoritative data. */
  async function retryRead() {
    const owner = uid.value;
    if (!owner) return;
    stopReader();
    const attempt = reader;
    readState.value = 'loading';
    waitTimer = setTimeout(() => {
      if (attempt === reader) readState.value = 'waiting';
    }, CONNECTION_WAIT_MS);
    const fail = () => {
      if (attempt !== reader) return;
      stopReader();
      readState.value = 'error';
    };
    try {
      const current = source ?? (await openSource(owner));
      if (attempt !== reader) return;
      sourceRef.value = source = current;
      recoveryFailed.value = false;
      stopRecovery = current.subscribeRecovery?.(
        (items) => {
          if (attempt !== reader) return;
          receipts.value = items;
          if (
            items.some(
              (row) =>
                row.id === awaitingCreatedId.value && row.kind === 'root' && row.state !== 'pending'
            )
          )
            awaitingCreatedId.value = null;
        },
        () => {
          if (attempt === reader) recoveryFailed.value = true;
        }
      );
      stop = current.subscribe((confirmed, authoritative = true) => {
        if (attempt !== reader) return;
        complete.value = authoritative;
        if (!authoritative && !confirmed.length && !rows.value.length) return;
        clearTimeout(waitTimer);
        rows.value = confirmed;
        readState.value = 'ready';
        if (
          authoritative &&
          awaitingCreatedId.value &&
          !confirmed.some(({ id }) => id === awaitingCreatedId.value) &&
          receipts.value.some((r) => r.id === awaitingCreatedId.value && r.state === 'rejected')
        )
          awaitingCreatedId.value = null;
        if (awaitingCreatedId.value && confirmed.some(({ id }) => id === awaitingCreatedId.value)) {
          selectedId.value = awaitingCreatedId.value;
          awaitingCreatedId.value = null;
        }
        const preferred = edit.value?.kind === 'rename' ? edit.value.id : selectedId.value;
        selectedId.value =
          confirmed.find(({ id }) => id === preferred)?.id ??
          confirmed.find(({ id }) => id === readSelection(current.selectionKey))?.id ??
          confirmed.at(-1)?.id ??
          null;
      }, fail);
      if (attempt !== reader) {
        stop?.();
        stop = undefined;
      }
    } catch {
      fail();
    }
  }

  /** Retire the visible data before starting the next account reader. */
  function setAccount(nextUid: string | null) {
    if (uid.value === nextUid) return;
    stopReader();
    sourceRef.value = source = undefined;
    receipts.value = [];
    recoveryFailed.value = false;
    rows.value = [];
    selectedId.value = null;
    awaitingCreatedId.value = null;
    readState.value = 'loading';
    uid.value = nextUid;
    if (nextUid) void retryRead();
  }

  /** Select only a row confirmed in the current scope. */
  function select(id: string) {
    if (
      !source ||
      edit.value ||
      awaitingCreatedId.value ||
      !rows.value.some((row) => row.id === id)
    )
      return;
    selectedId.value = id;
  }

  /** Keep the current text in this account until the edit is resolved. */
  function editName(id: string, name: string) {
    const owner = uid.value;
    if (!owner || selectedId.value !== id || edit.value?.state === 'pending') return;
    edits.set(owner, { kind: 'rename', id, name, order: 0, state: 'editing' });
  }

  /** Drop an unsubmitted or rejected edit after explicit cancellation. */
  function discardEdit() {
    if (uid.value && edit.value?.state !== 'pending') edits.delete(uid.value);
  }

  /** Hand the draft to durable recovery, retaining the raw value on local failure. */
  async function submit(operation: ChecklistEdit, writeName = operation.name) {
    const owner = uid.value;
    const current = source;
    if (!owner || !current || edit.value?.state === 'pending') return false;
    const pending: ChecklistEdit = { ...operation, state: 'pending' };
    edits.set(owner, pending);
    try {
      if (pending.kind === 'create') {
        await current.create(pending.id, pending.name, pending.order);
      } else {
        await current.rename(pending.id, writeName);
      }
    } catch {
      edits.set(owner, { ...pending, state: 'rejected' });
      return false;
    }
    edits.delete(owner);
    if (uid.value !== owner || source !== current) return false;
    if (pending.kind === 'create') {
      if (rows.value.some(({ id }) => id === pending.id)) {
        selectedId.value = pending.id;
      } else {
        awaitingCreatedId.value = pending.id;
        writeSelection(current.selectionKey, pending.id);
      }
    }
    return true;
  }

  /** Allocate a stable ID for this attempt and retain it on rejection. */
  function create(name: string) {
    if (
      readState.value !== 'ready' ||
      !source ||
      awaitingCreatedId.value ||
      edit.value?.kind === 'rename'
    )
      return Promise.resolve(false);
    return submit(
      edit.value ?? {
        kind: 'create',
        id: source.allocateId(),
        name,
        order: (rows.value.at(-1)?.order ?? -1) + 1,
        state: 'editing',
      }
    );
  }

  /** Send a field-level mutation for the selected checklist. */
  function rename(id: string, name: string) {
    if (selectedId.value !== id || edit.value?.kind === 'create') return Promise.resolve(false);
    return submit(
      { kind: 'rename', id, name: edit.value?.name ?? name, order: 0, state: 'editing' },
      name
    );
  }

  const warnBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  };
  watch(
    hasEdits,
    (hasEdits) => {
      if (hasEdits) window.addEventListener('beforeunload', warnBeforeUnload);
      else window.removeEventListener('beforeunload', warnBeforeUnload);
    },
    { flush: 'sync' }
  );
  watch(
    selectedId,
    (id) => {
      if (id && source) writeSelection(source.selectionKey, id);
    },
    { flush: 'sync' }
  );
  onScopeDispose(() => {
    setAccount(null);
    window.removeEventListener('beforeunload', warnBeforeUnload);
  });

  return {
    rows,
    source: sourceRef,
    receipts,
    complete,
    hasEdits,
    recoveryFailed,
    selectedId,
    selected,
    readState,
    edit,
    awaitingCreatedId,
    setAccount,
    retryRead,
    select,
    create,
    editName,
    discardEdit,
    rename,
  };
}

/** Read the best-effort preference for this account and tab. */
function readSelection(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Remember a selection without touching the guest preference. */
function writeSelection(key: string, id: string) {
  try {
    window.sessionStorage.setItem(key, id);
  } catch {
    // Selection is usable without browser preference storage.
  }
}
