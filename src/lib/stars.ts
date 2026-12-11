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

// Object URLs keyed `audio:<soundId>` or `image:<starId>`.
const urls = new Map<string, string>();

async function cachedUrl(key: string, load: () => Promise<Blob>): Promise<string> {
  const cached = urls.get(key);
  if (cached) return cached;
  const url = URL.createObjectURL(await load());
  urls.set(key, url);
  return url;
}

export function forgetUrl(key: string): void {
  const url = urls.get(key);
  if (url) URL.revokeObjectURL(url);
  urls.delete(key);
}

// The rules never check `mime`, and a blob: URL opened in a tab runs with the site's origin:
// a forged 'image/svg+xml' or 'text/html' would run its scripts. So the type comes from a fixed list.
export const safeImageMime = (m: string) => (['image/webp', 'image/jpeg', 'image/gif'].includes(m) ? m : 'image/jpeg');
export const safeAudioMime = (m: string) => (/^audio\/[\w.+-]+$/.test(m) ? m : 'audio/mpeg');

/** Fetch all chunks of a sound, join them into a Blob and return an object URL cached per sound. */
export function loadAudio(sound: Sound): Promise<string> {
  return cachedUrl(`audio:${sound.id}`, async () => {
    const snap = await getDocs(collection(db, 'sounds', sound.id, 'chunks'));
    if (snap.size !== sound.chunkCount) throw new Error('chunks manquants');
    const bytes = joinChunks(
      snap.docs.map((d) => ({ id: d.id, data: (d.data().data as Bytes).toUint8Array() })),
    );
    return new Blob([bytes], { type: safeAudioMime(sound.mime) });
  });
}

/** Fetch a star's image doc and return an object URL cached per star. */
export function loadImage(slug: string, star: Star): Promise<string> {
  return cachedUrl(`image:${star.id}`, async () => {
    if (!star.image) throw new Error('pas d’image');
    const snap = await getDoc(doc(db, 'skies', slug, 'stars', star.id, 'image', '0'));
    if (!snap.exists()) throw new Error('image introuvable');
    const bytes = (snap.data().data as Bytes).toUint8Array();
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: safeImageMime(star.image.mime) });
  });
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
