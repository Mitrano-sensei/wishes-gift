import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { splitChunks } from '../lib/chunks';
import { db, firebaseConfig } from '../lib/firebase';
import type { Friend, FriendDoc, Sky, SkyDoc, Sound, SoundDoc } from '../lib/types';

export const MAX_SIZE = 10 * 1024 * 1024;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const USERNAME_RE = /^(?=.{2,20}$)[a-z0-9]+(-[a-z0-9]+)*$/;

export const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
};

/** Some browsers give an empty type for .m4a; fall back to the extension. */
export function audioFile(f: File): File | undefined {
  if (f.type.startsWith('audio/')) return f;
  const type = MIME_BY_EXT[f.name.split('.').pop()?.toLowerCase() ?? ''];
  return type ? new File([f], f.name, { type }) : undefined;
}

/** Validates a picked or recorded file; returns the usable file or a French error message. */
export function checkAudio(f: File): File | string {
  const file = audioFile(f);
  if (!file) return 'Le fichier doit être un audio (mp3, m4a, ogg, webm).';
  if (file.size > MAX_SIZE) return 'Le fichier dépasse 10 Mo.';
  return file;
}

const RECORDING_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

export function pickRecordingMime(isSupported: (type: string) => boolean): string | undefined {
  return RECORDING_TYPES.find(isSupported);
}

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

/** With `sky`, only that sky's sounds (the rules require this query for friends). */
export async function listSounds(sky?: string): Promise<Sound[]> {
  const col = collection(db, 'sounds');
  const snap = await getDocs(sky ? query(col, where('sky', '==', sky)) : col);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as SoundDoc) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Chunks first, sound doc last: a failed upload never leaves a sound with missing bytes. */
export async function createSound(
  name: string,
  file: File,
  onProgress: Progress,
  sky: string | null,
): Promise<string> {
  const ref = doc(collection(db, 'sounds'));
  const chunkCount = await writeChunks(ref.id, file, onProgress);
  await setDoc(ref, {
    name,
    mime: file.type,
    chunkCount,
    size: file.size,
    sky,
    createdAt: serverTimestamp(),
  });
  return ref.id;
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
  author: string | null,
): Promise<void> {
  await setDoc(doc(collection(db, 'skies', slug, 'stars')), {
    title,
    message,
    soundId,
    author,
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

// ---- Friends ----

export function friendEmail(username: string, slug: string): string {
  return `${username}.${slug}@ami.invalid`;
}

export async function getFriend(uid: string): Promise<FriendDoc | undefined> {
  const snap = await getDoc(doc(db, 'friends', uid));
  return snap.exists() ? (snap.data() as FriendDoc) : undefined;
}

export async function listFriends(slug: string): Promise<Friend[]> {
  const snap = await getDocs(query(collection(db, 'friends'), where('sky', '==', slug)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as FriendDoc) }))
    .sort((a, b) => a.username.localeCompare(b.username));
}

/** A secondary app creates the account, so the author's own session is untouched. */
export async function addFriend(slug: string, username: string, password: string): Promise<void> {
  if (!USERNAME_RE.test(username)) {
    throw new Error("nom invalide (2 à 20 caractères : a-z, 0-9 et tirets)");
  }
  const second = initializeApp(firebaseConfig, `friends-${Date.now()}`);
  const auth = getAuth(second);
  try {
    let uid: string;
    try {
      uid = (await createUserWithEmailAndPassword(auth, friendEmail(username, slug), password)).user.uid;
    } catch (e) {
      if ((e as { code?: string }).code === 'auth/email-already-in-use') {
        throw new Error(
          'Nom déjà utilisé : choisissez-en un autre, ou supprimez le compte dans la console Firebase.',
        );
      }
      throw e;
    }
    await signOut(auth);
    await setDoc(doc(db, 'friends', uid), { sky: slug, username, createdAt: serverTimestamp() });
  } finally {
    await deleteApp(second);
  }
}

/** Removes access only: the client SDK cannot delete another user's Auth account. */
export async function removeFriend(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'friends', uid));
}
