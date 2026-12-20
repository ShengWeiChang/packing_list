import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { after, before, test } from 'node:test';

import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

const projectId = 'demo-packinglist-p2';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
let environment;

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

for (const [role, context] of [
  ['guest', () => environment.unauthenticatedContext()],
  ['signed-in user', () => environment.authenticatedContext('account-a')],
]) {
  test(`Firestore denies document reads, lists and writes for a ${role}`, async () => {
    const lists = collection(context().firestore(), 'users', 'account-a', 'checklists');
    const reference = doc(lists, 'trip');
    await assertFails(getDoc(reference));
    await assertFails(getDocs(lists));
    await assertFails(setDoc(reference, { name: 'Trip' }));
  });
}
