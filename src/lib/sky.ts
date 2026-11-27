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
}

export interface Sky {
  setMessageStars(stars: { id: string; opened: boolean }[]): void;
  markOpened(id: string): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}

const GOLD = '255, 210, 122'; // #ffd27a
const WHITE = '255, 255, 255';
const MSG_LINK = 180;
const FILLER_LINK = 90;
const HIT_RADIUS = 24;

export function createSky(
  canvas: HTMLCanvasElement,
  { onStarClick }: { onStarClick: (id: string) => void },
): Sky {
  const ctx = canvas.getContext('2d')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedScale = reduced ? 0.25 : 1;
  let w = 0;
  let h = 0;
  let stars: SkyStar[] = [];
  let raf = 0;
  let running = false;
  let last = 0;

  const rand = (a: number, b: number) => a + Math.random() * (b - a);

  function makeStar(kind: SkyStar['kind'], id?: string, opened = false): SkyStar {
    const speed = (kind === 'message' ? 6 : 12) * speedScale; // px per second
    const angle = rand(0, Math.PI * 2);
    return {
      x: rand(0, w),
      y: rand(0, h),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: kind === 'message' ? rand(2.6, 3.4) : rand(0.5, 1.4),
      kind,
      id,
      opened,
      phase: rand(0, Math.PI * 2),
    };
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
    for (const s of stars) {
      s.x = (s.x / prevW) * w;
      s.y = (s.y / prevH) * h;
    }
    // ~120 fillers on a 1280×800 screen, scaled by area.
    const target = Math.max(40, Math.min(220, Math.round((w * h) / 8500)));
    const fillers = stars.filter((s) => s.kind === 'filler');
    if (fillers.length < target) {
      for (let i = fillers.length; i < target; i++) stars.push(makeStar('filler'));
    } else if (fillers.length > target) {
      const drop = new Set(fillers.slice(target));
      stars = stars.filter((s) => !drop.has(s));
    }
    if (!running) draw(last);
  }

  function step(dt: number) {
    const maxSpeed = 14 * speedScale;
    for (const s of stars) {
      // Small random steering keeps paths wandering.
      s.vx += rand(-1, 1) * 4 * dt * speedScale;
      s.vy += rand(-1, 1) * 4 * dt * speedScale;
      const cap = s.kind === 'message' ? maxSpeed * 0.5 : maxSpeed;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > cap) {
        s.vx = (s.vx / sp) * cap;
        s.vy = (s.vy / sp) * cap;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 0) s.x += w;
      else if (s.x > w) s.x -= w;
      if (s.y < 0) s.y += h;
      else if (s.y > h) s.y -= h;
    }
  }

  function draw(t: number) {
    const time = t / 1000;
    ctx.clearRect(0, 0, w, h);

    // Links: O(n²), fine for ~150 stars.
    for (let i = 0; i < stars.length; i++) {
      const a = stars[i];
      for (let j = i + 1; j < stars.length; j++) {
        const b = stars[j];
        const both = a.kind === 'message' && b.kind === 'message';
        const th = both ? MSG_LINK : FILLER_LINK;
        const dx = a.x - b.x;
        if (dx > th || dx < -th) continue;
        const dy = a.y - b.y;
        if (dy > th || dy < -th) continue;
        const d = Math.hypot(dx, dy);
        if (d >= th) continue;
        const alpha = both ? 1 - d / th : (1 - d / th) * 0.35;
        ctx.strokeStyle = `rgba(${WHITE}, ${alpha * 0.6})`;
        ctx.lineWidth = both ? 1 : 0.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    for (const s of stars) {
      if (s.kind === 'filler') {
        const alpha = 0.55 + 0.45 * Math.sin(time * 1.7 + s.phase);
        ctx.fillStyle = `rgba(${WHITE}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const color = s.opened ? GOLD : WHITE;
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
  }

  function frame(t: number) {
    if (!running) return;
    // Clamp dt so a backgrounded tab doesn't teleport stars.
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    step(dt);
    draw(t);
    raf = requestAnimationFrame(frame);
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

  const onDown = (e: PointerEvent) => {
    if (!running) return;
    const s = hit(e.clientX, e.clientY);
    if (s?.id) onStarClick(s.id);
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    canvas.style.cursor = running && hit(e.clientX, e.clientY) ? 'pointer' : 'default';
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  window.addEventListener('resize', resize);
  resize();

  const sky: Sky = {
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
      if (!running) draw(last);
    },
    markOpened(id) {
      const s = stars.find((x) => x.id === id);
      if (s) s.opened = true;
      if (!running) draw(last);
    },
    pause() {
      running = false;
      cancelAnimationFrame(raf);
      canvas.style.cursor = 'default';
    },
    resume() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    destroy() {
      sky.pause();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', resize);
    },
  };
  return sky;
}
