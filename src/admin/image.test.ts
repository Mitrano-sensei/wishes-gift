import { expect, test } from 'vitest';
import { CHUNK_SIZE } from '../lib/chunks';
import { fitSize, keepsGif } from './image';

test('fitSize keeps the aspect ratio and never upscales', () => {
  expect(fitSize(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  expect(fitSize(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  expect(fitSize(2000, 2000, 1600)).toEqual({ width: 1600, height: 1600 });
});

test('keepsGif only for GIFs that fit one doc', () => {
  expect(keepsGif('image/gif', 1000)).toBe(true);
  expect(keepsGif('image/gif', CHUNK_SIZE)).toBe(true);
  expect(keepsGif('image/gif', CHUNK_SIZE + 1)).toBe(false);
  expect(keepsGif('image/png', 1000)).toBe(false);
});
