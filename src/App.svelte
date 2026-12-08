<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { fade } from 'svelte/transition';
  import Intro from './components/Intro.svelte';
  import StarModal from './components/StarModal.svelte';
  import { resolveConstellations, type ResolvedConstellation } from './lib/constellations';
  import { createSky, type SkyCanvas } from './lib/sky';
  import {
    getOpened,
    getSky,
    getSound,
    listConstellations,
    listStars,
    loadAudio,
    saveOpened,
    slugFromUrl,
  } from './lib/stars';
  import { watchSecret } from './lib/secret';
  import type { Constellation, Star } from './lib/types';

  let canvas: HTMLCanvasElement;
  let sky: SkyCanvas | undefined;
  const slug = slugFromUrl();
  let missing = $state(false);
  let entered = $state(false);
  let stars: Star[] = $state([]);
  let current: Star | undefined = $state();
  let AdminComp: Component<{ onclose: () => void; onchange: () => void; slug: string }> | undefined =
    $state();
  let adminOpen = $state(false);
  let loadError = $state(false);
  let skyName = $state('');
  /** Constellation the sky is zoomed on. */
  let focused: ResolvedConstellation | null = $state(null);
  /** The sky is larger than the screen; the drag hint shows once per visit. */
  let pannable = $state(false);
  let hintDone = $state(false);
  const showHint = $derived(entered && pannable && !hintDone);

  // The hint leaves after 5 s or on the first touch.
  $effect(() => {
    if (!showHint) return;
    const done = () => (hintDone = true);
    const timer = setTimeout(done, 5000);
    window.addEventListener('pointerdown', done);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', done);
    };
  });

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = (n: number) => (reduced ? 0 : n);

  const AMBIENT = 0.25;
  const DUCKED = 0.05;
  const MUTED_KEY = 'ambient-muted';
  let ambient: HTMLAudioElement;
  let ambientId: string | null = null;
  let hasAmbient = $state(false);
  let started = false;
  let fadeRaf = 0;

  function readMuted() {
    try {
      return localStorage.getItem(MUTED_KEY) === '1';
    } catch {
      return false;
    }
  }
  let muted = $state(readMuted());

  function toggleMute() {
    muted = !muted;
    try {
      localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
    } catch {}
  }

  // Note: iOS ignores element volume, so there the track plays at full volume and fades are no-ops.
  function fadeTo(target: number, ms: number) {
    cancelAnimationFrame(fadeRaf);
    const from = ambient.volume;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      ambient.volume = from + (target - from) * p;
      if (p < 1) fadeRaf = requestAnimationFrame(tick);
    };
    fadeRaf = requestAnimationFrame(tick);
  }

  function playAmbient() {
    if (!started || !hasAmbient) return;
    cancelAnimationFrame(fadeRaf);
    ambient.volume = 0;
    ambient
      .play()
      .then(() => fadeTo(current?.soundId ? DUCKED : AMBIENT, 2500))
      .catch(console.error);
  }

  async function loadAmbient(id: string | null) {
    if (id === ambientId) return;
    ambientId = id;
    ambient.pause();
    ambient.removeAttribute('src');
    hasAmbient = false;
    if (!id) return;
    try {
      const url = await loadAudio(await getSound(id));
      if (id !== ambientId) return;
      ambient.src = url;
      hasAmbient = true;
      playAmbient();
    } catch (e) {
      console.error(e); // the sky works without its ambience
    }
  }

  function startAmbient() {
    started = true;
    playAmbient();
  }

  async function refresh() {
    let docs: Constellation[] = [];
    try {
      const doc = slug ? await getSky(slug) : undefined;
      missing = !doc;
      skyName = doc?.name ?? '';
      loadAmbient(doc?.ambientSoundId ?? null);
      sky?.setColors(doc?.colors);
      [stars, docs] = missing
        ? [[], []]
        : await Promise.all([
            listStars(slug),
            // The sky works without its constellations.
            listConstellations(slug).catch((e) => (console.error(e), [])),
          ]);
      loadError = false;
    } catch (e) {
      console.error(e);
      loadError = true;
      return;
    }
    const opened = getOpened();
    // Opened stars first, in the order they were opened, so the constellation follows the reading path.
    const order = [...opened];
    const rank = (id: string) => (opened.has(id) ? order.indexOf(id) : order.length);
    const list = stars.map((s) => ({ id: s.id, opened: opened.has(s.id) }));
    sky?.setMessageStars(list.sort((a, b) => rank(a.id) - rank(b.id)), resolveConstellations(stars, docs));
  }

  function enter() {
    entered = true;
  }

  function openStar(id: string) {
    current = stars.find((s) => s.id === id);
    if (!current) return;
    sky?.pause();
    if (current.soundId && hasAmbient) fadeTo(DUCKED, 600);
  }

  function closeStar() {
    if (current) {
      saveOpened(current.id);
      sky?.markOpened(current.id);
      if (current.soundId && hasAmbient) fadeTo(AMBIENT, 1500);
    }
    current = undefined;
    if (!adminOpen) sky?.resume();
  }

  async function openAdmin() {
    if (adminOpen) return;
    AdminComp ??= (await import('./admin/Admin.svelte')).default;
    adminOpen = true;
    sky?.pause();
  }

  function closeAdmin() {
    adminOpen = false;
    if (!current) sky?.resume();
  }

  onMount(() => {
    sky = createSky(canvas, {
      onStarClick: openStar,
      onFocus: (c) => (focused = c),
      onPannable: (p) => (pannable = p),
    });
    sky.resume(); // stars already drift, dimmed, behind the intro
    refresh();
    const stopSecret = watchSecret({ etoile: openAdmin });
    return () => {
      stopSecret();
      sky?.destroy();
      cancelAnimationFrame(fadeRaf);
    };
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && focused && !current && !adminOpen && sky?.unfocus()} />

<canvas bind:this={canvas} aria-label="Wishes"></canvas>

{#if focused && entered}
  <div class="focus-bar" transition:fade={{ duration: ms(400) }}>
    {#if focused.name}<p class="focus-name">{focused.name}</p>{/if}
    <button class="back" onclick={() => sky?.unfocus()} aria-label="Revenir au ciel">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M19 12H5M11 6l-6 6 6 6" stroke="currentColor" stroke-width="1.6" fill="none" />
      </svg>
    </button>
  </div>
{/if}

{#if showHint}
  <p class="hint" transition:fade={{ duration: ms(600) }}>Glisse pour explorer le ciel</p>
{/if}

{#if loadError}
  <p class="load-error" role="alert">Le ciel n'a pas pu se charger, rechargez la page.</p>
{:else if missing && entered}
  <p class="load-error">Ce ciel n'existe pas.</p>
{/if}

<audio bind:this={ambient} loop bind:muted></audio>

{#if entered && hasAmbient}
  <button class="mute" onclick={toggleMute} aria-label={muted ? 'Activer la musique' : 'Couper la musique'}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
      {#if muted}
        <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.6" fill="none" />
      {:else}
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.6" fill="none" />
      {/if}
    </svg>
  </button>
{/if}

{#if !entered}
  <Intro name={skyName} onstart={startAmbient} onenter={enter} />
{/if}

{#if current}
  <StarModal {slug} star={current} onclose={closeStar} />
{/if}

{#if adminOpen && AdminComp}
  <AdminComp onclose={closeAdmin} onchange={refresh} {slug} />
{/if}
