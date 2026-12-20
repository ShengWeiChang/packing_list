import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { after, afterEach, before, beforeEach, test } from 'node:test';

import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signOut,
} from 'firebase/auth';

const projectId = 'demo-packinglist-p2';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
let app;
let auth;
before(() => {
  app = initializeApp({ projectId, apiKey: 'demo-key' }, 'provider-link-test');
  auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
});
beforeEach(async () => {
  await signOut(auth);
});
afterEach(async () => {
  await signOut(auth);
});
after(async () => {
  await deleteApp(app);
});

const googleSignIn = async (email) => {
  // Unsigned fabricated identities are accepted only by the explicitly bound Emulator.
  const token = [
    Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url'),
    Buffer.from(
      JSON.stringify({
        iss: 'https://accounts.google.com',
        aud: 'demo-client',
        sub: email,
        email,
        email_verified: true,
      })
    ).toString('base64url'),
    '',
  ].join('.');
  return (await signInWithCredential(auth, GoogleAuthProvider.credential(token))).user;
};
const requestEmailLink = async (email) => {
  await sendSignInLinkToEmail(auth, email, {
    url: 'http://127.0.0.1:4178/',
    handleCodeInApp: true,
  });
  const response = await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${projectId}/oobCodes`);
  assert.equal(response.ok, true);
  const { oobCodes } = await response.json();
  const code = oobCodes.filter((entry) => entry.email === email).at(-1);
  assert.ok(code);
  return code.oobLink;
};
const emailSignIn = async (email) => {
  const link = await requestEmailLink(email);
  return (await signInWithEmailLink(auth, email, link)).user;
};
for (const googleFirst of [true, false]) {
  test(`same Gmail keeps its UID: ${googleFirst ? 'Google then email link' : 'email link then Google'}`, async () => {
    const email = `p2-provider-${googleFirst}-${Date.now()}@gmail.com`;
    const first = await (googleFirst ? googleSignIn(email) : emailSignIn(email));
    const uid = first.uid;
    await signOut(auth);
    const second = await (googleFirst ? emailSignIn(email) : googleSignIn(email));
    assert.equal(second.uid, uid);
    await signOut(auth);
  });
}

// These tests exercise the local Emulator plus the native SDK, not real mail delivery,
// production expiry timing, production abuse limits, or OAuth provider validation.
test('a link cannot sign in a different recipient and remains usable by its owner', async () => {
  const email = `p2-recipient-${Date.now()}@example.com`;
  const link = await requestEmailLink(email);
  await assert.rejects(signInWithEmailLink(auth, `wrong-${email}`, link), (error) =>
    ['auth/invalid-email', 'auth/invalid-action-code'].includes(error.code)
  );
  assert.equal(auth.currentUser, null);
  const result = await signInWithEmailLink(auth, email, link);
  assert.equal(result.user.email, email);
});

test('a consumed link cannot authenticate again after signing out', async () => {
  const email = `p2-replay-${Date.now()}@example.com`;
  const link = await requestEmailLink(email);
  await signInWithEmailLink(auth, email, link);
  await signOut(auth);
  await assert.rejects(signInWithEmailLink(auth, email, link), {
    code: 'auth/invalid-action-code',
  });
  assert.equal(auth.currentUser, null);
});

test('a tampered code cannot authenticate or consume the original valid link', async () => {
  const email = `p2-tampered-${Date.now()}@example.com`;
  const link = await requestEmailLink(email);
  const tampered = new URL(link);
  tampered.searchParams.set('oobCode', 'invalid-synthetic-code');
  await assert.rejects(signInWithEmailLink(auth, email, tampered.href), {
    code: 'auth/invalid-action-code',
  });
  assert.equal(auth.currentUser, null);
  assert.equal((await signInWithEmailLink(auth, email, link)).user.email, email);
});

test('the SDK rejects a tenant mismatch before authenticating', async () => {
  const email = `p2-tenant-${Date.now()}@example.com`;
  const link = await requestEmailLink(email);
  const mismatched = new URL(link);
  mismatched.searchParams.set('tenantId', 'synthetic-other-tenant');
  await assert.rejects(signInWithEmailLink(auth, email, mismatched.href), {
    code: 'auth/tenant-id-mismatch',
  });
  assert.equal(auth.currentUser, null);
  assert.equal((await signInWithEmailLink(auth, email, link)).user.email, email);
});
