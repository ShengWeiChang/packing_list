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
  writeBatch,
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

test('owner cannot use legacy, user-root or collection-group paths', async () => {
  const db = environment.authenticatedContext('account-a').firestore();
  for (const path of [
    'users/account-a',
    'users/account-a/lists/legacy',
    'users/account-a/listMetadata/legacy',
  ]) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), root));
  }
  await assertFails(getDocs(collectionGroup(db, 'checklists')));
});

const category = { name: 'Clothing', order: 0, deletedAt: null };
const item = { ...category, name: 'Shirt', quantity: 1, categoryId: 'c', status: 'unpacked' };
const detailPath = 'users/account-a/checklists/details';

test('owner edits dates and independent details, preserving untouched fields', async () => {
  const db = environment.authenticatedContext('account-a').firestore();
  const list = doc(db, detailPath);
  const group = doc(list, 'categories/c');
  const shirt = doc(list, 'items/i');
  await assertFails(setDoc(group, category));
  await assertSucceeds(setDoc(list, root));
  await assertSucceeds(updateDoc(list, { startDate: '2024-02-29' }));
  await assertSucceeds(updateDoc(list, { endDate: '2026-12-31' }));
  for (const endDate of ['2026-02-29', '1900-02-29', '2025-09-31', '2025-20-10', null])
    await assertFails(updateDoc(list, { endDate }));
  // Another tab shortens the trip after the first tab opened its date editor.
  const sibling = doc(environment.authenticatedContext('account-a').firestore(), detailPath);
  await assertSucceeds(updateDoc(sibling, { endDate: '2026-12-05' }));
  await assertFails(updateDoc(list, { startDate: '2026-12-08' }));
  assert.equal((await getDoc(list)).data().startDate, '2024-02-29');
  await assertSucceeds(updateDoc(list, { startDate: '2026-12-05' }));
  await assertFails(updateDoc(sibling, { endDate: '2026-12-04' }));
  await assertFails(setDoc(shirt, item));
  await assertSucceeds(setDoc(group, category));
  await assertSucceeds(updateDoc(group, { name: 'Clothes' }));
  await assertSucceeds(setDoc(shirt, item));
  await assertSucceeds(updateDoc(shirt, { name: 'Shirts', quantity: 999 }));
  for (const status of ['pending', 'unpacked', 'packed'])
    await assertSucceeds(updateDoc(shirt, { status }));
  assert.deepEqual((await assertSucceeds(getDoc(shirt))).data(), {
    ...item,
    name: 'Shirts',
    quantity: 999,
    status: 'packed',
  });
  for (const target of [group, shirt]) {
    await assertSucceeds(getDocs(target.parent));
    await assertFails(deleteDoc(target));
    for (const patch of [
      { order: 2 },
      { name: ' ' },
      { deletedAt: 1 },
      { id: 'extra' },
      { name: 12 },
    ])
      await assertFails(updateDoc(target, patch));
    await assertFails(setDoc(doc(target.parent, 'bad'), { ...category, order: -1 }));
  }
  for (const patch of [
    { quantity: 0 },
    { quantity: 1000 },
    { quantity: 1.5 },
    { quantity: '2' },
    { categoryId: 'other' },
    { status: 'bought' },
    { status: 1 },
    { isPacked: true },
  ])
    await assertFails(updateDoc(shirt, patch));
  for (const categoryId of ['', 'c/sub', '..', 'missing', false])
    await assertFails(setDoc(doc(list, 'items/bad'), { ...item, categoryId }));
});

for (const role of ['guest', 'account-b']) {
  test(`${role} cannot access account A categories or items`, async () => {
    const db = (
      role === 'guest'
        ? environment.unauthenticatedContext()
        : environment.authenticatedContext(role)
    ).firestore();
    for (const [path, data] of [
      ['categories/c', category],
      ['items/i', item],
    ]) {
      const target = doc(db, detailPath + '/' + path);
      await assertFails(getDoc(target));
      await assertFails(getDocs(target.parent));
      await assertFails(setDoc(doc(target.parent, 'new'), data));
      await assertFails(updateDoc(target, { name: 'other' }));
      await assertFails(deleteDoc(target));
    }
  });
}

const importId = `import-${'a'.repeat(64)}`;
const importManifest = { segmentVersion: 1, total: 2, cursor: 0, state: 'building' };

test('import manifest requires a reserved ID, starts at zero and preserves its layout', async () => {
  const db = environment.authenticatedContext('import-manifest-owner').firestore();
  const manifests = collection(db, 'users/import-manifest-owner/imports');
  const manifest = doc(manifests, importId);
  await assertFails(getDocs(manifests));
  await assertFails(setDoc(doc(manifests, 'ordinary-id'), importManifest));
  for (const data of [
    { ...importManifest, cursor: 1 },
    { ...importManifest, total: -1 },
    { ...importManifest, total: 1.5 },
    { ...importManifest, segmentVersion: 2 },
    { ...importManifest, state: 'published', total: 0 },
    { ...importManifest, extra: true },
  ]) {
    await assertFails(setDoc(manifest, data));
  }
  await assertSucceeds(setDoc(manifest, importManifest));
  assert.deepEqual((await assertSucceeds(getDoc(manifest))).data(), importManifest);
  await assertFails(updateDoc(manifest, { cursor: 2 }));
  await assertFails(updateDoc(manifest, { cursor: 1, total: 3 }));
  await assertFails(updateDoc(manifest, { cursor: 1, segmentVersion: 2 }));
  await assertFails(updateDoc(manifest, { cursor: 1, state: 'published' }));
  await assertFails(deleteDoc(manifest));
});

test('import remains private until the complete cursor and root are published together', async () => {
  const uid = 'import-owner';
  const db = environment.authenticatedContext(uid).firestore();
  const lists = collection(db, `users/${uid}/checklists`);
  const destination = doc(lists, importId);
  const manifest = doc(db, `users/${uid}/imports/${importId}`);
  const group = doc(destination, 'categories/c');
  const shirt = doc(destination, 'items/i');

  await assertSucceeds(setDoc(doc(lists, 'ordinary'), root));
  await assertFails(setDoc(destination, root));
  await assertSucceeds(setDoc(manifest, importManifest));
  await assertFails(setDoc(group, category));
  const early = writeBatch(db);
  early.set(destination, root);
  early.update(manifest, { state: 'published' });
  await assertFails(early.commit());

  const missingParent = writeBatch(db);
  missingParent.set(shirt, item);
  missingParent.update(manifest, { cursor: 1 });
  await assertFails(missingParent.commit());
  const first = writeBatch(db);
  first.set(group, category);
  first.update(manifest, { cursor: 1 });
  await assertSucceeds(first.commit());
  assert.deepEqual(
    (await assertSucceeds(getDocs(lists))).docs.map(({ id }) => id),
    ['ordinary']
  );
  await assertFails(updateDoc(group, { name: 'Before publication' }));
  await assertFails(setDoc(shirt, item));

  // The production publisher groups up to 25 item writes under one category.
  const second = writeBatch(db);
  for (let index = 0; index < 25; index += 1) {
    second.set(doc(shirt.parent, index === 0 ? shirt.id : `item-${index}`), {
      ...item,
      order: index,
    });
  }
  second.update(manifest, { cursor: 2 });
  await assertSucceeds(second.commit());
  for (const target of [group, shirt]) {
    await assertFails(getDoc(target));
    await assertFails(getDocs(target.parent));
  }
  for (const context of [
    environment.authenticatedContext('other-import-account'),
    environment.unauthenticatedContext(),
  ]) {
    const otherDb = context.firestore();
    await assertFails(getDoc(doc(otherDb, manifest.path)));
    await assertFails(updateDoc(doc(otherDb, manifest.path), { state: 'published' }));
    await assertFails(getDoc(doc(otherDb, group.path)));
  }

  await assertFails(updateDoc(manifest, { state: 'published' }));
  await assertFails(setDoc(destination, root));
  const publish = writeBatch(db);
  publish.set(destination, root);
  publish.update(manifest, { state: 'published' });
  await assertSucceeds(publish.commit());
  assert.equal((await assertSucceeds(getDocs(lists))).size, 2);
  assert.equal((await assertSucceeds(getDocs(shirt.parent))).size, 25);
  assert.deepEqual((await assertSucceeds(getDoc(group))).data(), category);
  await assertSucceeds(updateDoc(shirt, { status: 'packed' }));
  await assertSucceeds(updateDoc(destination, { name: 'Edited copy' }));
  await assertFails(updateDoc(manifest, { state: 'building' }));
  await assertFails(deleteDoc(manifest));
});
