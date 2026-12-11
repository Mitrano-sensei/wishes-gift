import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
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
      await setDoc(doc(db, 'skies/a/stars/byMarie/image/0'), { data: 1 });
      await setDoc(doc(db, 'skies/a/stars/byPaul/image/0'), { data: 1 });
      await setDoc(doc(db, 'skies/a/stars/byAuthor/image/0'), { data: 1 });
      await setDoc(doc(db, 'skies/b/stars/s/image/0'), { data: 1 });
      await setDoc(doc(db, 'skies/a/constellations/byMarie'), { name: '', author: 'marie' });
      await setDoc(doc(db, 'skies/a/constellations/byAuthor'), { name: '', author: null });
      await setDoc(doc(db, 'skies/b/constellations/c'), { name: '', author: null });
      await setDoc(doc(db, 'sounds/b1'), { sky: 'b' });
      await setDoc(doc(db, 'sounds/b1/chunks/0'), { data: 1 });
      await setDoc(doc(db, 'sounds/a1'), { sky: 'a' });
      await setDoc(doc(db, 'sounds/a1/chunks/0'), { data: 1 });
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

  test('a friend deletes orphan chunks, but not chunks of an existing sound', async () => {
    const db = as('marie');
    await assertSucceeds(deleteDoc(doc(db, 'sounds/orphan/chunks/0')));
    await assertFails(deleteDoc(doc(db, 'sounds/a1/chunks/0')));
    await assertFails(deleteDoc(doc(db, 'sounds/b1/chunks/0')));
  });

  test('a friend adds and lists sounds of their own sky only, and never deletes one', async () => {
    const db = as('marie');
    const bySky = (sky: string) => getDocs(query(collection(db, 'sounds'), where('sky', '==', sky)));
    await assertSucceeds(bySky('a'));
    await assertFails(bySky('b'));
    await assertSucceeds(setDoc(doc(db, 'sounds/new/chunks/0'), { data: 1 }));
    await assertSucceeds(setDoc(doc(db, 'sounds/new'), { sky: 'a' }));
    await assertFails(setDoc(doc(db, 'sounds/n2'), { sky: 'b' }));
    // An extra chunk would break the sound's chunkCount check everywhere.
    await assertFails(setDoc(doc(db, 'sounds/a1/chunks/12'), { data: 1 }));
    await assertFails(deleteDoc(doc(db, 'sounds/a1')));
    await assertFails(updateDoc(doc(db, 'sounds/a1'), { sky: 'b' }));
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'sounds/b1')));
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'sounds/b1/chunks/0')));
  });

  test('a friend creates a star and its image in one batch in their own sky', async () => {
    const db = as('marie');
    const ok = writeBatch(db);
    ok.set(doc(db, 'skies/a/stars/n1'), { title: 't', author: 'marie' });
    ok.set(doc(db, 'skies/a/stars/n1/image/0'), { data: 1 });
    await assertSucceeds(ok.commit());
    const forged = writeBatch(db);
    forged.set(doc(db, 'skies/a/stars/n2'), { title: 't', author: 'paul' });
    forged.set(doc(db, 'skies/a/stars/n2/image/0'), { data: 1 });
    await assertFails(forged.commit());
  });

  test('a friend sets and deletes the image of their own star only', async () => {
    const db = as('marie');
    await assertSucceeds(setDoc(doc(db, 'skies/a/stars/byMarie/image/0'), { data: 2 }));
    await assertSucceeds(deleteDoc(doc(db, 'skies/a/stars/byMarie/image/0')));
    for (const path of ['skies/a/stars/byPaul/image/0', 'skies/a/stars/byAuthor/image/0', 'skies/b/stars/s/image/0']) {
      await assertFails(setDoc(doc(db, path), { data: 2 }));
      await assertFails(deleteDoc(doc(db, path)));
    }
  });

  test('a friend deletes their star and its image in one batch', async () => {
    const db = as('marie');
    const batch = writeBatch(db);
    batch.delete(doc(db, 'skies/a/stars/byMarie'));
    batch.delete(doc(db, 'skies/a/stars/byMarie/image/0'));
    await assertSucceeds(batch.commit());
  });

  test('an ex-friend cannot touch images', async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'friends/marie')));
    const db = as('marie');
    await assertFails(setDoc(doc(db, 'skies/a/stars/byMarie/image/0'), { data: 2 }));
    await assertFails(deleteDoc(doc(db, 'skies/a/stars/byMarie/image/0')));
  });

  test('anyone reads images; a stranger cannot write one; the author can', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'skies/a/stars/byPaul/image/0')));
    await assertFails(setDoc(doc(as('stranger'), 'skies/a/stars/byPaul/image/0'), { data: 2 }));
    await assertSucceeds(setDoc(doc(as(AUTHOR), 'skies/b/stars/s/image/0'), { data: 2 }));
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'skies/a/stars/byPaul/image/0')));
  });

  test('a friend signs new constellations with their own username, in their own sky only', async () => {
    const db = as('marie');
    await assertSucceeds(setDoc(doc(db, 'skies/a/constellations/n1'), { name: '', author: 'marie' }));
    await assertFails(setDoc(doc(db, 'skies/a/constellations/n2'), { name: '', author: 'paul' }));
    await assertFails(setDoc(doc(db, 'skies/a/constellations/n3'), { name: '', author: null }));
    await assertFails(setDoc(doc(db, 'skies/b/constellations/n4'), { name: '', author: 'marie' }));
  });

  test('a friend edits or deletes only their own constellations, and cannot change the author', async () => {
    const db = as('marie');
    await assertSucceeds(updateDoc(doc(db, 'skies/a/constellations/byMarie'), { name: 'x' }));
    await assertFails(updateDoc(doc(db, 'skies/a/constellations/byMarie'), { author: 'paul' }));
    await assertFails(updateDoc(doc(db, 'skies/a/constellations/byMarie'), { author: null }));
    await assertFails(updateDoc(doc(db, 'skies/a/constellations/byAuthor'), { name: 'x' }));
    await assertFails(deleteDoc(doc(db, 'skies/a/constellations/byAuthor')));
    await assertFails(updateDoc(doc(db, 'skies/b/constellations/c'), { name: 'x' }));
    await assertFails(deleteDoc(doc(db, 'skies/b/constellations/c')));
    await assertSucceeds(deleteDoc(doc(db, 'skies/a/constellations/byMarie')));
  });

  test('an ex-friend cannot touch constellations', async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'friends/marie')));
    const db = as('marie');
    await assertFails(setDoc(doc(db, 'skies/a/constellations/n1'), { name: '', author: 'marie' }));
    await assertFails(updateDoc(doc(db, 'skies/a/constellations/byMarie'), { name: 'x' }));
    await assertFails(deleteDoc(doc(db, 'skies/a/constellations/byMarie')));
  });

  test('anyone reads constellations; a stranger cannot write one; the author can', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'skies/a/constellations/byMarie')));
    await assertFails(setDoc(doc(as('stranger'), 'skies/a/constellations/n1'), { name: '', author: null }));
    await assertFails(deleteDoc(doc(as('stranger'), 'skies/a/constellations/byAuthor')));
    await assertSucceeds(updateDoc(doc(as(AUTHOR), 'skies/a/constellations/byMarie'), { name: 'x' }));
    await assertSucceeds(setDoc(doc(as(AUTHOR), 'skies/b/constellations/n1'), { name: '', author: null }));
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'skies/b/constellations/c')));
  });

  test('the author writes anywhere; a stranger nowhere', async () => {
    await assertSucceeds(deleteDoc(doc(as(AUTHOR), 'skies/b/stars/s')));
    await assertFails(setDoc(doc(as('stranger'), 'skies/a/stars/n1'), { title: 't', author: null }));
  });
});
