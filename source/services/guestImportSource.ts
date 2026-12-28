import { STORAGE_KEYS, VALIDATION } from '../utils/constants';
import { type GuestImportCapture, pruneGuestEmailAttempts } from './guestImportAttempts';
import {
  decodeAppData,
  readStorage,
  StorageError,
  withStorageLock,
  writeStorage,
} from './storageTransaction';
import type { StoredRecord } from './storageTypes';

type ImportFields = { name: string; order: number; deletedAt: null };
type ImportCategory = ImportFields & { id: string };
type ImportItem = ImportCategory & {
  quantity: number;
  categoryId: string;
  status: 'packed' | 'unpacked' | 'pending';
};

export type GuestImportSnapshot = {
  id: string;
  header: ImportFields & {
    startDate: string;
    endDate: string;
    schemaVersion: 1;
    state: 'active';
  };
  categories: ImportCategory[];
  items: ImportItem[];
};

type Candidate = { sourceId: string; snapshot: GuestImportSnapshot };
type SourceEntry = {
  sourceId: string;
  uid: string;
  pending: GuestImportSnapshot | null;
  completed: string[];
};
type Journal = { version: 2; sources: SourceEntry[] };
type Row = Record<string, unknown>;
type SourceRows = { row: Row; categories: Row[]; items: Row[] };

const ROW_FIELDS = new Set(['id', 'name', 'order']);
const CHECKLIST_FIELDS = new Set([...ROW_FIELDS, 'startDate', 'endDate']);
const CATEGORY_FIELDS = new Set([...ROW_FIELDS, 'checklistId']);
const ITEM_FIELDS = new Set([
  ...CATEGORY_FIELDS,
  'quantity',
  'categoryId',
  'isPacked',
  'isPending',
]);

const IMPORT_ID = /^import-[a-f0-9]{64}$/;
const CHECKSUM = /^[a-f0-9]{64}$/;

/** Reject malformed source or journal data without overwriting it. */
function corrupt() {
  return new StorageError('corrupt', 'Guest import data is invalid');
}

/** Narrow an unknown JSON value before reading its fields. */
function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Read JSON without silently treating a corrupt value as absent. */
function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new StorageError('corrupt', 'Guest import data is not valid JSON', error);
  }
}

/** Read the saved guest data under the same lock its writers use. */
export function captureGuestImport(): Promise<GuestImportCapture> {
  return withStorageLock(() => ({
    raw: readStorage(STORAGE_KEYS.APP_DATA),
    day: new Date().toISOString().slice(0, 10),
  }));
}

/** Require a calendar date supported by the account schema. */
function calendarDate(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw corrupt();
  return value;
}

/** Validate the shared fields before a snapshot can enter the queue. */
function fields(name: unknown, order: unknown): ImportFields {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > VALIDATION.NAME_MAX_LENGTH ||
    typeof order !== 'number' ||
    !Number.isSafeInteger(order) ||
    order < 0
  )
    throw corrupt();
  return { name, order, deletedAt: null };
}

/** Apply the bounds shared by guest and account items. */
function quantity(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < VALIDATION.MIN_QUANTITY ||
    value > VALIDATION.MAX_QUANTITY
  )
    throw corrupt();
  return value;
}

/** Generate path-safe child IDs with the guest array order as a tie breaker. */
function childId(prefix: string, index: number) {
  return `${prefix}-${String(index).padStart(10, '0')}`;
}

/** Hash the serialized identity or complete pending payload. */
async function hash(value: object) {
  const input = new TextEncoder().encode(JSON.stringify(value));
  const bytes = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Check that each stored field has an account-side representation. */
function hasOnlyFields(row: Row, allowed: Set<string>) {
  return Object.keys(row).every((field) => allowed.has(field));
}

/** Validate and normalize one independent checklist. */
function normalize(
  { row, categories: categoryRows, items: itemRows }: SourceRows,
  order: number,
  day: string,
  id: string
): GuestImportSnapshot {
  if (
    !hasOnlyFields(row, CHECKLIST_FIELDS) ||
    categoryRows.some((category) => !hasOnlyFields(category, CATEGORY_FIELDS)) ||
    itemRows.some((item) => !hasOnlyFields(item, ITEM_FIELDS))
  )
    throw new StorageError('unsupported', 'Guest import cannot move unknown row fields');
  const { checklists, categories, items } = decodeAppData(
    JSON.stringify({ checklists: [{ ...row, order }], categories: categoryRows, items: itemRows })
  );
  const list = checklists[0]!;
  const startDate = calendarDate(list.startDate === undefined ? day : list.startDate);
  const endDate = calendarDate(list.endDate === undefined ? day : list.endDate);
  if (startDate > endDate) throw corrupt();

  const header: GuestImportSnapshot['header'] = {
    ...fields(list.name?.trim(), list.order),
    startDate,
    endDate,
    schemaVersion: 1,
    state: 'active',
  };
  const categoryIds = new Map<string, string>();
  const orderedCategories = orderedRows(categories);
  const orderedItems = orderedRows(items);
  const categoryData = orderedCategories.map((category, index) => {
    const id = childId('c', index);
    categoryIds.set(category.id, id);
    return { id, ...fields(category.name, category.order ?? 0) };
  });
  const itemData = orderedItems.map((item, index): ImportItem => {
    const categoryId = typeof item.categoryId === 'string' && categoryIds.get(item.categoryId);
    const isPacked = Boolean(item.isPacked);
    const isPending = Boolean(item.isPending);
    if (!categoryId || (isPacked && isPending)) throw corrupt();
    return {
      id: childId('i', index),
      ...fields(item.name, item.order ?? 0),
      quantity: quantity(Number(item.quantity ?? 1)),
      categoryId,
      status: isPacked ? 'packed' : isPending ? 'pending' : 'unpacked',
    };
  });
  return { id, header, categories: categoryData, items: itemData };
}

/** Use the guest display order while keeping array order for tied rows. */
function orderedRows<T extends StoredRecord>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Parse the document structure so bad rows can be isolated to their own checklist. */
function collection(data: Row, key: string): unknown[] {
  const rows = data[key];
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) throw corrupt();
  return rows;
}

/** Reject duplicate source identities wherever the guest decoder requires uniqueness. */
function repeatedIds(rows: unknown[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const row of rows) {
    if (!isRow(row) || typeof row.id !== 'string') continue;
    if (seen.has(row.id)) repeated.add(row.id);
    seen.add(row.id);
  }
  return repeated;
}

/** Read the saved document without normalizing its rows or metadata. */
function sourceDocument(raw: string | null) {
  const data = raw === null ? {} : parse(raw);
  if (!isRow(data)) throw corrupt();
  if (Object.hasOwn(data, 'schemaVersion'))
    throw new StorageError('unsupported', 'Guest import source version is unsupported');
  return data;
}

/** Identify a version from the exact saved rows, independent of synthesized defaults. */
async function sourceVersion(source: SourceRows) {
  return `import-${await hash(source)}`;
}

/** Normalize valid checklists and report whether any saved content was unimportable. */
async function preflight({ raw, day, checklistOrder }: GuestImportCapture) {
  const data = sourceDocument(raw);
  calendarDate(day);

  const lists = collection(data, 'checklists');
  const listIds = new Set(lists.filter(isRow).map((row) => row.id));
  const invalidLists = repeatedIds(lists);
  const attached = new Map<string, { categories: Row[]; items: Row[] }>();
  let rejected = false;
  for (const key of ['categories', 'items'] as const) {
    const rows = collection(data, key);
    const repeated = repeatedIds(rows);
    for (const row of rows) {
      if (!isRow(row) || typeof row.checklistId !== 'string' || !listIds.has(row.checklistId)) {
        rejected = true;
        continue;
      }
      if (typeof row.id === 'string' && repeated.has(row.id)) invalidLists.add(row.checklistId);
      const children = attached.get(row.checklistId) ?? { categories: [], items: [] };
      children[key].push(row);
      attached.set(row.checklistId, children);
    }
  }

  const candidates: Candidate[] = [];
  for (const [index, row] of lists.entries()) {
    if (!isRow(row) || typeof row.id !== 'string' || invalidLists.has(row.id)) {
      rejected = true;
      continue;
    }
    const { categories, items } = attached.get(row.id) ?? { categories: [], items: [] };
    const order = row.order === undefined ? (checklistOrder?.[index] ?? index) : row.order;
    if (typeof order !== 'number') {
      rejected = true;
      continue;
    }
    try {
      const source = { row, categories, items };
      candidates.push({
        sourceId: row.id,
        snapshot: normalize(source, order, day, await sourceVersion(source)),
      });
    } catch (error) {
      if (!(error instanceof StorageError)) throw error;
      rejected = true;
    }
  }
  return { candidates, rejected };
}

/** Return the shared ownership journal for this demo project. */
export function guestImportJournalKey(uid?: string): string {
  const project = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  if (uid === '' || !project?.startsWith('demo-')) throw corrupt();
  return `packingListGuestMoves:${encodeURIComponent(project)}`;
}

/** Check a journal payload before passing it to the publisher. */
function validatePending(value: unknown): asserts value is GuestImportSnapshot {
  if (
    !isRow(value) ||
    typeof value.id !== 'string' ||
    !IMPORT_ID.test(value.id) ||
    !isRow(value.header) ||
    !Array.isArray(value.categories) ||
    !Array.isArray(value.items)
  )
    throw corrupt();
  const { header, categories, items } = value;
  if (
    header.schemaVersion !== 1 ||
    header.state !== 'active' ||
    header.deletedAt !== null ||
    calendarDate(header.startDate) > calendarDate(header.endDate)
  )
    throw corrupt();
  fields(header.name, header.order);
  const categoryIds = new Set<string>();
  for (const [index, row] of categories.entries()) {
    if (!isRow(row) || row.id !== childId('c', index) || row.deletedAt !== null) throw corrupt();
    fields(row.name, row.order);
    categoryIds.add(row.id);
  }
  for (const [index, row] of items.entries()) {
    if (
      !isRow(row) ||
      row.id !== childId('i', index) ||
      row.deletedAt !== null ||
      typeof row.categoryId !== 'string' ||
      !categoryIds.has(row.categoryId) ||
      typeof row.status !== 'string' ||
      !['packed', 'unpacked', 'pending'].includes(row.status)
    )
      throw corrupt();
    fields(row.name, row.order);
    quantity(row.quantity);
  }
}

/** Read and verify ownership, receipts, and immutable pending payloads together. */
async function readJournal(key: string): Promise<Journal> {
  const raw = readStorage(key);
  if (raw === null) return { version: 2, sources: [] };
  const data = parse(raw);
  if (
    !isRow(data) ||
    data.version !== 2 ||
    !Array.isArray(data.sources) ||
    typeof data.checksum !== 'string' ||
    !CHECKSUM.test(data.checksum)
  )
    throw corrupt();
  const journal = { version: 2, sources: data.sources } as const;
  if ((await hash(journal)) !== data.checksum) throw corrupt();

  const sourceIds = new Set<string>();
  const versions = new Set<string>();
  for (const source of journal.sources) {
    if (
      !isRow(source) ||
      typeof source.sourceId !== 'string' ||
      !source.sourceId ||
      sourceIds.has(source.sourceId) ||
      typeof source.uid !== 'string' ||
      !source.uid ||
      !Array.isArray(source.completed)
    )
      throw corrupt();
    sourceIds.add(source.sourceId);
    if (source.pending !== null) validatePending(source.pending);
    for (const id of [...source.completed, ...(source.pending ? [source.pending.id] : [])]) {
      if (typeof id !== 'string' || !IMPORT_ID.test(id) || versions.has(id)) throw corrupt();
      versions.add(id);
    }
  }
  return journal;
}

/** Commit ownership and tasks in one storage write. */
async function saveJournal(key: string, journal: Journal) {
  writeStorage(key, { ...journal, checksum: await hash(journal) });
}

/** Return the exact currently attached rows for a unique source identity. */
function findSource(data: Row, sourceId: string): SourceRows | null {
  const lists = collection(data, 'checklists')
    .filter(isRow)
    .filter((row) => row.id === sourceId);
  if (lists.length !== 1) return null;
  const children = (key: 'categories' | 'items') =>
    collection(data, key)
      .filter(isRow)
      .filter((row) => row.checklistId === sourceId);
  return { row: lists[0]!, categories: children('categories'), items: children('items') };
}

/** Durably reserve captured versions of sources still present in guest storage. */
export async function admitGuestImport(uid: string, capture: GuestImportCapture): Promise<void> {
  const { candidates, rejected } = await preflight(capture);
  if (candidates.length) {
    const key = guestImportJournalKey(uid);
    await withStorageLock(async () => {
      const journal = await readJournal(key);
      const raw = readStorage(STORAGE_KEYS.APP_DATA);
      const data = sourceDocument(raw);
      const sources = new Map(journal.sources.map((source) => [source.sourceId, source]));
      let added = false;
      for (const { sourceId, snapshot } of candidates) {
        const entry = sources.get(sourceId);
        if (entry && (entry.uid !== uid || entry.pending || entry.completed.includes(snapshot.id)))
          continue;
        if (raw !== capture.raw && !findSource(data, sourceId)) continue;
        if (entry) {
          entry.pending = snapshot;
        } else {
          journal.sources.push({ sourceId, uid, pending: snapshot, completed: [] });
        }
        added = true;
      }
      if (added) await saveJournal(key, journal);
    });
  }
  if (rejected) throw corrupt();
}

/** Load only the queued payloads owned by the specified account. */
export async function listGuestImports(uid: string): Promise<GuestImportSnapshot[]> {
  const journal = await readJournal(guestImportJournalKey(uid));
  return journal.sources.flatMap(({ uid: owner, pending }) =>
    owner === uid && pending ? [pending] : []
  );
}

/** Finalize a published move, removing only its exact saved guest version. */
export async function finishGuestImport(
  uid: string,
  id: string,
  onGuestDataChanged?: () => void,
  isCurrent = () => true
): Promise<void> {
  const key = guestImportJournalKey(uid);
  let removed = false;
  try {
    await withStorageLock(async () => {
      if (!isCurrent()) return;
      const journal = await readJournal(key);
      const entry = journal.sources.find(
        ({ uid: owner, pending }) => owner === uid && pending?.id === id
      );
      if (!entry) return;

      const data = sourceDocument(readStorage(STORAGE_KEYS.APP_DATA));
      const source = findSource(data, entry.sourceId);
      const unchanged = source && (await sourceVersion(source)) === id;
      if (!isCurrent()) return;
      if (unchanged) {
        const { row, categories, items } = source;
        const removeChildren = (key: 'categories' | 'items', rows: Row[]) => {
          const moved = new Set<unknown>(rows);
          if (moved.size) data[key] = collection(data, key).filter((child) => !moved.has(child));
        };
        data.checklists = collection(data, 'checklists').filter((checklist) => checklist !== row);
        removeChildren('categories', categories);
        removeChildren('items', items);
        writeStorage(STORAGE_KEYS.APP_DATA, data);
        removed = true;
      }
      if (removed || !source) pruneGuestEmailAttempts(import.meta.env.VITE_FIREBASE_PROJECT_ID!);
      entry.pending = null;
      entry.completed.push(id);
      await saveJournal(key, journal);
    });
  } finally {
    if (removed) onGuestDataChanged?.();
  }
}
