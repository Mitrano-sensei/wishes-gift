import { expect, test, vi } from 'vitest';

vi.mock('./firebase', () => ({ db: {} }));
const { slugFromUrl, safeAudioMime, safeImageMime } = await import('./stars');

test('slugFromUrl returns "" for malformed or nested paths', () => {
  const at = (pathname: string) => (vi.stubGlobal('location', { pathname }), slugFromUrl());
  expect(at('/Marie/')).toBe('marie');
  for (const bad of ['/%', '/marie/x', '/']) expect(at(bad)).toBe('');
  vi.unstubAllGlobals();
});

test('blob types come from a fixed list, never a type a browser would run as a page', () => {
  for (const ok of ['image/webp', 'image/jpeg', 'image/gif']) expect(safeImageMime(ok)).toBe(ok);
  for (const bad of ['image/svg+xml', 'text/html', '']) expect(safeImageMime(bad)).toBe('image/jpeg');
  for (const ok of ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/webm']) expect(safeAudioMime(ok)).toBe(ok);
  for (const bad of ['text/html', 'audio/mpeg,text/html', 'image/svg+xml', '']) expect(safeAudioMime(bad)).toBe('audio/mpeg');
});
