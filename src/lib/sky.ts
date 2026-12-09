import { HEX_RE, type ResolvedConstellation } from './constellations';

export interface SkyStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'filler' | 'message';
  id?: string;
  opened: boolean;
  phase: number;
  /** Depth, 0.3 (far) to 1 (near). Message stars and the pointer are always 1. */
  z: number;
  /** RGB triplet, like WHITE. */
  tint: string;
  /** Set on constellation stars: they move with their group and link only within it. */
  group?: Group;
}

/** A constellation drawn as one rigid shape. */
interface Group {
  c: ResolvedConstellation;
  /** Center in the world, px. Bounces off the world edges instead of wrapping, so the shape never splits. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Center on screen, set by place(): the world center seen through the pan, eased to the middle when focused. */
  vcx: number;
  vcy: number;
  members: { s: SkyStar; x: number; y: number }[]; // x, y in [0, 1]
  links: { a: SkyStar; b: SkyStar; glow: number }[]; // glow 0..1, toward 1 once both ends are opened
}

export interface SkyCanvas {
  /**
   * Opened stars are chained in list order, so pass them in the order they were opened.
   * Constellations come resolved (resolveConstellations); their stars must be in `stars`.
   */
  setMessageStars(stars: { id: string; opened: boolean }[], constellations?: ResolvedConstellation[]): void;
  /** Leaves the zoomed view (animated). No-op when not zoomed. */
  unfocus(): void;
  markOpened(id: string): void;
  /** Background gradient, center then edge; anything not `#rrggbb` falls back to the default. */
  setColors(colors?: string[]): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}

const GOLD = '255, 210, 122'; // #ffd27a
const WHITE = '255, 255, 255';
const BLUE = '200, 220, 255';
const WARM = '255, 230, 200';
const MSG_LINK = 180;
const FILLER_LINK = 90;
const HIT_RADIUS = 24;
const PARALLAX = 20; // px shift of the farthest star at the screen edge
const METEOR_LIFE = 0.8; // s
const RING_MS = 400;
const RING_RADIUS = 60;
const CLICK_DELAY = 250; // ms, so the ring shows before the modal opens
const CHAIN_FADE_MS = 1000;
const CHAIN_SHOW = 8; // gold segments visible, the oldest fading out
const CHAIN_MAX = 0.4; // of min(w, h): longer segments are skipped, they cross the screen after a wrap
const GROUP_SIZE = 0.25; // of min(w, h): side of a constellation's unit square in the sky
const GROUP_MIN = 150; // px: floor for that side, so phones do not shrink constellations to a dot
const GROUP_MAX = 0.4; // of min(w, h): cap on the floor, for very small screens
const ZOOM_SIZE = 0.7; // same, when focused
const FOCUS_DY = 0.04; // of h: focused constellation sits a bit low, under the name and back button
const FOCUS_MS = 900;
const GROUP_PAD = 16; // px around a constellation's stars that still counts as a click on it
const REF_AREA = 1280 * 800; // screen the star sizes and link distances were tuned on
const MIN_SCALE = 0.65; // smallest star/link scale, for phones
const AREA_PER_ITEM = 14000; // px² of sky per free message star (~118 px apart); tune by eye
const GROUP_ITEMS = 4; // a constellation counts as this many items
const MAX_WORLD = 3; // world side at most 3× the screen side
const TAP_SLOP = 8; // px a press may move and still count as a tap
export const DEFAULT_COLORS: [string, string] = ['#0b1030', '#000000'];

/** Validated sky colors: the doc is public data, and a bad value would make addColorStop throw. */
export function skyColors(c?: unknown): [string, string] {
  return Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'string' && HEX_RE.test(x))
    ? [c[0], c[1]]
    : [...DEFAULT_COLORS];
}

const mod = (v: number, m: number) => ((v % m) + m) % m;

/** Side in px of a constellation's unit square in the sky. */
export function groupSide(w: number, h: number): number {
  const m = Math.min(w, h);
  return Math.max(GROUP_SIZE * m, Math.min(GROUP_MIN, GROUP_MAX * m));
}

/** World scale factor: 1 when everything fits on one screen. */
export function worldScale(items: number, w: number, h: number): number {
  return Math.min(MAX_WORLD, Math.max(1, Math.sqrt((items * AREA_PER_ITEM) / (w * h))));
}

/**
 * Maps a world coordinate to a view coordinate in [-m, size - m).
 * m = min(margin, size - view), so the visible [0, view] always lies inside the range:
 * with size === view (no world), m = 0 and this is today's plain wrap.
 */
export function toView(v: number, pan: number, size: number, view: number, margin: number): number {
  const m = Math.min(margin, size - view);
  return mod(v - pan + m, size) - m;
}

const BG_REBUILD = 5; // s between background rebuilds, nebulae move < 1 px meanwhile

interface Nebula {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rf: number; // radius as a fraction of max(w, h)
  color: string;
}

export function createSky(
  canvas: HTMLCanvasElement,
  {
    onStarClick,
    onFocus,
    onPannable,
  }: {
    onStarClick: (id: string) => void;
    /** Called with the constellation when zooming in, and with null when the zoom-out starts. */
    onFocus?: (c: ResolvedConstellation | null) => void;
    /** Called when the sky starts or stops being larger than the screen, so it can be dragged. */
    onPannable?: (pannable: boolean) => void;
  },
): SkyCanvas {
  const ctx = canvas.getContext('2d')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedScale = reduced ? 0.25 : 1;
  let w = 0;
  let h = 0;
  // Star size and link distance factor: 1 on a large screen, down to MIN_SCALE on a phone.
  let scale = 1;
  // World: the torus message stars and constellations live in. Same as the screen unless they need more room.
  let W = 0;
  let H = 0;
  // World point at the screen's top-left.
  let panX = 0;
  let panY = 0;
  let pannable = false;
  // How far past the left/top edge a world star still maps to a negative view coordinate, see toView.
  let margin = 0;
  // A press is a tap until it moves more than TAP_SLOP px, then a drag. x, y: where the pan has caught up
  // to, so the press point until it becomes a drag.
  let press: { x: number; y: number; id: number; moved: boolean } | null = null;
  let stars: SkyStar[] = [];
  let raf = 0;
  let running = false;
  let last = 0;
  // Cursor (or finger) acts as a drawn-only message star: links, never moves, never clickable.
  let pointer: SkyStar | null = null;
  // Smoothed parallax offset, -1..1 on each axis.
  let px = 0;
  let py = 0;
  let meteor: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let nextMeteor = 0;
  let ring: { x: number; y: number; t0: number; color: string } | null = null;
  let clickTimer: ReturnType<typeof setTimeout> | undefined;
  const bg = document.createElement('canvas');
  const bgCtx = bg.getContext('2d')!;
  let bgAge = 0;
  let nebulae: Nebula[] = [];
  let colors = DEFAULT_COLORS;
  // Opened message stars in the order they were opened, linked as a gold constellation.
  let chain: SkyStar[] = [];
  let chainT0 = -Infinity; // fade-in start of the newest segment
  let groups: Group[] = [];
  // Zoom on one constellation: p is linear progress, eased when used; target 0 means zooming out.
  let focus: { g: Group; p: number; target: 0 | 1 } | null = null;
  // Camera while focused, set by place(): the rest of the sky spreads away from the focused
  // constellation by k around its center (fx, fy), which moves to (x, y), and dims.
  let cam: { g: Group; fx: number; fy: number; x: number; y: number; k: number; dim: number } | null = null;

  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const ease = (p: number) => p * p * (3 - 2 * p);
  const colorOf = (s: SkyStar) => (s.kind === 'message' && s.opened ? GOLD : s.tint);
  const viewX = (x: number) => toView(x, panX, W, w, margin);
  const viewY = (y: number) => toView(y, panY, H, h, margin);
  // Draw position. Constellation stars hold theirs in x/y (place()); free message stars map from the world;
  // fillers live in a screen-sized torus that pans less when far, and shift with the pointer, more when far.
  // The camera applies to all but the focused constellation: the rest spreads away, wrapped in its own torus.
  // Wrap before scaling (pick the copy the zoomed camera sees), else copies w apart stream back in from the far edge.
  // Other constellations stay one block (offset from their center), so they never wrap apart.
  const sx = (s: SkyStar) => {
    const x = (s.group ? s.x : s.kind === 'filler' ? mod(s.x - panX * s.z, w) : viewX(s.x)) + px * (1 - s.z) * PARALLAX;
    if (!cam || s.group === cam.g) return x;
    const o = s.group ? s.group.vcx : x;
    return cam.k * toView(o, cam.fx - cam.x / cam.k, s.kind === 'filler' ? w : W, w / cam.k, margin / cam.k) + (x - o) * cam.k;
  };
  const sy = (s: SkyStar) => {
    const y = (s.group ? s.y : s.kind === 'filler' ? mod(s.y - panY * s.z, h) : viewY(s.y)) + py * (1 - s.z) * PARALLAX;
    if (!cam || s.group === cam.g) return y;
    const o = s.group ? s.group.vcy : y;
    return cam.k * toView(o, cam.fy - cam.y / cam.k, s.kind === 'filler' ? h : H, h / cam.k, margin / cam.k) + (y - o) * cam.k;
  };

  function makeStar(kind: SkyStar['kind'], id?: string, opened = false): SkyStar {
    const z = kind === 'message' ? 1 : rand(0.3, 1);
    const speed = (kind === 'message' ? 6 : 12) * speedScale * z; // px per second
    const angle = rand(0, Math.PI * 2);
    const roll = Math.random();
    return {
      x: rand(0, kind === 'message' ? W : w),
      y: rand(0, kind === 'message' ? H : h),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      // Fillers keep at least half their size so far ones stay visible.
      r: kind === 'message' ? rand(2.6, 3.4) : rand(0.6, 1.6) * (0.5 + 0.5 * z),
      kind,
      id,
      opened,
      phase: rand(0, Math.PI * 2),
      z,
      tint: kind === 'message' || roll < 0.7 ? WHITE : roll < 0.85 ? BLUE : WARM,
    };
  }

  function makeNebula(color: string): Nebula {
    const speed = rand(3, 6) / 60 * speedScale; // a few px per minute
    const angle = rand(0, Math.PI * 2);
    return { x: rand(0, w), y: rand(0, h), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, rf: rand(0.4, 0.6), color };
  }

  // Sky gradient plus nebulae, at CSS resolution: everything in it is soft, so upscaling is invisible.
  function buildBg() {
    bgAge = 0;
    bg.width = Math.max(1, w); // drawImage throws on a 0-size canvas
    bg.height = Math.max(1, h);
    const sky = bgCtx.createRadialGradient(w / 2, h * 0.7, 0, w / 2, h * 0.7, Math.max(w, h) * 0.8);
    sky.addColorStop(0, colors[0]);
    sky.addColorStop(1, colors[1]);
    bgCtx.fillStyle = sky;
    bgCtx.fillRect(0, 0, w, h);
    const m = Math.max(w, h);
    for (const n of nebulae) {
      const r = n.rf * m;
      // Wrap like stars: draw every copy that reaches the screen.
      for (const ox of [-w, 0, w]) {
        for (const oy of [-h, 0, h]) {
          const x = n.x + ox;
          const y = n.y + oy;
          if (x + r < 0 || x - r > w || y + r < 0 || y - r > h) continue;
          const g = bgCtx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(${n.color}, 0.04)`);
          g.addColorStop(1, `rgba(${n.color}, 0)`);
          bgCtx.fillStyle = g;
          bgCtx.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
    }
  }

  function wrap(o: { x: number; y: number }, ww: number, hh: number) {
    if (o.x < 0) o.x += ww;
    else if (o.x > ww) o.x -= ww;
    if (o.y < 0) o.y += hh;
    else if (o.y > hh) o.y -= hh;
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const prevW = w || window.innerWidth;
    const prevH = h || window.innerHeight;
    w = window.innerWidth;
    h = window.innerHeight;
    scale = Math.min(1, Math.max(MIN_SCALE, Math.sqrt((w * h) / REF_AREA)));
    margin = Math.max(MSG_LINK * scale, groupSide(w, h) / 2 + GROUP_PAD);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const s of [...stars.filter((s) => s.kind === 'filler'), ...nebulae]) {
      s.x = (s.x / prevW) * w;
      s.y = (s.y / prevH) * h;
    }
    fitWorld();
    if (!nebulae.length) nebulae = ['150, 90, 220', '60, 180, 170', '150, 90, 220'].map(makeNebula);
    fitFillers();
    buildBg();
    if (!running) draw(last);
  }

  // World size from what it must hold. Message stars and constellations keep their place proportionally.
  function fitWorld() {
    const free = stars.filter((s) => s.kind === 'message' && !s.group);
    const f = worldScale(free.length + GROUP_ITEMS * groups.length, w, h);
    const prevW = W || w * f;
    const prevH = H || h * f;
    W = w * f;
    H = h * f;
    for (const o of [...free, ...groups]) {
      o.x = (o.x / prevW) * W;
      o.y = (o.y / prevH) * H;
    }
    // A sky that fits does not pan: a turned screen torus would let a constellation straddle its edge.
    panX = f > 1 ? (panX / prevW) * W : 0;
    panY = f > 1 ? (panY / prevH) * H : 0;
    if (pannable === f > 1) return;
    pannable = f > 1;
    onPannable?.(pannable);
  }

  // ~120 fillers on a 1280×800 screen, scaled by area, minus the message stars expected on one screen.
  function fitFillers() {
    const fillers = stars.filter((s) => s.kind === 'filler');
    const inView = ((stars.length - fillers.length) * (w * h)) / (W * H); // message stars on one screen
    const target = Math.max(15, Math.min(220, Math.round((w * h) / 8500 - inView)));
    if (fillers.length < target) {
      for (let i = fillers.length; i < target; i++) stars.push(makeStar('filler'));
    } else if (fillers.length > target) {
      const drop = new Set(fillers.slice(target));
      stars = stars.filter((s) => !drop.has(s));
    }
  }

  function spawnMeteor() {
    const speed = rand(600, 900);
    const dir = Math.random() < 0.5 ? 1 : -1; // rightward or leftward
    const angle = rand(0.35, 0.9); // below the horizontal, radians
    const top = Math.random() < 0.5;
    meteor = {
      x: top ? rand(0, w) : dir > 0 ? 0 : w,
      y: top ? 0 : rand(0, h / 2),
      vx: Math.cos(angle) * speed * dir,
      vy: Math.sin(angle) * speed,
      life: METEOR_LIFE,
    };
  }

  // Small random steering keeps paths wandering.
  function drift(o: { x: number; y: number; vx: number; vy: number }, z: number, cap: number, dt: number) {
    o.vx += rand(-1, 1) * 4 * dt * speedScale * z;
    o.vy += rand(-1, 1) * 4 * dt * speedScale * z;
    const sp = Math.hypot(o.vx, o.vy);
    if (sp > cap) {
      o.vx = (o.vx / sp) * cap;
      o.vy = (o.vy / sp) * cap;
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
  }

  // Writes the draw position of constellation stars into s.x/s.y, so hit() and the ring work unchanged.
  // Sizes come from w and h each time, so a resize just works.
  function place() {
    const size = groupSide(w, h);
    const zoom = Math.max(size, ZOOM_SIZE * Math.min(w, h));
    const half = size / 2;
    cam = null;
    for (const g of groups) {
      if (g.x < half || g.x > W - half) g.vx = g.x < half ? Math.abs(g.vx) : -Math.abs(g.vx);
      if (g.y < half || g.y > H - half) g.vy = g.y < half ? Math.abs(g.vy) : -Math.abs(g.vy);
      g.x = Math.min(W - half, Math.max(half, g.x));
      g.y = Math.min(H - half, Math.max(half, g.y));
      const e = focus?.g === g ? ease(focus.p) : 0;
      const ox = viewX(g.x);
      const oy = viewY(g.y);
      g.vcx = ox + (w / 2 - ox) * e;
      g.vcy = oy + (h / 2 + FOCUS_DY * h - oy) * e;
      const side = size + (zoom - size) * e;
      if (focus?.g === g) cam = { g, fx: ox, fy: oy, x: g.vcx, y: g.vcy, k: side / size, dim: 1 - 0.75 * e };
      for (const m of g.members) {
        m.s.x = g.vcx + (m.x - 0.5) * side;
        m.s.y = g.vcy + (m.y - 0.5) * side;
      }
    }
  }

  function step(dt: number) {
    const maxSpeed = 14 * speedScale;
    for (const s of stars) {
      if (s.group) continue; // placed with its constellation
      drift(s, s.z, (s.kind === 'message' ? maxSpeed * 0.5 : maxSpeed) * s.z, dt);
      if (s.kind === 'filler') wrap(s, w, h);
      else wrap(s, W, H);
    }
    const fade = (dt * 1000) / CHAIN_FADE_MS;
    for (const g of groups) {
      if (g !== focus?.g) drift(g, 1, maxSpeed * 0.5, dt);
      for (const l of g.links) l.glow = l.a.opened && l.b.opened ? Math.min(1, l.glow + fade) : Math.max(0, l.glow - fade);
    }
    if (focus) {
      focus.p = Math.min(1, Math.max(0, focus.p + ((focus.target ? dt : -dt) * 1000) / FOCUS_MS));
      if (!focus.p && !focus.target) focus = null;
    }

    for (const n of nebulae) {
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      wrap(n, w, h);
    }
    bgAge += dt;
    if (bgAge > BG_REBUILD) buildBg();

    if (reduced) return;
    const k = Math.min(1, dt * 3);
    px += ((pointer ? (pointer.x - w / 2) / (w / 2) : 0) - px) * k;
    py += ((pointer ? (pointer.y - h / 2) / (h / 2) : 0) - py) * k;

    if (meteor) {
      meteor.x += meteor.vx * dt;
      meteor.y += meteor.vy * dt;
      meteor.life -= dt;
      if (meteor.life <= 0) meteor = null;
    } else if ((nextMeteor -= dt) <= 0) {
      spawnMeteor();
      nextMeteor = rand(8, 20);
    }
  }

  function draw(t: number) {
    const time = t / 1000;
    place();
    const dim = cam?.dim ?? 1;
    ctx.drawImage(bg, 0, 0, w, h);

    // Links: O(n²), fine for ~150 stars. Constellation stars link only within their constellation.
    // The pointer is hidden while zoomed.
    const linked = pointer && !focus ? [...stars, pointer] : stars;
    // The pointer is already in screen space: sx/sy would map it through the pan as a world star.
    const xs = linked.map((s) => (s === pointer ? s.x : sx(s)));
    const ys = linked.map((s) => (s === pointer ? s.y : sy(s)));
    for (let i = 0; i < linked.length; i++) {
      const a = linked[i];
      if (a.group) continue;
      const ax = xs[i];
      const ay = ys[i];
      for (let j = i + 1; j < linked.length; j++) {
        const b = linked[j];
        if (b.group) continue;
        const both = a.kind === 'message' && b.kind === 'message';
        const th = (both ? MSG_LINK : FILLER_LINK) * scale;
        const bx = xs[j];
        const dx = ax - bx;
        if (dx > th || dx < -th) continue;
        const by = ys[j];
        const dy = ay - by;
        if (dy > th || dy < -th) continue;
        // Both ends past the same screen edge: the segment cannot show.
        if ((ax < 0 && bx < 0) || (ax > w && bx > w) || (ay < 0 && by < 0) || (ay > h && by > h)) continue;
        const d = Math.hypot(dx, dy);
        if (d >= th) continue;
        const alpha = (both ? 1 - d / th : (1 - d / th) * 0.35) * 0.6 * dim;
        const ca = colorOf(a);
        const cb = colorOf(b);
        // Gradients only on message/pointer links: filler links are many, and flat white is cheaper.
        if ((a.kind === 'message' || b.kind === 'message') && ca !== cb) {
          const g = ctx.createLinearGradient(ax, ay, bx, by);
          g.addColorStop(0, `rgba(${ca}, ${alpha})`);
          g.addColorStop(1, `rgba(${cb}, ${alpha})`);
          ctx.strokeStyle = g;
        } else {
          ctx.strokeStyle = `rgba(${a.kind === 'message' ? ca : WHITE}, ${alpha})`;
        }
        ctx.lineWidth = both ? 1 : 0.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }

    const maxLen = CHAIN_MAX * Math.min(w, h);
    ctx.lineWidth = 0.8;
    for (let i = Math.max(1, chain.length - CHAIN_SHOW); i < chain.length; i++) {
      const age = chain.length - 1 - i;
      const ax = sx(chain[i - 1]);
      const ay = sy(chain[i - 1]);
      const bx = sx(chain[i]);
      const by = sy(chain[i]);
      if (Math.hypot(ax - bx, ay - by) > maxLen) continue;
      const fade = i === chain.length - 1 ? Math.min(1, Math.max(0, (t - chainT0) / CHAIN_FADE_MS)) : 1;
      ctx.strokeStyle = `rgba(${GOLD}, ${0.25 * fade * dim * (1 - age / CHAIN_SHOW)})`;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Constellation lines: faint until both ends are opened, then in full color.
    for (const g of groups) {
      const focused = g === cam?.g;
      ctx.lineWidth = focused ? 1.6 : 1.2;
      for (const l of g.links) {
        ctx.strokeStyle = `rgba(${g.c.rgb}, ${(0.18 + 0.62 * l.glow) * (focused ? 1 : dim)})`;
        ctx.beginPath();
        ctx.moveTo(sx(l.a), sy(l.a));
        ctx.lineTo(sx(l.b), sy(l.b));
        ctx.stroke();
      }
    }

    for (const s of stars) {
      const d = cam && s.group !== cam.g ? dim : 1;
      const x = sx(s);
      const y = sy(s);
      const pulse = 1 + 0.15 * Math.sin(time * 1.4 + s.phase);
      // Fillers are already tiny: never shrink them much. Message stars: the radius of their glow.
      const r = s.kind === 'filler' ? s.r * Math.max(0.8, scale) : s.r * 6 * scale * pulse;
      if (x < -r || x > w + r || y < -r || y > h + r) continue; // off screen
      if (s.kind === 'filler') {
        const alpha = (0.55 + 0.45 * Math.sin(time * 1.7 + s.phase)) * (0.4 + 0.6 * s.z) * d;
        ctx.fillStyle = `rgba(${s.tint}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const color = colorOf(s);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${color}, ${0.55 * d})`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(${color}, ${d})`;
        ctx.beginPath();
        ctx.arc(x, y, s.r * scale * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (meteor) {
      const tx = meteor.x - meteor.vx * 0.12;
      const ty = meteor.y - meteor.vy * 0.12;
      const g = ctx.createLinearGradient(meteor.x, meteor.y, tx, ty);
      g.addColorStop(0, `rgba(${WHITE}, ${(meteor.life / METEOR_LIFE) * dim})`);
      g.addColorStop(1, `rgba(${WHITE}, 0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(meteor.x, meteor.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    if (ring) {
      const p = (t - ring.t0) / RING_MS;
      if (p >= 1) ring = null;
      else if (p >= 0) {
        ctx.strokeStyle = `rgba(${ring.color}, ${0.8 * (1 - p)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, RING_RADIUS * p, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (pointer && !focus) {
      const g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 8);
      g.addColorStop(0, `rgba(${WHITE}, 0.8)`);
      g.addColorStop(0.25, `rgba(${WHITE}, 0.5)`);
      g.addColorStop(1, `rgba(${WHITE}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function frame(t: number) {
    // Clamp dt so a backgrounded tab doesn't teleport stars.
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (running) step(dt);
    draw(t);
    // After pause(), keep drawing (frozen stars) until the opening ring ends.
    raf = running || ring ? requestAnimationFrame(frame) : 0;
  }

  /** Zoomed: a star of the focused constellation. Otherwise a free message star, else a constellation. */
  function hit(x: number, y: number): SkyStar | Group | undefined {
    const nearest = (list: SkyStar[]) => {
      let best: SkyStar | undefined;
      let bestD = HIT_RADIUS;
      for (const s of list) {
        // Constellation stars hold their view position, free ones live in the world.
        const d = s.group ? Math.hypot(s.x - x, s.y - y) : Math.hypot(viewX(s.x) - x, viewY(s.y) - y);
        if (d <= bestD) {
          best = s;
          bestD = d;
        }
      }
      return best;
    };
    if (focus) return focus.target ? nearest(focus.g.members.map((m) => m.s)) : undefined;
    const inBox = (g: Group) => {
      const xs = g.members.map((m) => m.s.x);
      const ys = g.members.map((m) => m.s.y);
      return (
        x >= Math.min(...xs) - GROUP_PAD &&
        x <= Math.max(...xs) + GROUP_PAD &&
        y >= Math.min(...ys) - GROUP_PAD &&
        y <= Math.max(...ys) + GROUP_PAD
      );
    };
    return (
      nearest(stars.filter((s) => s.kind === 'message' && !s.group)) ??
      groups.find((g) => inBox(g) || nearest(g.members.map((m) => m.s)))
    );
  }

  function setPointer(e: PointerEvent) {
    pointer = {
      x: e.clientX,
      y: e.clientY,
      vx: 0,
      vy: 0,
      r: 2,
      kind: 'message',
      opened: false,
      phase: 0,
      z: 1,
      tint: WHITE,
    };
  }

  function tap(e: PointerEvent) {
    const s = hit(e.clientX, e.clientY);
    if (!s) return void (focus?.target && sky.unfocus()); // empty sky leaves the zoom
    if ('c' in s) {
      focus = { g: s, p: reduced ? 1 : 0, target: 1 };
      onFocus?.(s.c);
      return;
    }
    if (!s.id) return;
    const id = s.id;
    if (reduced) return onStarClick(id);
    ring = { x: sx(s), y: sy(s), t0: performance.now(), color: colorOf(s) };
    clickTimer = setTimeout(() => {
      clickTimer = undefined;
      onStarClick(id);
    }, CLICK_DELAY);
  }

  // A press acts on release, as a tap, unless it became a drag.
  const onDown = (e: PointerEvent) => {
    if (!running) return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
    canvas.setPointerCapture(e.pointerId); // a drag off the canvas still ends cleanly
    if (e.pointerType === 'mouse') setPointer(e);
  };
  const onMove = (e: PointerEvent) => {
    if (!running) return;
    if (press?.id === e.pointerId) {
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (Math.hypot(dx, dy) > TAP_SLOP) press.moved = true;
      // A drag pans a world larger than the screen (not while zoomed). Otherwise it drives the pointer star.
      if (press.moved && pannable) {
        pointer = null;
        if (!focus) {
          panX = mod(panX - dx, W);
          panY = mod(panY - dy, H);
        }
        press.x = e.clientX;
        press.y = e.clientY;
        return;
      }
    }
    setPointer(e);
    if (e.pointerType === 'mouse') canvas.style.cursor = hit(e.clientX, e.clientY) ? 'pointer' : 'default';
  };
  const onLeave = () => {
    pointer = null;
    press = null;
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') pointer = null;
    if (!press || press.id !== e.pointerId) return;
    const tapped = !press.moved;
    press = null;
    if (tapped && running && !clickTimer) tap(e);
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onLeave);
  window.addEventListener('resize', resize);
  nextMeteor = rand(8, 20);
  resize();

  const sky: SkyCanvas = {
    setMessageStars(list, constellations = []) {
      const keep = new Map(stars.filter((s) => s.kind === 'message').map((s) => [s.id, s]));
      stars = stars.filter((s) => s.kind === 'filler');
      for (const m of list) {
        const existing = keep.get(m.id);
        if (existing) {
          existing.opened = m.opened;
          stars.push(existing);
        } else {
          stars.push(makeStar('message', m.id, m.opened));
        }
      }
      const byId = new Map(stars.filter((s) => s.kind === 'message').map((s) => [s.id, s]));
      for (const s of byId.values()) s.group = undefined;
      // Reuse groups by ID, so a refresh does not make them jump.
      const prev = new Map(groups.map((g) => [g.c.id, g]));
      const half = groupSide(w, h) / 2;
      groups = constellations.map((c) => {
        const angle = rand(0, Math.PI * 2);
        const speed = 6 * speedScale;
        const g: Group = prev.get(c.id) ?? {
          c,
          x: rand(half, W - half),
          y: rand(half, H - half),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          vcx: 0, // set by place()
          vcy: 0,
          members: [],
          links: [],
        };
        g.c = c;
        g.members = c.stars.flatMap((m) => {
          const s = byId.get(m.id);
          return s ? [{ s, x: m.x, y: m.y }] : [];
        });
        for (const m of g.members) m.s.group = g;
        g.links = c.links.flatMap((l) => {
          const a = byId.get(l.a);
          const b = byId.get(l.b);
          return a && b ? [{ a, b, glow: a.opened && b.opened ? 1 : 0 }] : [];
        });
        return g;
      });
      if (focus && !groups.includes(focus.g)) {
        if (focus.target) onFocus?.(null);
        focus = null;
      } else if (focus?.target) onFocus?.(focus.g.c); // its name may have changed
      // Constellation stars stay out of the gold reading path.
      chain = stars.filter((s) => s.kind === 'message' && s.opened && !s.group);
      fitWorld();
      fitFillers();
      place();
      if (!running) draw(last);
    },
    markOpened(id) {
      const s = stars.find((x) => x.id === id);
      if (s && !s.opened) {
        s.opened = true;
        if (!s.group) {
          chain.push(s);
          chainT0 = performance.now();
        }
      }
      if (!running) draw(last);
    },
    unfocus() {
      if (!focus?.target) return;
      if (reduced) focus = null;
      else focus.target = 0;
      onFocus?.(null);
      if (!running) draw(last);
    },
    pause() {
      running = false;
      pointer = null;
      // Let a running opening ring finish; frame() stops the loop after it.
      if (!ring) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      canvas.style.cursor = 'default';
    },
    resume() {
      if (running) return;
      running = true;
      last = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    setColors(c) {
      colors = skyColors(c);
      buildBg();
      if (!running) draw(last);
    },
    destroy() {
      clearTimeout(clickTimer);
      clickTimer = undefined;
      ring = null;
      sky.pause();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onLeave);
      window.removeEventListener('resize', resize);
    },
  };
  return sky;
}
