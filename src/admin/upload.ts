import {
  Bytes,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { splitChunks } from '../lib/chunks';
import { db } from '../lib/firebase';
import type { Star } from '../lib/types';

export const MAX_SIZE = 10 * 1024 * 1024;

type Progress = (done: number, total: number) => void;

/** Writes chunks 0..n-1 one by one (each ~900 KB; a batch could pass the 10 MiB request cap). */
async function writeChunks(id: string, file: File, onProgress: Progress): Promise<number> {
  const chunks = splitChunks(new Uint8Array(await file.arrayBuffer()));
  const total = chunks.length;
  onProgress(0, total);
  for (let i = 0; i < total; i++) {
    const data = Bytes.fromUint8Array(chunks[i]);
    await setDoc(doc(db, 'stars', id, 'chunks', String(i)), { data });
    onProgress(i + 1, total);
  }
  return total;
}

/** Deletes chunks >= fromIndex, plus the star doc in the same atomic batch when withDoc is set. */
async function deleteChunks(id: string, fromIndex = 0, withDoc = false): Promise<void> {
  const snap = await getDocs(collection(db, 'stars', id, 'chunks'));
  const batch = writeBatch(db);
  for (const d of snap.docs) if (Number(d.id) >= fromIndex) batch.delete(d.ref);
  if (withDoc) batch.delete(doc(db, 'stars', id));
  await batch.commit();
}

/** Chunks first, star doc last: a failed upload never leaves a visible broken star. */
export async function createStar(
  title: string,
  message: string,
  file: File,
  onProgress: Progress,
): Promise<void> {
  const ref = doc(collection(db, 'stars'));
  const chunkCount = await writeChunks(ref.id, file, onProgress);
  await setDoc(ref, {
    title,
    message,
    audioMime: file.type,
    chunkCount,
    audioSize: file.size,
    createdAt: serverTimestamp(),
  });
}

export async function updateStar(
  star: Star,
  title: string,
  message: string,
  file: File | undefined,
  onProgress: Progress,
): Promise<void> {
  if (!file) {
    await updateDoc(doc(db, 'stars', star.id), { title, message });
    return;
  }
  // shortcut: overwrites chunks in place, so a failed replacement breaks this star's audio; re-upload to fix.
  const chunkCount = await writeChunks(star.id, file, onProgress);
  await updateDoc(doc(db, 'stars', star.id), {
    title,
    message,
    audioMime: file.type,
    chunkCount,
    audioSize: file.size,
  });
  await deleteChunks(star.id, chunkCount);
}

/** One batch: Firestore applies it all or nothing, so no star is left without its audio. */
export async function removeStar(id: string): Promise<void> {
  await deleteChunks(id, 0, true);
}
