import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { after, before, test } from 'node:test';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const projectId = 'demo-packinglist-p2';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
let environment;
const root = {
  schemaVersion: 1,
  name: '旅行 🧳',
  startDate: '2026-12-20',
  endDate: '2026-12-20',
  order: 0,
  state: 'active',
  deletedAt: null,
};

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
    },
  });
});

after(async () => environment?.cleanup());

test('owner can create, get, list and rename a v1 root', async () => {
  const db = environment.authenticatedContext('account-a').firestore();
  const list = doc(db, 'users/account-a/checklists/trip');
  await assertSucceeds(setDoc(list, root));
  await assertSucceeds(getDocs(collection(db, 'users/account-a/checklists')));
  await assertSucceeds(updateDoc(list, { name: '界'.repeat(100) }));
  await assertSucceeds(updateDoc(list, { name: '🧳'.repeat(50) }));
  await assertSucceeds(updateDoc(list, { name: 'Nouvelle liste' }));
  assert.deepEqual((await assertSucceeds(getDoc(list))).data(), {
    ...root,
    name: 'Nouvelle liste',
  });
});

for (const [role, context] of [
  ['another account', () => environment.authenticatedContext('account-b')],
  ['guest', () => environment.unauthenticatedContext()],
]) {
  test(`${role} cannot read, create, rename or delete account A roots`, async () => {
    const lists = collection(context().firestore(), 'users/account-a/checklists');
    const reference = doc(lists, 'trip');
    await assertFails(getDoc(reference));
    await assertFails(getDocs(lists));
    await assertFails(setDoc(doc(lists, 'new'), root));
    await assertFails(updateDoc(reference, { name: 'Changed' }));
    await assertFails(deleteDoc(reference));
  });
}

test('owner cannot create malformed documents or update immutable fields', async () => {
  const db = environment.authenticatedContext('account-a').firestore();
  const missingName = { ...root };
  delete missingName.name;
  for (const data of [
    missingName,
    { ...root, id: 'extra' },
    { ...root, name: 1 },
    { ...root, name: '   ' },
    { ...root, name: 'a'.repeat(101) },
    { ...root, schemaVersion: 2 },
    { ...root, startDate: 'tomorrow' },
    { ...root, order: 1.5 },
    { ...root, deletedAt: 1 },
    { ...root, state: 'building' },
  ]) {
    await assertFails(setDoc(doc(db, 'users/account-a/checklists/invalid'), data));
  }
  const reference = doc(db, 'users/account-a/checklists/trip');
  await assertFails(updateDoc(reference, { name: 'New name', order: 2 }));
  await assertFails(updateDoc(reference, { deletedAt: 1 }));
  await assertFails(deleteDoc(reference));
});

test('owner cannot use child, legacy, user-root or collection-group paths', async () => {
  const db = environment.authenticatedContext('account-a').firestore();
  for (const path of [
    'users/account-a',
    'users/account-a/lists/legacy',
    'users/account-a/listMetadata/legacy',
    'users/account-a/checklists/trip/categories/category',
    'users/account-a/checklists/trip/items/item',
  ]) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), root));
  }
  await assertFails(getDocs(collectionGroup(db, 'checklists')));
});
