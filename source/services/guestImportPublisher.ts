import { FirebaseError } from 'firebase/app';
import { doc, type Firestore, getDocFromServer, runTransaction } from 'firebase/firestore';

import type { GuestImportSnapshot } from './guestImportSource';

const SEGMENT_VERSION = 1;
// Group items by category so each segment reuses the same Rules category lookup.
const ITEMS_PER_SEGMENT = 25;

type Category = GuestImportSnapshot['categories'][number];
type Item = GuestImportSnapshot['items'][number];
type Segment = { kind: 'categories'; rows: Category[] } | { kind: 'items'; rows: Item[] };
type Progress = { cursor: number; state: 'building' | 'published' };

/** Keep partitioning deterministic for every retry of a saved source version. */
function partition(snapshot: GuestImportSnapshot): Segment[] {
  const byCategory = new Map<string, Item[]>(snapshot.categories.map(({ id }) => [id, []]));
  for (const item of snapshot.items) {
    const items = byCategory.get(item.categoryId);
    if (!items) throw new Error('Guest import item has no category');
    items.push(item);
  }

  const segments: Segment[] = [];
  for (const category of snapshot.categories) {
    segments.push({ kind: 'categories', rows: [category] });
    const items = byCategory.get(category.id) ?? [];
    for (let offset = 0; offset < items.length; offset += ITEMS_PER_SEGMENT) {
      segments.push({ kind: 'items', rows: items.slice(offset, offset + ITEMS_PER_SEGMENT) });
    }
  }
  return segments;
}

/** Validate the persisted layout before treating the job as resumable or complete. */
function readProgress(data: Record<string, unknown> | undefined, total: number): Progress | null {
  if (data === undefined) return null;
  const { cursor, segmentVersion, state } = data;
  if (
    segmentVersion !== SEGMENT_VERSION ||
    data.total !== total ||
    typeof cursor !== 'number' ||
    !Number.isSafeInteger(cursor) ||
    cursor < 0 ||
    cursor > total ||
    (state !== 'building' && !(state === 'published' && cursor === total))
  )
    throw new Error('Guest import manifest does not match the saved snapshot');

  return { cursor, state };
}

/** Resume a saved version and reveal it atomically with its publication receipt. */
export async function publishGuestImport(
  db: Firestore,
  uid: string,
  snapshot: GuestImportSnapshot,
  isCurrent: () => boolean
): Promise<void> {
  if (!/^import-[a-f0-9]{64}$/.test(snapshot.id)) throw new Error('Invalid guest import ID');
  const destination = doc(db, 'users', uid, 'checklists', snapshot.id);
  const manifest = doc(db, 'users', uid, 'imports', snapshot.id);
  const segments = partition(snapshot);
  const total = segments.length;

  const requireCurrent = () => {
    if (!isCurrent()) throw new Error('Guest import session changed');
  };

  for (;;) {
    requireCurrent();
    const attempt: { observed?: Progress | null } = {};
    try {
      const done = await runTransaction(db, async (transaction) => {
        requireCurrent();
        const result = await transaction.get(manifest);
        requireCurrent();
        const progress = readProgress(result.data(), total);
        attempt.observed = progress;
        if (progress?.state === 'published') return true;

        if (!progress) {
          transaction.set(manifest, {
            segmentVersion: SEGMENT_VERSION,
            total,
            cursor: 0,
            state: 'building',
          });
          return false;
        }

        if (progress.cursor === total) {
          transaction.set(destination, snapshot.header);
          transaction.update(manifest, { state: 'published' });
          return true;
        }

        const segment = segments[progress.cursor];
        if (!segment) throw new Error('Missing guest import segment');
        for (const { id, ...data } of segment.rows) {
          transaction.set(doc(destination, segment.kind, id), data);
        }
        transaction.update(manifest, { cursor: progress.cursor + 1 });
        return false;
      });
      requireCurrent();
      if (done) return;
    } catch (error) {
      const { observed } = attempt;
      if (
        observed === undefined ||
        !(error instanceof FirebaseError) ||
        error.code !== 'permission-denied'
      )
        throw error;

      // Rules can see the winning transaction before the SDK reports a stale
      // transaction precondition. Only proven server progress permits a retry.
      requireCurrent();
      const current = readProgress((await getDocFromServer(manifest)).data(), total);
      requireCurrent();
      const advanced =
        current &&
        (!observed ||
          current.cursor > observed.cursor ||
          (current.cursor === observed.cursor &&
            observed.state === 'building' &&
            current.state === 'published'));
      if (!advanced) throw error;
    }
  }
}
