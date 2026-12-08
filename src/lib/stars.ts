import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import type { Bytes } from 'firebase/firestore';
import { joinChunks } from './chunks';
import { db } from './firebase';
import type { Constellation, ConstellationDoc, Sky, SkyDoc, Sound, SoundDoc, Star, StarDoc } from './types';

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Sky slug from the URL: `<base>/flavie` gives `flavie`. Empty string means no sky (also for malformed paths). */
export function slugFromUrl(): string {
  const base = import.meta.env.BASE_URL;
  let path = location.pathname;
  if (path.startsWith(base)) path = path.slice(base.length);
  let slug: string;
  try {
    slug = decodeURIComponent(path).replace(/^\/+|\/+$/g, '').toLowerCase();
  } catch {
    return '';
  }
  return SLUG_RE.test(slug) ? slug : '';
}

export function skyUrl(slug: string): string {
  return location.origin + import.meta.env.BASE_URL + slug;
}

export async function getSky(slug: string): Promise<Sky | undefined> {
  const snap = await getDoc(doc(db, 'skies', slug));
  return snap.exists() ? { id: snap.id, ...(snap.data() as SkyDoc) } : undefined;
}

export async function listStars(slug: string): Promise<Star[]> {
  const snap = await getDocs(query(collection(db, 'skies', slug, 'stars'), orderBy('createdAt')));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as StarDoc) }));
}

export async function listConstellations(slug: string): Promise<Constellation[]> {
  const snap = await getDocs(query(collection(db, 'skies', slug, 'constellations'), orderBy('createdAt')));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as ConstellationDoc) }));
}

export async function getSound(id: string): Promise<Sound> {
  const snap = await getDoc(doc(db, 'sounds', id));
  if (!snap.exists()) throw new Error('son introuvable');
  return { id: snap.id, ...(snap.data() as SoundDoc) };
}

const audioCache = new Map<string, string>();

/** Fetch all chunks of a sound, join them into a Blob and return an object URL cached per sound. */
export async function loadAudio(sound: Sound): Promise<string> {
  const cached = audioCache.get(sound.id);
  if (cached) return cached;
  const snap = await getDocs(collection(db, 'sounds', sound.id, 'chunks'));
  if (snap.size !== sound.chunkCount) throw new Error('chunks manquants');
  const bytes = joinChunks(
    snap.docs.map((d) => ({ id: d.id, data: (d.data().data as Bytes).toUint8Array() })),
  );
  const url = URL.createObjectURL(new Blob([bytes], { type: sound.mime }));
  audioCache.set(sound.id, url);
  return url;
}

export function forgetAudio(id: string): void {
  const url = audioCache.get(id);
  if (url) URL.revokeObjectURL(url);
  audioCache.delete(id);
}

const imageCache = new Map<string, string>();

/** Fetch a star's image doc and return an object URL cached per star. */
export async function loadImage(slug: string, star: Star): Promise<string> {
  const cached = imageCache.get(star.id);
  if (cached) return cached;
  if (!star.image) throw new Error('pas d’image');
  const snap = await getDoc(doc(db, 'skies', slug, 'stars', star.id, 'image', '0'));
  if (!snap.exists()) throw new Error('image introuvable');
  const bytes = (snap.data().data as Bytes).toUint8Array();
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: star.image.mime }));
  imageCache.set(star.id, url);
  return url;
}

export function forgetImage(starId: string): void {
  const url = imageCache.get(starId);
  if (url) URL.revokeObjectURL(url);
  imageCache.delete(starId);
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
