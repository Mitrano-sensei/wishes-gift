import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import type { Bytes } from 'firebase/firestore';
import { db } from './firebase';
import type { Star, StarDoc } from './types';

export async function listStars(): Promise<Star[]> {
  const snap = await getDocs(query(collection(db, 'stars'), orderBy('createdAt')));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as StarDoc) }));
}

const audioCache = new Map<string, string>();

/** Fetch all chunks of a star, join them into a Blob and return a cached object URL. */
export async function loadAudio(star: Star): Promise<string> {
  const cached = audioCache.get(star.id);
  if (cached) return cached;
  const snap = await getDocs(collection(db, 'stars', star.id, 'chunks'));
  // Doc IDs are the chunk index as strings; sort numerically.
  const parts = snap.docs
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((d) => (d.data().data as Bytes).toUint8Array() as Uint8Array<ArrayBuffer>);
  if (parts.length !== star.chunkCount) throw new Error('chunks manquants');
  const url = URL.createObjectURL(new Blob(parts, { type: star.audioMime }));
  audioCache.set(star.id, url);
  return url;
}

export function forgetAudio(id: string): void {
  const url = audioCache.get(id);
  if (url) URL.revokeObjectURL(url);
  audioCache.delete(id);
}

const OPENED_KEY = 'ciel-opened';

export function getOpened(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(OPENED_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function saveOpened(id: string): void {
  const set = getOpened();
  set.add(id);
  try {
    localStorage.setItem(OPENED_KEY, JSON.stringify([...set]));
  } catch {
    // private mode: gold state lasts only this visit
  }
}
