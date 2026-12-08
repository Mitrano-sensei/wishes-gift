import { expect, test } from 'vitest';
import { DEFAULT_CONSTELLATION_COLOR, eligibleStars, hexToRgb, randomLayout, resolveConstellations } from './constellations';
import type { Constellation, Star } from './types';

const star = (id: string, author: string | null = null) => ({ id, author }) as Star;
const at = (ms: number | null) => (ms === null ? null : { toMillis: () => ms });
const doc = (id: string, ids: string[], extra: Partial<Record<keyof Constellation, unknown>> = {}) =>
  ({
    id,
    name: '',
    color: '#112233',
    author: null,
    stars: ids.map((s, i) => ({ id: s, x: i / 10, y: 0.5 })),
    links: [],
    createdAt: at(0),
    ...extra,
  }) as unknown as Constellation;
const ids = (r: { stars: { id: string }[] }) => r.stars.map((s) => s.id);

const stars = [star('a'), star('b'), star('m1', 'marie'), star('m2', 'marie'), star('p', 'paul')];

test('hexToRgb', () => {
  expect(hexToRgb('#ffd27a')).toBe('255, 210, 122');
  expect(hexToRgb('#000000')).toBe('0, 0, 0');
});

test('missing stars are dropped, and so are their links', () => {
  const [c] = resolveConstellations(stars, [
    doc('c', ['a', 'gone', 'b'], { links: [{ a: 'a', b: 'gone' }, { a: 'a', b: 'b' }] }),
  ]);
  expect(ids(c)).toEqual(['a', 'b']);
  expect(c.links).toEqual([{ a: 'a', b: 'b' }]);
});

test('a friend constellation keeps only that friend’s stars; an author one keeps any', () => {
  const [byMarie] = resolveConstellations(stars, [doc('c', ['a', 'm1', 'p', 'm2'], { author: 'marie' })]);
  expect(ids(byMarie)).toEqual(['m1', 'm2']);
  const [byAuthor] = resolveConstellations(stars, [doc('c', ['a', 'm1', 'p'])]);
  expect(ids(byAuthor)).toEqual(['a', 'm1', 'p']);
});

test('a star in two constellations goes to the oldest; pending ones go last', () => {
  const out = resolveConstellations(stars, [
    doc('pending', ['a', 'p', 'm1'], { createdAt: null }),
    doc('new', ['b', 'm1', 'm2'], { createdAt: at(2) }),
    doc('old', ['a', 'b'], { createdAt: at(1) }),
  ]);
  expect(out.map((c) => [c.id, ids(c)])).toEqual([
    ['old', ['a', 'b']],
    ['new', ['m1', 'm2']],
  ]);
});

test('fewer than 2 stars drops the constellation and frees its star', () => {
  const out = resolveConstellations(stars, [
    doc('old', ['a', 'gone'], { createdAt: at(1) }),
    doc('new', ['a', 'b'], { createdAt: at(2) }),
  ]);
  expect(out.map((c) => [c.id, ids(c)])).toEqual([['new', ['a', 'b']]]);
});

test('links: no self links, no duplicates, positions clamped', () => {
  const [c] = resolveConstellations(stars, [
    doc('c', [], {
      stars: [{ id: 'a', x: -1, y: 2 }, { id: 'b', x: 0.3, y: 0.4 }, { id: 'p', x: NaN, y: 0 }],
      links: [{ a: 'a', b: 'a' }, { a: 'a', b: 'b' }, { a: 'b', b: 'a' }],
    }),
  ]);
  expect(c.stars).toEqual([{ id: 'a', x: 0, y: 1 }, { id: 'b', x: 0.3, y: 0.4 }]);
  expect(c.links).toEqual([{ a: 'a', b: 'b' }]);
});

test('a bad color falls back to the default; name defaults to empty', () => {
  const [c] = resolveConstellations(stars, [doc('c', ['a', 'b'], { color: 'red', name: 3 })]);
  expect(c.rgb).toBe(hexToRgb(DEFAULT_CONSTELLATION_COLOR));
  expect(c.name).toBe('');
  expect(resolveConstellations(stars, [doc('c', ['a', 'b'])])[0].rgb).toBe('17, 34, 51');
});

test('garbage shapes do not throw', () => {
  const bad = [
    doc('1', [], { stars: null, links: 'x' }),
    doc('2', [], { stars: [null, 3, 'a', { id: 1 }, { id: 'a' }], links: [null, 4, { a: 1, b: 2 }] }),
    doc('3', [], { stars: { a: 1 }, createdAt: 'yesterday' }),
  ];
  expect(resolveConstellations(stars, bad)).toEqual([]);
});

// mulberry32: small seeded PRNG
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('randomLayout gives a connected tree inside [0.1, 0.9]', () => {
  for (const n of [1, 2, 5, 12]) {
    const list = Array.from({ length: n }, (_, i) => `s${i}`);
    const { stars: pts, links } = randomLayout(list, seeded(n));
    expect(pts.map((p) => p.id)).toEqual(list);
    for (const p of pts) for (const v of [p.x, p.y]) expect(v >= 0.1 && v <= 0.9).toBe(true);
    expect(links).toHaveLength(n - 1);
    const reached = new Set([list[0]]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const l of links)
        if (reached.has(l.a) !== reached.has(l.b)) {
          reached.add(l.a).add(l.b);
          grew = true;
        }
    }
    expect(reached.size).toBe(n);
  }
});

test('eligibleStars: own stars (any for the author), minus those other constellations hold', () => {
  const others = [doc('c', ['a', 'm1']), doc('dropped', ['m2', 'gone'])];
  expect(ids({ stars: eligibleStars(stars, others, null) })).toEqual(['b', 'm2', 'p']);
  expect(ids({ stars: eligibleStars(stars, others, 'marie') })).toEqual(['m2']);
});
