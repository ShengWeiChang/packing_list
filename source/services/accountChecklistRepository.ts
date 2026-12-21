import type { Firestore } from 'firebase/firestore';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

import { Checklist } from '../models/Checklist';
import type { ChecklistDTO } from '../models/contracts';
import { VALIDATION } from '../utils/constants';
import { getFirebaseClient } from './firebaseClient';

export interface AccountChecklistSource {
  selectionKey: string;
  subscribe: (receive: (rows: ChecklistDTO[]) => void, fail: () => void) => () => void;
  allocateId: () => string;
  create: (id: string, name: string, order: number) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
}

let database: Firestore | undefined;

/** Decode an active root without substituting defaults for malformed remote data. */
export function readAccountChecklist(id: string, data: Record<string, unknown>): ChecklistDTO {
  const isDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const { schemaVersion, name, startDate, endDate, order, state, deletedAt } = data;
  if (
    schemaVersion !== 1 ||
    state !== 'active' ||
    deletedAt !== null ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > VALIDATION.NAME_MAX_LENGTH ||
    !isDate(startDate) ||
    !isDate(endDate) ||
    typeof order !== 'number' ||
    !Number.isSafeInteger(order) ||
    order < 0
  ) {
    throw new Error('Invalid account checklist document');
  }
  return { id, name, startDate, endDate, order };
}

/** Bind all paths and writes to the observed account and local demo database. */
export function createAccountChecklistSource(uid: string): AccountChecklistSource {
  if (
    !import.meta.env.DEV ||
    import.meta.env.VITE_FIREBASE_ACCOUNT_PREVIEW !== 'true' ||
    import.meta.env.VITE_FIREBASE_USE_EMULATORS !== 'true'
  ) {
    throw new Error('Account checklist preview is disabled');
  }

  const { auth } = getFirebaseClient();
  const projectId = auth.app.options.projectId;
  if (
    !projectId?.startsWith('demo-') ||
    auth.emulatorConfig?.host !== '127.0.0.1' ||
    auth.emulatorConfig.port !== 9099
  ) {
    throw new Error('Account checklist preview requires local emulators');
  }

  const assertCurrentUser = () => {
    if (auth.currentUser?.uid !== uid) throw new Error('Account checklist scope changed');
  };
  assertCurrentUser();

  if (!database) {
    const firestore = initializeFirestore(auth.app, { localCache: memoryLocalCache() });
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    database = firestore;
  }
  const roots = collection(database, 'users', uid, 'checklists');

  return {
    selectionKey: `packingListAccountSelection:${projectId}:${uid}`,
    subscribe: (receive, fail) => {
      assertCurrentUser();
      return onSnapshot(
        roots,
        { includeMetadataChanges: true },
        (snapshot) => {
          if (
            auth.currentUser?.uid !== uid ||
            snapshot.metadata.fromCache ||
            snapshot.metadata.hasPendingWrites
          ) {
            return;
          }
          let rows: ChecklistDTO[];
          try {
            rows = snapshot.docs.map((row) => readAccountChecklist(row.id, row.data()));
          } catch {
            fail();
            return;
          }
          rows.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, 'en'));
          receive(rows);
        },
        fail
      );
    },
    allocateId: () => doc(roots).id,
    create: async (id, name, order) => {
      assertCurrentUser();
      const root = new Checklist({ id, name, order });
      await setDoc(doc(roots, id), {
        schemaVersion: 1,
        name: root.name,
        startDate: root.startDate,
        endDate: root.endDate,
        order: root.order,
        state: 'active',
        deletedAt: null,
      });
    },
    rename: async (id, name) => {
      assertCurrentUser();
      await updateDoc(doc(roots, id), { name: new Checklist({ name }).name });
    },
  };
}
