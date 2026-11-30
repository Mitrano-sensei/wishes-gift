import { expect, test } from 'vitest';
import { CHUNK_SIZE, joinChunks, splitChunks } from './chunks';

test('split then shuffled join gives back the original bytes', () => {
  const original = new Uint8Array(12 * CHUNK_SIZE);
  for (let i = 0; i < original.length; i++) original[i] = (i * 31 + (i >> 10)) & 0xff;

  const chunks = splitChunks(original).map((data, i) => ({ id: String(i), data }));
  expect(chunks).toHaveLength(12);
  for (let i = chunks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chunks[i], chunks[j]] = [chunks[j], chunks[i]];
  }

  expect(joinChunks(chunks)).toEqual(original);
});
