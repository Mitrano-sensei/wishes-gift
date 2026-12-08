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
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => ((frame = cb), 1));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const canvas = makeCanvas();
  const onStarClick = vi.fn();
  const onFocus = vi.fn();
  const sky = createSky(canvas as unknown as HTMLCanvasElement, { onStarClick, onFocus });
  sky.setMessageStars([{ id: 'a', opened: false }]);
  sky.resume();
  const click = (clientX = 400, clientY = 300) =>
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX, clientY, pointerType: 'mouse' }));
  // Runs n animation frames, 50 ms apart.
  const frames = (n: number) => {
    const t0 = performance.now();
    for (let i = 1; i <= n; i++) frame?.(t0 + i * 50);
  };
  return { sky, onStarClick, onFocus, click, frames, strokes };
}

// In the sky its center is the screen center (Math.random is 0.5): a at (400, 300), b at (415, 300).
const orion = {
  id: 'c',
  name: 'Orion',
  rgb: '1, 2, 3',
  stars: [{ id: 'a', x: 0.5, y: 0.5 }, { id: 'b', x: 0.6, y: 0.5 }],
  links: [{ a: 'a', b: 'b' }],
};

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

test('a click on a constellation zooms on it, then a click on its star opens it', () => {
  const { sky, onStarClick, onFocus, click, frames } = setup(false);
  sky.setMessageStars([{ id: 'a', opened: false }, { id: 'b', opened: false }], [orion]);
  click();
  expect(onFocus).toHaveBeenCalledWith(orion);
  expect(onStarClick).not.toHaveBeenCalled();
  frames(20); // past the 900 ms zoom
  // Zoomed: side 0.7 * 600 = 420 around (400, 300 + 0.04 * 600), so b is at (442, 324).
  click(442, 324);
  vi.advanceTimersByTime(250);
  expect(onStarClick).toHaveBeenCalledWith('b');
  sky.destroy();
});

test('a click on empty sky while zoomed leaves the zoom', () => {
  const { sky, onFocus, click } = setup(true);
  sky.setMessageStars([{ id: 'a', opened: false }, { id: 'b', opened: false }], [orion]);
  click();
  expect(onFocus).toHaveBeenLastCalledWith(orion);
  click(10, 10);
  expect(onFocus).toHaveBeenLastCalledWith(null);
  sky.destroy();
});

test('constellation stars stay out of the gold chain and links, and link in their own color', () => {
  const { sky, strokes } = setup(false);
  sky.pause();
  sky.setMessageStars([{ id: 'a', opened: true }, { id: 'b', opened: true }], [orion]);
  expect(strokes.some((s) => String(s).startsWith('rgba(255, 210, 122'))).toBe(false);
  expect(strokes.some((s) => String(s).startsWith('rgba(1, 2, 3, '))).toBe(true);
  sky.destroy();
});
