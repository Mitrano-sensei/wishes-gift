import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';

const AUTHOR = 'T5NMsRr53Od9DJQAbsFRXwYuHtW2'; // must match isAuthor() in firestore.rules

// Runs only inside the emulator: `npm run test:rules` (needs Java 21).
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('firestore.rules', () => {
  let env: RulesTestEnvironment;
  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-ciel',
      firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    });
  });
  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'friends/marie'), { sky: 'a', username: 'marie' });
      await setDoc(doc(db, 'friends/paul'), { sky: 'a', username: 'paul' });
      await setDoc(doc(db, 'skies/a/stars/byAuthor'), { title: 't', author: null });
      await setDoc(doc(db, 'skies/a/stars/byPaul'), { title: 't', author: 'paul' });
      await setDoc(doc(db, 'skies/a/stars/byMarie'), { title: 't', author: 'marie' });
      await setDoc(doc(db, 'skies/b/stars/s'), { title: 't', author: null });
      await setDoc(doc(db, 'sounds/b1'), { sky: 'b' });
      await setDoc(doc(db, 'sounds/b1/chunks/0'), { data: 1 });
      await setDoc(doc(db, 'sounds/orphan/chunks/0'), { data: 1 });
    });
  });

  test('a friend of sky A cannot write to sky B', async () => {
    const db = as('marie');
    await assertFails(setDoc(doc(db, 'skies/b/stars/new'), { title: 't', author: 'marie' }));
    await assertFails(updateDoc(doc(db, 'skies/b/stars/s'), { title: 'x' }));
    await assertFails(deleteDoc(doc(db, 'skies/b/stars/s')));
  });

  test('a friend signs new stars with their own username only', async () => {
    const db = as('marie');
    await assertSucceeds(setDoc(doc(db, 'skies/a/stars/n1'), { title: 't', author: 'marie' }));
    await assertFails(setDoc(doc(db, 'skies/a/stars/n2'), { title: 't', author: 'paul' }));
    await assertFails(setDoc(doc(db, 'skies/a/stars/n3'), { title: 't', author: null }));
  });

  test('a friend edits or deletes only their own stars, and cannot change the author', async () => {
    const db = as('marie');
    await assertSucceeds(updateDoc(doc(db, 'skies/a/stars/byMarie'), { title: 'x' }));
    await assertFails(updateDoc(doc(db, 'skies/a/stars/byMarie'), { author: 'paul' }));
    await assertFails(updateDoc(doc(db, 'skies/a/stars/byAuthor'), { title: 'x' }));
    await assertFails(updateDoc(doc(db, 'skies/a/stars/byPaul'), { title: 'x' }));
    await assertFails(deleteDoc(doc(db, 'skies/a/stars/byAuthor')));
    await assertFails(deleteDoc(doc(db, 'skies/a/stars/byPaul')));
    await assertSucceeds(deleteDoc(doc(db, 'skies/a/stars/byMarie')));
  });

  test('an ex-friend is denied', async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'friends/marie')));
    const db = as('marie');
    await assertFails(setDoc(doc(db, 'skies/a/stars/n1'), { title: 't', author: 'marie' }));
    await assertFails(deleteDoc(doc(db, 'skies/a/stars/byMarie')));
  });

  test('a friend deletes orphan chunks, but not chunks of another sky’s sound', async () => {
    const db = as('marie');
    await assertSucceeds(deleteDoc(doc(db, 'sounds/orphan/chunks/0')));
    await assertFails(deleteDoc(doc(db, 'sounds/b1/chunks/0')));
  });

  test('the author writes anywhere; a stranger nowhere', async () => {
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'skies/b/stars/s')));
    await assertFails(setDoc(doc(as('stranger'), 'skies/a/stars/n1'), { title: 't', author: null }));
  });
});
