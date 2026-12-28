import { STORAGE_KEYS } from '../utils/constants';
import { readStorage, withStorageLock, writeStorage } from './storageTransaction';

export type GuestImportCapture = {
  raw: string | null;
  day: string;
  checklistOrder?: number[];
};
type Attempt = { createdAt: number; recipient: string; capture: GuestImportCapture | null };
type Row = Record<string, unknown>;

const MAX_AGE = 24 * 60 * 60 * 1000;
const prefix = (project: string) => `packingListGuestImportAttempt:${project}:`;
const attemptKey = (project: string, token: string) => prefix(project) + token;

/** Narrow serialized storage records. */
function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Treat invalid JSON as unknown rather than as a guest document. */
function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Validate the minimal local request envelope. */
function readAttempt(key: string) {
  const raw = readStorage(key);
  if (raw === null) return null;
  const value = parse(raw);
  if (
    !isRow(value) ||
    typeof value.createdAt !== 'number' ||
    !Number.isFinite(value.createdAt) ||
    typeof value.recipient !== 'string'
  )
    return null;
  const capture = value.capture;
  if (
    capture !== null &&
    (!isRow(capture) ||
      typeof capture.day !== 'string' ||
      (capture.raw !== null && typeof capture.raw !== 'string') ||
      (capture.checklistOrder !== undefined &&
        (!Array.isArray(capture.checklistOrder) ||
          capture.checklistOrder.some((order) => !Number.isSafeInteger(order) || order < 0))))
  )
    return null;
  return value as Attempt;
}

/** Read the current source identities without normalizing the guest document. */
function liveGuestIds(): Set<string> | undefined {
  const raw = readStorage(STORAGE_KEYS.APP_DATA);
  const data = raw === null ? {} : parse(raw);
  // Unknown storage cannot establish absence.
  if (!isRow(data) || Object.hasOwn(data, 'schemaVersion')) return;
  const lists = data.checklists === undefined ? [] : data.checklists;
  if (!Array.isArray(lists)) return;
  const ids = new Set<string>();
  for (const row of lists) {
    // A malformed sibling cannot match a saved source identity.
    if (isRow(row) && typeof row.id === 'string') ids.add(row.id);
  }
  return ids;
}

/** Keep request-time data only for sources still present in guest storage. */
function trimAttempt(attempt: Attempt, liveIds: Set<string> | undefined): Attempt {
  const capture = attempt.capture;
  if (!capture?.raw || !liveIds) return attempt;
  if (!liveIds.size) return { ...attempt, capture: { day: capture.day, raw: null } };
  const data = parse(capture.raw);
  if (!isRow(data) || Object.hasOwn(data, 'schemaVersion') || !Array.isArray(data.checklists))
    return attempt;
  const retainedLists = data.checklists
    .map((row, index) => ({ row, order: capture.checklistOrder?.[index] ?? index }))
    .filter(({ row }) => !isRow(row) || typeof row.id !== 'string' || liveIds.has(row.id));
  if (retainedLists.length === data.checklists.length) return attempt;
  if (!retainedLists.length) return { ...attempt, capture: { day: capture.day, raw: null } };
  const keepChild = (row: unknown) =>
    !isRow(row) || typeof row.checklistId !== 'string' || liveIds.has(row.checklistId);
  const retained: Row = { ...data, checklists: retainedLists.map(({ row }) => row) };
  for (const key of ['categories', 'items'] as const) {
    const children = data[key];
    if (Array.isArray(children)) retained[key] = children.filter(keepChild);
  }
  return {
    ...attempt,
    capture: {
      day: capture.day,
      raw: JSON.stringify(retained),
      // Legacy rows without order keep their captured index without changing raw identity.
      checklistOrder: retainedLists.map(({ order }) => order),
    },
  };
}

/** Clean expired requests and drop absent source data. Caller holds the guest storage lock. */
export function pruneGuestEmailAttempts(project: string, now = Date.now()): void {
  const liveIds = liveGuestIds();
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix(project))) continue;
    const attempt = readAttempt(key);
    if (!attempt || now - attempt.createdAt >= MAX_AGE) {
      localStorage.removeItem(key);
      continue;
    }
    const retained = trimAttempt(attempt, liveIds);
    if (retained !== attempt) writeStorage(key, retained);
  }
}

/** Preserve a still-current request without reintroducing sources moved during email delivery. */
export async function saveGuestEmailAttempt(
  project: string,
  token: string,
  recipient: string,
  capture: GuestImportCapture | null,
  isCurrent: () => boolean
): Promise<void> {
  await withStorageLock(() => {
    if (!isCurrent()) return;
    const createdAt = Date.now();
    pruneGuestEmailAttempts(project, createdAt);
    const attempt = trimAttempt({ createdAt, recipient, capture }, liveGuestIds());
    writeStorage(attemptKey(project, token), attempt);
  });
}

/** Read the valid request by token without exposing an expired snapshot. */
export function readGuestEmailAttempt(project: string, token: string): Attempt | null {
  try {
    const attempt = readAttempt(attemptKey(project, token));
    return attempt && Date.now() - attempt.createdAt < MAX_AGE ? attempt : null;
  } catch {
    return null;
  }
}

/** Remove a consumed or dismissed request without making Authentication depend on storage. */
export async function clearGuestEmailAttempt(project: string, token: string): Promise<void> {
  try {
    await withStorageLock(() => localStorage.removeItem(attemptKey(project, token)));
  } catch {
    // A consumed link cannot be redeemed again. Startup can retry cleanup.
  }
}
