import type { Constellation, Star } from './types';

export const HEX_RE = /^#[0-9a-f]{6}$/i;
export const DEFAULT_CONSTELLATION_COLOR = '#9cc4ff';

type Point = { id: string; x: number; y: number };
type Link = { a: string; b: string };

/** '#rrggbb' to the 'r, g, b' triplet the sky canvas uses. */
export function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export interface ResolvedConstellation {
  id: string;
  name: string;
  rgb: string;
  stars: Point[];
  links: Link[];
}

const time = (c: Constellation) => {
  const t = c.createdAt as { toMillis?: () => number } | null | undefined;
  return typeof t?.toMillis === 'function' ? t.toMillis() : Infinity; // pending createdAt goes last
};

/**
 * Keeps only what a constellation may hold, since the rules cannot check it: existing stars,
 * only the friend's own stars in a friend constellation, each star in its oldest constellation.
 * Constellations left with fewer than 2 stars are dropped. Docs are public data: never throws.
 */
export function resolveConstellations(stars: Star[], docs: Constellation[]): ResolvedConstellation[] {
  const authorOf = new Map(stars.map((s) => [s.id, s.author ?? null]));
  const taken = new Set<string>();
  const out: ResolvedConstellation[] = [];
  for (const doc of [...docs].sort((a, b) => time(a) - time(b))) {
    const author = doc.author ?? null;
    const kept: Point[] = [];
    for (const p of (Array.isArray(doc.stars) ? doc.stars : []) as (Partial<Point> | null)[]) {
      const id = p?.id;
      if (typeof id !== 'string' || !authorOf.has(id) || taken.has(id)) continue;
      if (author !== null && authorOf.get(id) !== author) continue;
      if (!Number.isFinite(p!.x) || !Number.isFinite(p!.y)) continue;
      kept.push({ id, x: Math.min(1, Math.max(0, p!.x!)), y: Math.min(1, Math.max(0, p!.y!)) });
      taken.add(id);
    }
    const ids = new Set(kept.map((p) => p.id));
    const seen = new Set<string>();
    const links: Link[] = [];
    for (const l of (Array.isArray(doc.links) ? doc.links : []) as (Partial<Link> | null)[]) {
      const a = l?.a;
      const b = l?.b;
      if (typeof a !== 'string' || typeof b !== 'string' || a === b || !ids.has(a) || !ids.has(b)) continue;
      const key = a < b ? `${a}/${b}` : `${b}/${a}`; // star IDs never hold '/'
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ a, b });
    }
    if (kept.length < 2) {
      for (const p of kept) taken.delete(p.id); // its stars render as free stars, or join a later constellation
      continue;
    }
    const color = typeof doc.color === 'string' && HEX_RE.test(doc.color) ? doc.color : DEFAULT_CONSTELLATION_COLOR;
    out.push({ id: doc.id, name: typeof doc.name === 'string' ? doc.name : '', rgb: hexToRgb(color), stars: kept, links });
  }
  return out;
}

/** Random spot in [0.1, 0.9]², at least `min` away from `taken` when one is found within 200 tries. */
export function freeSpot(taken: { x: number; y: number }[], min: number, rand = Math.random): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let i = 0; i < 200; i++) {
    x = 0.1 + 0.8 * rand();
    y = 0.1 + 0.8 * rand();
    if (taken.every((p) => Math.hypot(p.x - x, p.y - y) >= min)) break;
  }
  return { x, y };
}

/** Scattered positions linked by a minimum spanning tree (Prim, O(n²)): n - 1 links, all connected. */
export function randomLayout(ids: string[], rand = Math.random): { stars: Point[]; links: Link[] } {
  const stars: Point[] = [];
  const min = 0.5 / Math.sqrt(ids.length);
  for (const id of ids) stars.push({ id, ...freeSpot(stars, min, rand) });
  const links: Link[] = [];
  const dist = (i: number, j: number) => Math.hypot(stars[i].x - stars[j].x, stars[i].y - stars[j].y);
  const inTree = stars.map((_, i) => i === 0);
  const best = stars.map((_, i) => dist(0, i));
  const from = stars.map(() => 0);
  for (let k = 1; k < stars.length; k++) {
    let j = -1;
    for (let i = 0; i < stars.length; i++) if (!inTree[i] && (j < 0 || best[i] < best[j])) j = i;
    inTree[j] = true;
    links.push({ a: stars[from[j]].id, b: stars[j].id });
    for (let i = 0; i < stars.length; i++) {
      if (!inTree[i] && dist(i, j) < best[i]) {
        best[i] = dist(i, j);
        from[i] = j;
      }
    }
  }
  return { stars, links };
}

/**
 * Stars that can go in a constellation signed by `author` (null: the site author, who may use any star),
 * minus the stars `others` hold. Uses the resolver, so the editor and the sky always agree.
 */
export function eligibleStars(stars: Star[], others: Constellation[], author: string | null): Star[] {
  const used = new Set(resolveConstellations(stars, others).flatMap((c) => c.stars.map((s) => s.id)));
  return stars.filter((s) => (author === null || s.author === author) && !used.has(s.id));
}
