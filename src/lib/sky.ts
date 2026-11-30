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
}

export interface SkyCanvas {
  /** Opened stars are chained in list order, so pass them in the order they were opened. */
  setMessageStars(stars: { id: string; opened: boolean }[]): void;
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
const CHAIN_MAX = 0.4; // of min(w, h): longer segments are skipped, they cross the screen after a wrap
export const DEFAULT_COLORS: [string, string] = ['#0b1030', '#000000'];
const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Validated sky colors: the doc is public data, and a bad value would make addColorStop throw. */
export function skyColors(c?: unknown): [string, string] {
  return Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'string' && HEX_RE.test(x))
    ? [c[0], c[1]]
    : [...DEFAULT_COLORS];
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
  { onStarClick }: { onStarClick: (id: string) => void },
): SkyCanvas {
  const ctx = canvas.getContext('2d')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedScale = reduced ? 0.25 : 1;
  let w = 0;
  let h = 0;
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

  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const colorOf = (s: SkyStar) => (s.kind === 'message' && s.opened ? GOLD : s.tint);
  // Draw position: fillers shift with the pointer, more when far. Stored x/y never change.
  const sx = (s: SkyStar) => s.x + px * (1 - s.z) * PARALLAX;
  const sy = (s: SkyStar) => s.y + py * (1 - s.z) * PARALLAX;

  function makeStar(kind: SkyStar['kind'], id?: string, opened = false): SkyStar {
    const z = kind === 'message' ? 1 : rand(0.3, 1);
    const speed = (kind === 'message' ? 6 : 12) * speedScale * z; // px per second
    const angle = rand(0, Math.PI * 2);
    const roll = Math.random();
    return {
      x: rand(0, w),
      y: rand(0, h),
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

  function wrap(o: { x: number; y: number }) {
    if (o.x < 0) o.x += w;
    else if (o.x > w) o.x -= w;
    if (o.y < 0) o.y += h;
    else if (o.y > h) o.y -= h;
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const prevW = w || window.innerWidth;
    const prevH = h || window.innerHeight;
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const s of [...stars, ...nebulae]) {
      s.x = (s.x / prevW) * w;
      s.y = (s.y / prevH) * h;
    }
    if (!nebulae.length) nebulae = ['150, 90, 220', '60, 180, 170', '150, 90, 220'].map(makeNebula);
    // ~120 fillers on a 1280×800 screen, scaled by area.
    const target = Math.max(40, Math.min(220, Math.round((w * h) / 8500)));
    const fillers = stars.filter((s) => s.kind === 'filler');
    if (fillers.length < target) {
      for (let i = fillers.length; i < target; i++) stars.push(makeStar('filler'));
    } else if (fillers.length > target) {
      const drop = new Set(fillers.slice(target));
      stars = stars.filter((s) => !drop.has(s));
    }
    buildBg();
    if (!running) draw(last);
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

  function step(dt: number) {
    const maxSpeed = 14 * speedScale;
    for (const s of stars) {
      // Small random steering keeps paths wandering.
      s.vx += rand(-1, 1) * 4 * dt * speedScale * s.z;
      s.vy += rand(-1, 1) * 4 * dt * speedScale * s.z;
      const cap = (s.kind === 'message' ? maxSpeed * 0.5 : maxSpeed) * s.z;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > cap) {
        s.vx = (s.vx / sp) * cap;
        s.vy = (s.vy / sp) * cap;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      wrap(s);
    }

    for (const n of nebulae) {
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      wrap(n);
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
    ctx.drawImage(bg, 0, 0, w, h);

    // Links: O(n²), fine for ~150 stars.
    const linked = pointer ? [...stars, pointer] : stars;
    for (let i = 0; i < linked.length; i++) {
      const a = linked[i];
      const ax = sx(a);
      const ay = sy(a);
      for (let j = i + 1; j < linked.length; j++) {
        const b = linked[j];
        const both = a.kind === 'message' && b.kind === 'message';
        const th = both ? MSG_LINK : FILLER_LINK;
        const bx = sx(b);
        const dx = ax - bx;
        if (dx > th || dx < -th) continue;
        const by = sy(b);
        const dy = ay - by;
        if (dy > th || dy < -th) continue;
        const d = Math.hypot(dx, dy);
        if (d >= th) continue;
        const alpha = (both ? 1 - d / th : (1 - d / th) * 0.35) * 0.6;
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
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1];
      const b = chain[i];
      if (Math.hypot(a.x - b.x, a.y - b.y) > maxLen) continue;
      const fade = i === chain.length - 1 ? Math.min(1, Math.max(0, (t - chainT0) / CHAIN_FADE_MS)) : 1;
      ctx.strokeStyle = `rgba(${GOLD}, ${0.25 * fade})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (const s of stars) {
      if (s.kind === 'filler') {
        const alpha = (0.55 + 0.45 * Math.sin(time * 1.7 + s.phase)) * (0.4 + 0.6 * s.z);
        ctx.fillStyle = `rgba(${s.tint}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx(s), sy(s), s.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const color = colorOf(s);
        const pulse = 1 + 0.15 * Math.sin(time * 1.4 + s.phase);
        const glowR = s.r * 6 * pulse;
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, glowR);
        g.addColorStop(0, `rgba(${color}, 0.55)`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, glowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(${color})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (meteor) {
      const tx = meteor.x - meteor.vx * 0.12;
      const ty = meteor.y - meteor.vy * 0.12;
      const g = ctx.createLinearGradient(meteor.x, meteor.y, tx, ty);
      g.addColorStop(0, `rgba(${WHITE}, ${meteor.life / METEOR_LIFE})`);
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

    if (pointer) {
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

  function hit(x: number, y: number): SkyStar | undefined {
    let best: SkyStar | undefined;
    let bestD = HIT_RADIUS;
    for (const s of stars) {
      if (s.kind !== 'message') continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= bestD) {
        best = s;
        bestD = d;
      }
    }
    return best;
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

  const onDown = (e: PointerEvent) => {
    if (!running || clickTimer) return;
    setPointer(e);
    const s = hit(e.clientX, e.clientY);
    if (!s?.id) return;
    const id = s.id;
    if (reduced) return onStarClick(id);
    ring = { x: s.x, y: s.y, t0: performance.now(), color: colorOf(s) };
    clickTimer = setTimeout(() => {
      clickTimer = undefined;
      onStarClick(id);
    }, CLICK_DELAY);
  };
  const onMove = (e: PointerEvent) => {
    if (!running) return;
    setPointer(e);
    if (e.pointerType === 'mouse') canvas.style.cursor = hit(e.clientX, e.clientY) ? 'pointer' : 'default';
  };
  const onLeave = () => (pointer = null);
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') pointer = null;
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
    setMessageStars(list) {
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
      chain = stars.filter((s) => s.kind === 'message' && s.opened);
      if (!running) draw(last);
    },
    markOpened(id) {
      const s = stars.find((x) => x.id === id);
      if (s && !s.opened) {
        s.opened = true;
        chain.push(s);
        chainT0 = performance.now();
      }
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
