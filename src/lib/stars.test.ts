import { expect, test, vi } from 'vitest';

vi.mock('./firebase', () => ({ db: {} }));
const { slugFromUrl } = await import('./stars');

test('slugFromUrl returns "" for malformed or nested paths', () => {
  const at = (pathname: string) => (vi.stubGlobal('location', { pathname }), slugFromUrl());
  expect(at('/Marie/')).toBe('marie');
  for (const bad of ['/%', '/marie/x', '/']) expect(at(bad)).toBe('');
  vi.unstubAllGlobals();
});
