import { expect, test } from 'vitest';
import { isEmptyHtml } from './richtext';

test('isEmptyHtml treats an empty Quill editor as empty', () => {
  expect(isEmptyHtml('<p></p>')).toBe(true);
  expect(isEmptyHtml('<p><br></p><p>&nbsp;</p>')).toBe(true);
  expect(isEmptyHtml('<p><strong>x</strong></p>')).toBe(false);
});
