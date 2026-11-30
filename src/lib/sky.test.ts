import { afterEach, expect, test, vi } from 'vitest';
import { createSky } from './sky';

// Minimal browser stubs: a 2D context that accepts any call.
function setup(reduced: boolean) {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // every star spawns at the screen center
  const win = Object.assign(new EventTarget(), {
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: reduced }),
  });
  const strokes: unknown[] = [];
  const ctx: object = new Proxy(
    {},
    { get: () => () => ({ addColorStop() {} }), set: (_, k, v) => (k === 'strokeStyle' && strokes.push(v), true) },
  );
  const makeCanvas = () => Object.assign(new EventTarget(), { style: {}, getContext: () => ctx });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { createElement: makeCanvas });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const canvas = makeCanvas();
  const onStarClick = vi.fn();
  const sky = createSky(canvas as unknown as HTMLCanvasElement, { onStarClick });
  sky.setMessageStars([{ id: 'a', opened: false }]);
  sky.resume();
  const click = () =>
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: 400, clientY: 300, pointerType: 'mouse' }));
  return { sky, onStarClick, click, strokes };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a click opens the star after the ring delay, ignoring clicks meanwhile', () => {
  const { sky, onStarClick, click } = setup(false);
  click();
  click();
  expect(onStarClick).not.toHaveBeenCalled();
  vi.advanceTimersByTime(250);
  expect(onStarClick).toHaveBeenCalledTimes(1);
  expect(onStarClick).toHaveBeenCalledWith('a');
  sky.destroy();
});

test('with reduced motion a click opens the star immediately', () => {
  const { sky, onStarClick, click } = setup(true);
  click();
  expect(onStarClick).toHaveBeenCalledWith('a');
  sky.destroy();
});

test('destroy cancels a pending click', () => {
  const { sky, onStarClick, click } = setup(false);
  click();
  sky.destroy();
  vi.advanceTimersByTime(250);
  expect(onStarClick).not.toHaveBeenCalled();
});

test('skyColors keeps two hex colors and rejects anything else', async () => {
  const { skyColors, DEFAULT_COLORS } = await import('./sky');
  expect(skyColors(['#112233', '#AABBCC'])).toEqual(['#112233', '#AABBCC']);
  for (const bad of [undefined, null, '#112233', ['#112233'], ['#112233', 'red'], ['#112233', '#123'], [1, 2]])
    expect(skyColors(bad)).toEqual(DEFAULT_COLORS);
});

test('opened stars are chained by a faint gold line', () => {
  const { sky, strokes } = setup(false);
  const chainLine = 'rgba(255, 210, 122, 0.25)';
  sky.pause();
  sky.setMessageStars([{ id: 'a', opened: true }, { id: 'b', opened: false }]);
  expect(strokes).not.toContain(chainLine);
  sky.setMessageStars([{ id: 'a', opened: true }, { id: 'b', opened: true }]);
  expect(strokes).toContain(chainLine);
  sky.destroy();
});
