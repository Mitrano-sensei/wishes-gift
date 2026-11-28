import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { splitChunks } from '../lib/chunks';
import { db } from '../lib/firebase';
import type { Sky, SkyDoc, Sound, SoundDoc } from '../lib/types';

export const MAX_SIZE = 10 * 1024 * 1024;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

type Progress = (done: number, total: number) => void;

/** Writes chunks 0..n-1 one by one (each ~900 KB; a batch could pass the 10 MiB request cap). */
async function writeChunks(soundId: string, file: File, onProgress: Progress): Promise<number> {
  const chunks = splitChunks(new Uint8Array(await file.arrayBuffer()));
  const total = chunks.length;
  onProgress(0, total);
  for (let i = 0; i < total; i++) {
    const data = Bytes.fromUint8Array(chunks[i]);
    await setDoc(doc(db, 'sounds', soundId, 'chunks', String(i)), { data });
    onProgress(i + 1, total);
  }
  return total;
}

// ---- Sounds ----

export async function listSounds(): Promise<Sound[]> {
  const snap = await getDocs(collection(db, 'sounds'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as SoundDoc) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Chunks first, sound doc last: a failed upload never leaves a sound with missing bytes. */
export async function createSound(name: string, file: File, onProgress: Progress): Promise<void> {
  const ref = doc(collection(db, 'sounds'));
  const chunkCount = await writeChunks(ref.id, file, onProgress);
  await setDoc(ref, {
    name,
    mime: file.type,
    chunkCount,
    size: file.size,
    createdAt: serverTimestamp(),
  });
}

/** Chunks and sound doc in one atomic batch. The admin blocks this while a star uses the sound. */
export async function removeSound(id: string): Promise<void> {
  const snap = await getDocs(collection(db, 'sounds', id, 'chunks'));
  const batch = writeBatch(db);
  for (const d of snap.docs) batch.delete(d.ref);
  batch.delete(doc(db, 'sounds', id));
  await batch.commit();
}

// ---- Skies ----

export async function listSkies(): Promise<Sky[]> {
  const snap = await getDocs(collection(db, 'skies'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as SkyDoc) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createSky(slug: string, name: string): Promise<void> {
  if (slug.length < 2 || slug.length > 40 || !SLUG_RE.test(slug)) {
    throw new Error('lien invalide (2 à 40 caractères : a-z, 0-9 et tirets)');
  }
  const ref = doc(db, 'skies', slug);
  await runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) throw new Error('Ce lien existe déjà');
    tx.set(ref, { name, createdAt: serverTimestamp() });
  });
}

export async function renameSky(slug: string, name: string): Promise<void> {
  await updateDoc(doc(db, 'skies', slug), { name });
}

/** Stars and sky doc in one batch. Sounds are kept. */
export async function removeSky(slug: string): Promise<void> {
  const snap = await getDocs(collection(db, 'skies', slug, 'stars'));
  const batch = writeBatch(db);
  for (const d of snap.docs) batch.delete(d.ref);
  batch.delete(doc(db, 'skies', slug));
  await batch.commit();
}

// ---- Stars ----

export async function createStar(
  slug: string,
  title: string,
  message: string,
  soundId: string | null,
): Promise<void> {
  await setDoc(doc(collection(db, 'skies', slug, 'stars')), {
    title,
    message,
    soundId,
    createdAt: serverTimestamp(),
  });
}

export async function updateStar(
  slug: string,
  id: string,
  title: string,
  message: string,
  soundId: string | null,
): Promise<void> {
  await updateDoc(doc(db, 'skies', slug, 'stars', id), { title, message, soundId });
}

export async function removeStar(slug: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'skies', slug, 'stars', id));
}
