import { expect, test, vi } from 'vitest';

vi.mock('../lib/firebase', () => ({ db: {}, firebaseConfig: {} }));
const { USERNAME_RE, friendEmail, pickRecordingMime } = await import('./upload');

test('friendEmail and USERNAME_RE', () => {
  expect(friendEmail('marie', 'flavie')).toBe('marie.flavie@ami.invalid');
  for (const bad of ['Marie', 'a', '-x', 'x-', 'a'.repeat(21)]) expect(USERNAME_RE.test(bad)).toBe(false);
  expect(USERNAME_RE.test('marie-2')).toBe(true);
});

test('pickRecordingMime picks the first supported type', () => {
  expect(pickRecordingMime((t) => t === 'audio/mp4' || t.startsWith('audio/ogg'))).toBe('audio/mp4');
  expect(pickRecordingMime(() => false)).toBeUndefined();
});
