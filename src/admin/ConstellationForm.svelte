<script lang="ts">
  import {
    DEFAULT_CONSTELLATION_COLOR,
    HEX_RE,
    eligibleStars,
    freeSpot,
    randomLayout,
    resolveConstellations,
  } from '../lib/constellations';
  import type { Constellation, Star } from '../lib/types';
  import { saveConstellation } from './upload';

  let {
    slug,
    constellation,
    stars,
    others,
    author,
    colors,
    onsaved,
    oncancel,
  }: {
    slug: string;
    constellation?: Constellation;
    /** All stars of the sky. */
    stars: Star[];
    /** The sky's other constellations: their stars are not offered. */
    others: Constellation[];
    /** Stored on constellations created here; null for the site author. */
    author: string | null;
    /** Sky background, center then edge. */
    colors: [string, string];
    onsaved: () => void;
    oncancel: () => void;
  } = $props();

  type Point = { id: string; x: number; y: number };

  // Form starts from the constellation being edited; it is not meant to track later prop changes.
  // A friend constellation may hold only that friend's stars, even when the site author edits it.
  // svelte-ignore state_referenced_locally
  const eligible = eligibleStars(stars, others, constellation ? (constellation.author ?? null) : author);
  // svelte-ignore state_referenced_locally
  const titles = new Map(stars.map((s) => [s.id, s.title]));
  // Resolving drops stars that no longer exist or another constellation took, so saving cleans them up.
  // svelte-ignore state_referenced_locally
  const initial = constellation ? resolveConstellations(eligible, [constellation])[0] : undefined;

  // svelte-ignore state_referenced_locally
  let name = $state(constellation?.name ?? '');
  // svelte-ignore state_referenced_locally
  let color = $state(constellation && HEX_RE.test(constellation.color) ? constellation.color : DEFAULT_CONSTELLATION_COLOR);
  let points: Point[] = $state(initial?.stars ?? []);
  let links: { a: string; b: string }[] = $state(initial?.links ?? []);
  let selected: string | undefined = $state();
  let error = $state('');
  let busy = $state(false);
  let svg: SVGSVGElement;

  const at = (id: string) => points.find((p) => p.id === id)!;
  const clamp = (v: number) => Math.min(0.95, Math.max(0.05, v));
  const short = (id: string) => {
    const t = titles.get(id) ?? '';
    return t.length > 20 ? `${t.slice(0, 19)}…` : t;
  };

  function toggleStar(id: string, on: boolean) {
    if (on) points.push({ id, ...freeSpot(points, 0.5 / Math.sqrt(points.length + 1)) });
    else {
      points = points.filter((p) => p.id !== id);
      links = links.filter((l) => l.a !== id && l.b !== id);
      if (selected === id) selected = undefined;
    }
  }

  function toggleLink(a: string, b: string) {
    const i = links.findIndex((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    if (i >= 0) links.splice(i, 1);
    else links.push({ a, b });
  }

  function tap(id: string) {
    if (!selected) selected = id;
    else if (selected === id) selected = undefined;
    else {
      toggleLink(selected, id);
      selected = undefined;
    }
  }

  // Drag a star; under 4 px of movement it is a tap.
  let drag: { id: string; x0: number; y0: number; moved: boolean } | undefined;

  function down(e: PointerEvent, p: Point) {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag = { id: p.id, x0: e.clientX, y0: e.clientY, moved: false };
  }

  function move(e: PointerEvent, p: Point) {
    if (drag?.id !== p.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
    drag.moved = true;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    p.x = clamp(q.x);
    p.y = clamp(q.y);
  }

  function up(p: Point) {
    if (drag?.id === p.id && !drag.moved) tap(p.id);
    drag = undefined;
  }

  const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };

  function key(e: KeyboardEvent, p: Point) {
    const d = ARROWS[e.key];
    if (d) {
      p.x = clamp(p.x + d[0] * 0.02);
      p.y = clamp(p.y + d[1] * 0.02);
    } else if (e.key === 'Enter' || e.key === ' ') tap(p.id);
    else return;
    e.preventDefault();
  }

  function shuffle() {
    ({ stars: points, links } = randomLayout(points.map((p) => p.id)));
    selected = undefined;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (points.length < 2) return void (error = 'Choisissez au moins deux étoiles.');
    busy = true;
    try {
      const data = { name: name.trim(), color, stars: $state.snapshot(points), links: $state.snapshot(links) };
      await saveConstellation(slug, constellation?.id, data, author);
      onsaved();
    } catch (err) {
      error = `Échec de l'enregistrement : ${(err as Error).message}`;
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit}>
  <h3>{constellation ? 'Modifier la constellation' : 'Nouvelle constellation'}</h3>
  <div class="grid">
    <label>
      Nom <small>(facultatif)</small>
      <input bind:value={name} maxlength="60" />
    </label>
    <label>
      Couleur
      <input type="color" bind:value={color} />
    </label>
  </div>

  <fieldset>
    <legend>Étoiles</legend>
    {#each eligible as s (s.id)}
      <label>
        <input
          type="checkbox"
          checked={points.some((p) => p.id === s.id)}
          onchange={(e) => toggleStar(s.id, e.currentTarget.checked)}
        />
        {s.title}
      </label>
    {:else}
      <p><small>Aucune étoile disponible.</small></p>
    {/each}
  </fieldset>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <svg
    bind:this={svg}
    class="board"
    viewBox="0 0 1 1"
    style:background="radial-gradient(circle at 50% 70%, {colors[0]}, {colors[1]})"
    onpointerdown={(e) => e.target === e.currentTarget && (selected = undefined)}
  >
    {#each links as l (`${l.a}/${l.b}`)}
      <line x1={at(l.a).x} y1={at(l.a).y} x2={at(l.b).x} y2={at(l.b).y} stroke={color} stroke-width="0.006" />
    {/each}
    {#each points as p (p.id)}
      {#if selected === p.id}
        <circle class="ring" cx={p.x} cy={p.y} r="0.045" />
      {/if}
      <circle
        class="star"
        cx={p.x}
        cy={p.y}
        r="0.018"
        tabindex="0"
        role="button"
        aria-label={titles.get(p.id)}
        aria-pressed={selected === p.id}
        onpointerdown={(e) => down(e, p)}
        onpointermove={(e) => move(e, p)}
        onpointerup={() => up(p)}
        onpointercancel={() => (drag = undefined)}
        onkeydown={(e) => key(e, p)}
      />
      <text x={p.x} y={p.y + 0.06} font-size="0.035">{short(p.id)}</text>
    {/each}
  </svg>
  <p class="hint"><small>Touchez deux étoiles pour les relier. Glissez une étoile pour la déplacer.</small></p>

  {#if error}<p><small>{error}</small></p>{/if}
  <div class="grid">
    <button type="button" class="secondary outline" onclick={shuffle} disabled={points.length < 2 || busy}>
      Aléatoire
    </button>
    <button type="button" class="secondary" onclick={oncancel} disabled={busy}>Annuler</button>
    <button type="submit" aria-busy={busy} disabled={busy}>Enregistrer</button>
  </div>
</form>

<style>
  .board {
    display: block;
    width: 100%;
    max-width: 360px;
    aspect-ratio: 1;
    margin: 0 auto 0.5rem;
    border-radius: 8px;
    touch-action: none; /* a finger drag moves the star, not the page */
  }
  line,
  text,
  .ring {
    pointer-events: none;
  }
  .star {
    fill: #fff;
    stroke: transparent;
    stroke-width: 0.05; /* larger hit area for fingers */
    cursor: grab;
  }
  .star:focus-visible {
    outline: none;
    fill: #ffd27a;
  }
  .ring {
    fill: none;
    stroke: #ffd27a;
    stroke-width: 0.005;
  }
  text {
    fill: rgba(255, 255, 255, 0.8);
    text-anchor: middle;
  }
  .hint {
    text-align: center;
  }
</style>
