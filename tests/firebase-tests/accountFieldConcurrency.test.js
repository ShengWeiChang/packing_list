import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { test } from 'node:test';

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const projectId = 'demo-packinglist-p2';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.GCLOUD_PROJECT, projectId);

/**
 * Wait for the offline SDK to enqueue a mutation before reconnecting.
 * @param {object} reference - Test document reference.
 * @returns {Promise<void>} Local enqueue notification.
 */
function observePending(reference) {
  return new Promise((resolve, reject) => {
    const stop = onSnapshot(
      reference,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.metadata.hasPendingWrites) return;
        stop();
        resolve();
      },
      (error) => {
        stop();
        reject(error);
      }
    );
  });
}

test(
  'X1 converges by field and delivery order on one stable item document',
  { timeout: 20000 },
  async () => {
    const firestore = { host: '127.0.0.1', port: 8080 };
    const environment = await initializeTestEnvironment({
      projectId,
      firestore: {
        ...firestore,
        rules: `rules_version = '2'; service cloud.firestore {
        match /databases/{database}/documents {
          match /x1/{root}/items/{item} {
            allow read, write: if request.auth.uid == 'x1-owner';
          }
        }
      }`,
      },
    });
    try {
      const first = environment.authenticatedContext('x1-owner').firestore();
      const second = environment.authenticatedContext('x1-owner').firestore();
      const path = 'x1/checklist/items/jacket';
      const firstItem = doc(first, path);
      const secondItem = doc(second, path);
      await setDoc(firstItem, { name: 'Jacket', categoryId: 'clothes', order: 0, quantity: 1 });
      await getDocFromServer(secondItem);

      await Promise.all([disableNetwork(first), disableNetwork(second)]);
      const firstPending = observePending(firstItem);
      const secondPending = observePending(secondItem);
      const firstWrite = updateDoc(firstItem, { name: 'Coat', categoryId: 'carry-on', order: 3 });
      const secondWrite = updateDoc(secondItem, { name: 'Rain jacket', quantity: 2 });
      await Promise.race([
        Promise.all([firstPending, secondPending]),
        Promise.all([firstWrite, secondWrite]).then(() => {
          throw new Error('Offline writes acknowledged before reconnect');
        }),
      ]);
      await enableNetwork(first);
      await firstWrite;
      await enableNetwork(second);
      await secondWrite;

      assert.deepEqual((await getDocFromServer(firstItem)).data(), {
        name: 'Rain jacket',
        categoryId: 'carry-on',
        order: 3,
        quantity: 2,
      });
      assert.deepEqual(
        (await getDocsFromServer(collection(second, 'x1/checklist/items'))).docs.map(
          (item) => item.id
        ),
        ['jacket']
      );
    } finally {
      await environment.cleanup();
      const restored = await initializeTestEnvironment({
        projectId,
        firestore: {
          ...firestore,
          rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
        },
      });
      await restored.cleanup();
    }
  }
);
