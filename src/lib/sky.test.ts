import { afterEach, expect, test, vi } from 'vitest';
import { createSky, groupSide, toView, worldScale } from './sky';

// Minimal browser stubs: a 2D context that accepts any call and records it.
function setup(reduced: boolean, innerWidth = 800, innerHeight = 600) {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // every star spawns at the screen center
  const win = Object.assign(new EventTarget(), {
    innerWidth,
    innerHeight,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: reduced }),
  });
  const strokes: unknown[] = [];
  const calls: unknown[][] = [];
  const ctx: object = new Proxy(
    {},
    {
      get: (_, k) => (...args: unknown[]) => (calls.push([k, ...args]), { addColorStop() {} }),
      set: (_, k, v) => (k === 'strokeStyle' && strokes.push(v), true),
    },
  );
  const makeCanvas = () =>
    Object.assign(new EventTarget(), { style: {}, getContext: () => ctx, setPointerCapture() {} });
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
  const pointer = (type: string, clientX: number, clientY: number, pointerType = 'mouse') =>
    canvas.dispatchEvent(Object.assign(new Event(type), { clientX, clientY, pointerType, pointerId: 1 }));
  const click = (clientX = 400, clientY = 300) => {
    pointer('pointerdown', clientX, clientY);
    pointer('pointerup', clientX, clientY);
  };
  // A finger press at (x, y), moved by (dx, dy), then released.
  const drag = (x: number, y: number, dx: number, dy: number) => {
    pointer('pointerdown', x, y, 'touch');
    pointer('pointermove', x + dx, y + dy, 'touch');
    pointer('pointerup', x + dx, y + dy, 'touch');
  };
  // Runs n animation frames, 50 ms apart.
  const frames = (n: number) => {
    const t0 = performance.now();
    for (let i = 1; i <= n; i++) frame?.(t0 + i * 50);
  };
  return { sky, onStarClick, onFocus, click, drag, frames, strokes, calls };
}

// Segments drawn, as [x1, y1, x2, y2], from moveTo/lineTo pairs.
function lines(calls: unknown[][]) {
  const out: number[][] = [];
  let from: number[] = [];
  for (const [k, x, y] of calls as [string, number, number][]) {
    if (k === 'moveTo') from = [x, y];
    else if (k === 'lineTo') out.push([...from, x, y]);
  }
  return out;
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

test.each([
  [390, 844, false],
  [1280, 800, true],
])('at %i×%i, message stars 150 px apart are linked: %s', (width, height, linked) => {
  const { sky, calls } = setup(false, width, height);
  sky.pause();
  // b spawns on the diagonal from a (the screen center), 150 px away.
  vi.mocked(Math.random).mockReturnValue(0.5 + 150 / Math.hypot(width, height));
  calls.length = 0;
  sky.setMessageStars([{ id: 'a', opened: false }, { id: 'b', opened: false }]);
  const long = lines(calls).filter(([x1, y1, x2, y2]) => Math.abs(Math.hypot(x2 - x1, y2 - y1) - 150) < 1);
  expect(long.length > 0).toBe(linked);
  sky.destroy();
});

test('fewer fillers when message stars fill the view, never under 15', () => {
  const { sky, calls } = setup(false);
  sky.pause();
  // Fillers are the only stars drawn under 1 px.
  const fillers = () => calls.filter(([k, , , r]) => k === 'arc' && (r as number) < 1).length;
  const msgs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, opened: false }));
  calls.length = 0;
  sky.setMessageStars([]);
  expect(fillers()).toBe(56);
  calls.length = 0;
  sky.setMessageStars(msgs(40));
  expect(fillers()).toBeLessThan(56);
  expect(fillers()).toBeGreaterThanOrEqual(15);
  calls.length = 0;
  sky.setMessageStars(msgs(1000));
  expect(fillers()).toBe(15);
  sky.destroy();
});

test('only the last 8 segments of the gold chain are drawn', () => {
  const { sky, strokes } = setup(false);
  sky.pause();
  strokes.length = 0;
  sky.setMessageStars(Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, opened: true })));
  // Links between opened stars are gold too, but at 0.6: the chain is at most 0.25.
  const chain = strokes.map(String).filter((s) => s.startsWith('rgba(255, 210, 122, ') && parseFloat(s.slice(20)) <= 0.25);
  expect(chain).toHaveLength(8);
  sky.destroy();
});

test('worldScale is 1 until the stars need more room than one screen, at most 3', () => {
  expect(worldScale(0, 390, 844)).toBe(1);
  expect(worldScale(23, 390, 844)).toBeCloseTo(1, 0);
  expect(worldScale(60, 390, 844)).toBeGreaterThan(1);
  expect(worldScale(1000, 390, 844)).toBe(3);
});

test('toView is a plain wrap without a world, and keeps a star just off the left edge negative', () => {
  for (const v of [-50, 0, 120, 799, 1700]) expect(toView(v, 30, 800, 800, 100)).toBe((((v - 30) % 800) + 800) % 800);
  expect(toView(95, 100, 1600, 800, 100)).toBe(-5);
  for (let v = -2000; v < 2000; v += 37) {
    const x = toView(v, 300, 1600, 800, 100);
    expect(x).toBeGreaterThanOrEqual(-100);
    expect(x).toBeLessThan(1500);
  }
});

test('a press that moves before release does not open a star', () => {
  const { sky, onStarClick, drag } = setup(true);
  drag(400, 300, 20, 0);
  expect(onStarClick).not.toHaveBeenCalled();
  sky.destroy();
});

// On a phone, 60 free stars and Orion (64 items) need a world ~1.65× the screen. Every star and Orion
// spawn at the world center, which is on screen before any pan.
function phoneWorld(reduced: boolean) {
  const t = setup(reduced, 390, 844);
  const free = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, opened: false }));
  t.sky.setMessageStars([...free, { id: 'a', opened: false }, { id: 'b', opened: false }], [orion]);
  const f = worldScale(64, 390, 844);
  return { ...t, cx: 195 * f, cy: 422 * f };
}

test('in a world larger than the screen, a drag pans the sky', () => {
  const { sky, onStarClick, click, drag, frames, cx, cy } = phoneWorld(true);
  drag(200, 200, -100, 0);
  frames(1); // Orion's stars take their new place on the next frame
  click(cx, cy);
  expect(onStarClick).not.toHaveBeenCalled();
  click(cx - 100, cy);
  expect(onStarClick).toHaveBeenCalledTimes(1);
  sky.destroy();
});

test('while zoomed, a drag does not pan', () => {
  const { sky, onStarClick, onFocus, click, drag, cx, cy } = phoneWorld(true);
  // Orion's box reaches 25.75 px right of its center (b at +9.75, then the padding); free stars are 25 px away.
  click(cx + 25, cy);
  expect(onFocus).toHaveBeenLastCalledWith(orion);
  drag(200, 200, -100, 0);
  sky.unfocus();
  click(cx, cy);
  expect(onStarClick).toHaveBeenCalledTimes(1);
  sky.destroy();
});

test('groupSide keeps constellations readable on phones without changing large screens', () => {
  expect(groupSide(1280, 800)).toBe(200); // 0.25 of min side, as before
  expect(groupSide(390, 844)).toBe(150); // floor instead of 97.5
  expect(groupSide(300, 300)).toBe(120); // floor capped at 0.4 of min side
});
