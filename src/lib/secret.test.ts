import { expect, test, vi } from 'vitest';
import { watchSecret } from './secret';

test('watchSecret calls the callback of the typed word, ignoring inputs', () => {
  const win = new EventTarget();
  vi.stubGlobal('window', win);
  const etoile = vi.fn();
  const ami = vi.fn();
  const stop = watchSecret({ etoile, ami });
  const type = (text: string, target: object | null = null) => {
    for (const key of text) {
      const e = Object.assign(new Event('keydown'), { key });
      Object.defineProperty(e, 'target', { value: target });
      win.dispatchEvent(e);
    }
  };

  type('xami');
  expect(ami).toHaveBeenCalledTimes(1);
  expect(etoile).not.toHaveBeenCalled();
  type('etoile');
  expect(etoile).toHaveBeenCalledTimes(1);
  type('ami', { tagName: 'INPUT' });
  expect(ami).toHaveBeenCalledTimes(1);

  stop();
  vi.unstubAllGlobals();
});
