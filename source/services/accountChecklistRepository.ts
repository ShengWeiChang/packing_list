import {
  collection,
  type CollectionReference,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

import { Checklist } from '../models/Checklist';
import type { CategoryDTO, ChecklistDTO, ItemDTO } from '../models/contracts';
import { VALIDATION } from '../utils/constants';
import { type AccountCommand, type AccountReceipt, accountRecovery } from './accountRecovery';
import { openAccountSession } from './accountSession';

export type { AccountCommand, AccountReceipt };

export interface AccountDetails {
  categories: CategoryDTO[];
  items: ItemDTO[];
  complete: boolean;
  itemsConfirmed: boolean;
}

export interface AccountChecklistSource {
  selectionKey: string;
  subscribe: (
    receive: (rows: ChecklistDTO[], complete?: boolean) => void,
    fail: () => void
  ) => () => void;
  allocateId: () => string;
  create: (id: string, name: string, order: number) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  write?: (command: AccountCommand) => Promise<void>;
  subscribeDetails?: (
    listId: string,
    receive: (details: AccountDetails) => void,
    fail: () => void
  ) => () => void;
  subscribeRecovery?: (receive: (rows: AccountReceipt[]) => void, fail: () => void) => () => void;
  discard?: (token: string) => Promise<void>;
  retry?: (token: string, fields: AccountCommand['fields']) => Promise<void>;
}

type Data = Record<string, unknown>;

/** Accept only a single document path segment. */
function validId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !id || id.includes('/') || id === '.' || id === '..')
    throw new Error('Invalid account path');
}

/** Apply the account name limit before dispatch and during decoding. */
function validName(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > VALIDATION.NAME_MAX_LENGTH)
    throw new Error('Invalid account name');
}

/** Require a calendar date in canonical form. */
function validDate(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new Error('Invalid account date');
}

/** Quantities must satisfy the same bounds as the guest model. */
function validQuantity(value: unknown): asserts value is number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < VALIDATION.MIN_QUANTITY ||
    value > VALIDATION.MAX_QUANTITY
  )
    throw new Error('Invalid account quantity');
}

/** Reject ambiguous packing and shopping states. */
function validStatus(value: unknown) {
  if (value !== 'packed' && value !== 'pending' && value !== 'unpacked')
    throw new Error('Invalid item status');
}

/** Decode shared fields without silently dropping unexpected data. */
function readBase(id: string, data: Data, extra: string[]) {
  validId(id);
  validName(data.name);
  if (
    data.deletedAt !== null ||
    typeof data.order !== 'number' ||
    !Number.isSafeInteger(data.order) ||
    data.order < 0 ||
    Object.keys(data).some((key) => !['name', 'order', 'deletedAt', ...extra].includes(key))
  )
    throw new Error('Invalid account document');
  return { id, name: data.name, order: data.order };
}

/** Validate a complete active checklist, including its schema. */
export function readAccountChecklist(id: string, data: Data): ChecklistDTO {
  const row = readBase(id, data, ['state', 'schemaVersion', 'startDate', 'endDate']);
  const { startDate, endDate } = data;
  validDate(startDate);
  validDate(endDate);
  if (data.schemaVersion !== 1 || data.state !== 'active')
    throw new Error('Invalid account checklist');
  return { ...row, startDate, endDate };
}

/** Map a single remote status to mutually exclusive model flags. */
export function readAccountItem(checklistId: string, id: string, data: Data): ItemDTO {
  const row = readBase(id, data, ['categoryId', 'quantity', 'status']);
  const { categoryId, quantity, status } = data;
  validId(categoryId);
  validQuantity(quantity);
  validStatus(status);
  return {
    ...row,
    checklistId,
    categoryId,
    quantity,
    isPacked: status === 'packed',
    isPending: status === 'pending',
  };
}

/** Restrict each command to its editable fields before capturing input. */
export function accountPayload({ listId, id, kind, create, fields }: AccountCommand) {
  validId(listId);
  validId(id);
  if (kind === 'root' && listId !== id) throw new Error('Mismatched account root');
  if (!['category', 'root', 'item'].includes(kind)) throw new Error('Invalid target');
  if (create) {
    const data = { ...fields, deletedAt: null };
    if (kind === 'root') {
      const root = { ...data, state: 'active', schemaVersion: 1 };
      readAccountChecklist(id, root);
      return root;
    }
    if (kind === 'item') readAccountItem(listId, id, data);
    else readBase(id, data, []);
    return data;
  }
  const keys = Object.keys(fields);
  if (!keys.length) throw new Error('Empty patch');
  for (const key of keys) {
    if (key === 'name') validName(fields.name);
    else if (kind === 'root' && (key === 'startDate' || key === 'endDate')) validDate(fields[key]);
    else if (kind === 'item' && key === 'quantity') validQuantity(fields.quantity);
    else if (kind === 'item' && key === 'status') validStatus(fields.status);
    else throw new Error('Invalid patch');
  }
  return fields;
}

/** Publish partial snapshots with explicit completeness and suppress retired callbacks. */
function watchCollection<T extends { id: string; order: number }>(
  source: CollectionReference,
  active: () => boolean,
  decode: (id: string, data: Data) => T,
  receive: (rows: T[], complete: boolean, confirmed: boolean) => void,
  fail: () => void
) {
  if (!active()) throw new Error('Inactive account');
  let stopped = false;
  const current = () => !stopped && active();
  const stop = onSnapshot(
    source,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!current()) return;
      let rows: T[];
      try {
        rows = snapshot.docs.map((row) => decode(row.id, row.data()));
      } catch {
        fail();
        return;
      }
      rows.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, 'en'));
      const complete = !snapshot.metadata.fromCache;
      receive(rows, complete, complete && !snapshot.metadata.hasPendingWrites);
    },
    () => {
      if (current()) fail();
    }
  );
  return () => {
    stopped = true;
    stop();
  };
}

/** Bind paths, subscriptions and durable edits to one session generation. */
export async function createAccountChecklistSource(uid: string): Promise<AccountChecklistSource> {
  if (
    !import.meta.env.DEV ||
    import.meta.env.VITE_FIREBASE_ACCOUNT_PREVIEW !== 'true' ||
    import.meta.env.VITE_FIREBASE_USE_EMULATORS !== 'true'
  )
    throw new Error('Account checklist preview is disabled');
  const { db, active, admit } = await openAccountSession(uid);
  const projectId = db.app.options.projectId;
  if (!projectId?.startsWith('demo-') || !active()) throw new Error('Unavailable account');
  const roots = collection(db, 'users', uid, 'checklists');
  const recovery = accountRecovery(db, uid, active);
  /** Build the document reference once inside the admission gate. */
  function dispatch(command: AccountCommand, retry?: string) {
    const data = accountPayload(command);
    const root = doc(roots, command.listId);
    const target =
      command.kind === 'root'
        ? root
        : doc(root, command.kind === 'category' ? 'categories' : 'items', command.id);
    return recovery.submit(
      command,
      () => (command.create ? setDoc(target, data) : updateDoc(target, data)),
      retry
    );
  }
  /** Capture the requested values before waiting for admission. */
  function write(command: AccountCommand) {
    const copy = { ...command, fields: { ...command.fields } };
    return admit(() => dispatch(copy));
  }
  return {
    selectionKey: `packingListAccountSelection:${projectId}:${uid}`,
    subscribe: (receive, fail) =>
      watchCollection(roots, active, readAccountChecklist, receive, fail),
    subscribeDetails: (listId, receive, fail) => {
      validId(listId);
      const root = doc(roots, listId);
      let categories: CategoryDTO[] = [];
      let items: ItemDTO[] = [];
      let categoriesReady = false;
      let itemsReady = false;
      let itemsConfirmed = false;
      const publish = () =>
        receive({
          categories,
          items,
          itemsConfirmed,
          complete:
            categoriesReady &&
            itemsReady &&
            items.every((item) => categories.some((category) => category.id === item.categoryId)),
        });
      const stopCategories = watchCollection(
        collection(root, 'categories'),
        active,
        (id, data) => ({ ...readBase(id, data, []), checklistId: listId }),
        (rows, complete) => {
          categories = rows;
          categoriesReady = complete;
          publish();
        },
        () => {
          categoriesReady = false;
          fail();
        }
      );
      const stopItems = watchCollection(
        collection(root, 'items'),
        active,
        (id, data) => readAccountItem(listId, id, data),
        (rows, complete, confirmed) => {
          items = rows;
          itemsConfirmed = confirmed;
          itemsReady = complete;
          publish();
        },
        () => {
          itemsConfirmed = false;
          itemsReady = false;
          fail();
        }
      );
      return () => {
        stopCategories();
        stopItems();
      };
    },
    allocateId: () => doc(roots).id,
    create: async (id, name, order) => {
      const root = new Checklist({ id, name, order });
      await write({
        listId: id,
        id,
        kind: 'root',
        create: true,
        fields: {
          name: root.name,
          order,
          startDate: String(root.startDate),
          endDate: String(root.endDate),
        },
      });
    },
    rename: async (id, name) =>
      write({
        listId: id,
        id,
        kind: 'root',
        create: false,
        fields: { name: new Checklist({ name }).name },
      }),
    write,
    subscribeRecovery: recovery.subscribe,
    discard: (token) => admit(() => recovery.discard(token)),
    retry: (token, fields) =>
      admit(async () => {
        const previous = await recovery.get(token);
        if (previous.state !== 'rejected') throw new Error('Only rejected edits can be retried');
        const { listId, id, kind, create, label } = previous;
        await dispatch(
          { listId, id, kind, create, label, fields: { ...previous.fields, ...fields } },
          token
        );
      }),
  };
}
