# Plan: a less crowded sky on small screens

Goal: a sky with many stars stays airy and pretty on a phone. Four changes, all in `src/lib/sky.ts` (plus a hint in `src/App.svelte`):

1. Star size, glow and link distances scale with the screen.
2. Fewer filler stars when message stars already fill the view.
3. The gold reading chain shows only the recent part of the path.
4. When the stars do not fit on one screen, the sky becomes a wrapped world larger than the screen, explored by dragging.

Do the steps in order. Each step ends with `npm run check && npm test` green and a look at the app at 390×844 (phone) and 1280×800 (desktop) in the dev server.

## Decisions

- **Scale by screen, not by device.** One factor from the viewport area, so a small desktop window gets the same treatment as a phone. No user-agent checks.
- **The world grows only when needed.** Its size comes from how many things it must hold. A sky that fits today keeps `W === w`, `H === h`, and must behave exactly as now: no pan, no hint, same seams.
- **The world is a torus.** Stars already wrap at the screen edges; the world wraps the same way, so panning never hits an edge and needs no clamping or inertia.
- **Layers pan at different rates.** Message stars and constellations live in the world and pan 1:1. Fillers stay in a screen-sized torus and pan by `z` (far ones move less). The background (gradient + nebulae) does not pan at all: it is the infinitely far layer. Meteor, ring and pointer stay in screen space.
- **Tap acts on pointer up.** A press becomes a tap only if the finger moved less than `TAP_SLOP` px; otherwise it is a drag. This applies whether or not the world is pannable, so there is one input path.
- **No pan while zoomed** on a constellation. Drag is ignored while `focus` is set.
- **Out of scope:** pinch zoom, pan inertia, keyboard panning, a minimap. Add later only if asked.

## Constants

```ts
const REF_AREA = 1280 * 800;       // screen the current sizes were tuned on
const MIN_SCALE = 0.65;            // smallest star/link scale, for phones
const AREA_PER_ITEM = 14000;       // px² of sky per free message star (~118 px apart); tune by eye
const GROUP_ITEMS = 4;             // a constellation counts as this many items
const MAX_WORLD = 3;               // world side at most 3× the screen side
const TAP_SLOP = 8;                // px a press may move and still count as a tap
const CHAIN_SHOW = 8;              // gold segments visible, the oldest fading out
```

## Steps

### 1. Scale stars and links with the screen

- Add `let scale = 1`, set in `resize()`: `scale = Math.min(1, Math.max(MIN_SCALE, Math.sqrt((w * h) / REF_AREA)))`.
- Apply it at draw time, not in `makeStar`, so a resize just works (same rule as `place()`):
  - message star core radius: `s.r * scale * pulse`; glow radius: `s.r * 6 * scale * pulse`.
  - filler radius: `s.r * Math.max(0.8, scale)` (they are already tiny; do not let them vanish).
  - link thresholds: `MSG_LINK * scale` and `FILLER_LINK * scale` in the link loop. This matters most: at 180 px on a 390 px wide screen, nearly every message star links to its neighbors.
- Do **not** scale `HIT_RADIUS` (24 px is already the floor for a finger) or `RING_RADIUS`.
- Test (`src/lib/sky.test.ts`): with `innerWidth: 390, innerHeight: 844`, two message stars 150 px apart draw no link between them; at 800×600 (the current stub) they do. The stub's `strokes` array already records stroke styles.

### 2. Fewer fillers when message stars fill the view

- Fillers are counted in `resize()` today and never revisited. Move the filler-count block into a function `fitFillers()` and call it from `resize()` and from `setMessageStars()`.
- New target: message stars expected on one screen, subtracted from the area-based target:

  ```ts
  const inView = messageCount * (w * h) / (W * H); // W, H from step 4; equal to w, h until then
  const target = Math.max(15, Math.min(220, Math.round((w * h) / 8500 - inView)));
  ```

  `messageCount` counts all message stars, constellation ones included.
- Keep the existing add/drop logic unchanged.
- Test: 800×600 with 0 message stars gives the same filler count as today (56); with 40 message stars it gives fewer, never under 15.

### 3. Show only the recent part of the gold chain

- In the chain loop of `draw()`, segment `i` (from `chain[i - 1]` to `chain[i]`) has age `chain.length - 1 - i`. Skip it when `age >= CHAIN_SHOW`; otherwise multiply its alpha by `1 - age / CHAIN_SHOW`.
- The newest segment keeps its fade-in (`chainT0`) on top of that.
- `chain` itself is unchanged: `markOpened` still appends, the order still means reading order.
- Update the existing test "opened stars are chained by a faint gold line" if its alpha assertion changes, and add one: with 12 opened stars, only 8 gold segments are stroked.

### 4. A world larger than the screen, explored by dragging

This is the big step. Read the whole of `sky.ts` before starting: `sx`/`sy`, `place()`, `hit()` and the focus camera all assume screen coordinates today.

#### 4a. World size

- Add `let W = 0, H = 0` (world size) and `let panX = 0, panY = 0` (world point at the screen's top-left).
- Export a pure helper for testing:

  ```ts
  /** World scale factor: 1 when everything fits on one screen. */
  export function worldScale(items: number, w: number, h: number): number {
    return Math.min(MAX_WORLD, Math.max(1, Math.sqrt((items * AREA_PER_ITEM) / (w * h))));
  }
  ```

  `items` = free message stars + `GROUP_ITEMS` × constellations shown.
- `fitWorld()`: computes `f = worldScale(...)`, sets `W = w * f`, `H = h * f`, and rescales message-star and group positions from the old world size to the new one (same proportional rule `resize()` uses today). Call it from `resize()` (after `w`, `h` change, in place of the message-star part of the current rescale) and at the end of `setMessageStars()` (before `place()`).
- New message stars (`makeStar('message')`) spawn in `rand(0, W)`, `rand(0, H)`; new groups in `[half, W - half]`. Fillers keep `rand(0, w)`, `rand(0, h)`.
- `wrap(o)` takes the domain: `wrap(o, W, H)` for message stars, `wrap(o, w, h)` for fillers and nebulae.
- Groups bounce inside `[half, W - half]` × `[half, H - half]` in `place()` instead of the screen.
- Test `worldScale`: 0 items gives 1; a phone (390×844) with 23 items gives about 1; with 60 items gives > 1; with 1000 items gives `MAX_WORLD`.

#### 4b. World to view mapping

- Export a pure helper:

  ```ts
  /**
   * Maps a world coordinate to a view coordinate in [-m, size - m).
   * m = min(margin, size - view), so the visible [0, view] always lies inside the range:
   * with size === view (no world), m = 0 and this is today's plain wrap.
   */
  export function toView(v: number, pan: number, size: number, view: number, margin: number): number {
    const m = Math.min(margin, size - view);
    return mod(v - pan + m, size) - m;
  }
  ```

  The margin keeps a star just off the left/top edge at a small negative coordinate instead of at `size - ε`, so its links and its constellation do not pop at the seam. Use `margin = Math.max(MSG_LINK * scale, groupHalf + GROUP_PAD)`.
- Test `toView`: `size === view` gives `mod(v - pan, size)` for any margin; with `size = 2 * view`, a point just left of `pan` maps to a small negative number; the result is always in `[-m, size - m)`.

#### 4c. Draw positions

- Free message stars: `toView(s.x, panX, W, w, M)` (+ parallax term, which is 0 for `z = 1`).
- Fillers: `mod(s.x - panX * s.z, w)` (+ parallax), screen torus, panned by depth.
- Groups: `place()` computes each group's view center `toView(g.x, panX, W, w, M)` / same for y, stores it on the group (new fields `vcx`, `vcy`; `vx`/`vy` are taken by velocity), and writes members' **view** positions into `m.s.x`/`m.s.y` as it does today. The focus easing moves `vcx`/`vcy` toward the screen center instead of `g.x`/`g.y`.
- `sx`/`sy`: group members already hold view coords, so they keep today's code path; the unfocused-group branch uses `g.vcx`/`g.vcy` as the origin `o`.
- Focus camera: the "rest of the sky spreads away" wrap becomes `toView`-style over the world: `mod(cam.x + (o - cam.fx) * cam.k + m, W) - m` with the same `m` rule, so off-screen world stars stay off-screen instead of folding into view. With `W === w` this is today's formula.
- Culling: skip the arc/gradient for a star whose view position is outside `[-glow, w + glow]` × `[-glow, h + glow]`. In the link loop, the existing `dx`/`dy` early-outs already skip far pairs; additionally skip pairs where both ends are off-screen.
- `hit()`: compare the pointer to free message stars' **view** positions (`toView`), not `s.x`. Group members are already in view coords.

#### 4d. Drag to pan

- Replace the act-on-`pointerdown` logic:
  - `pointerdown`: record `press = { x, y, id: e.pointerId, moved: false }`; call `canvas.setPointerCapture(e.pointerId)` so a drag off the canvas still ends cleanly. Keep `setPointer(e)` for mouse only.
  - `pointermove` while `press`: once `Math.hypot(dx, dy) > TAP_SLOP`, set `moved = true`, hide the pointer star (`pointer = null`). While `moved` and not `focus` and the world is larger than the screen, `panX = mod(panX - deltaX, W)`, `panY = mod(panY - deltaY, H)` using the delta since the last move. If not pannable, a drag only drives the pointer star, as today.
  - `pointerup`: if `press` and not `moved`, run today's `onDown` body (hit, ring, focus, unfocus). Clear `press`.
  - `pointercancel`: clear `press` and the pointer.
- Mouse hover (cursor style, pointer star) is unchanged when no button is down.
- While paused (`!running`), ignore all of this, as today.
- Tests in `sky.test.ts`: the `click()` helper dispatches only `pointerdown`; make it dispatch `pointerdown` then `pointerup` at the same point, and give the stub canvas a no-op `setPointerCapture`. Existing tests should then pass unchanged. Add:
  - a press that moves 20 px before `pointerup` does not open a star;
  - with a world larger than the screen (phone size, many stars), a drag of 100 px shifts a star's hit position by 100 px (click at the old spot misses, click at the new one hits);
  - while zoomed, a drag does not pan.

#### 4e. Hint in `App.svelte`

- `createSky` gets an optional `onPannable?: (p: boolean) => void`, called from `fitWorld()` when `W > w || H > h` changes value.
- `App.svelte` shows a small line `Glisse pour explorer le ciel` at the bottom, after the intro (`entered`), when pannable. It fades out after 5 s or on the first `pointerdown` anywhere, and is not shown again in the same visit. Style it like the existing focus bar text; `pointer-events: none`.

## Checks before asking to ship

- `npm run check`, `npm test` green.
- In the dev server at 390×844 with a sky of ~50 stars and 2 constellations: stars do not overlap, links are sparse, the hint shows, dragging pans with no visible seam or popping links, a tap opens a star, a drag does not, zoom on a constellation and back still work and do not pan.
- At 1280×800 with ~20 stars: no pan, no hint, looks as before apart from the shorter gold chain.
- Rotate the phone (resize): no jump beyond today's proportional rescale.
