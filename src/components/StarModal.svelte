<script lang="ts">
  import { fade, scale } from 'svelte/transition';
  import { sanitize } from '../lib/richtext';
  import { getSound, loadAudio, loadImage } from '../lib/stars';
  import type { Star } from '../lib/types';

  let { slug, star, onclose }: { slug: string; star: Star; onclose: () => void } = $props();
  let imgSrc = $state('');
  let imgError = $state(false);
  let src = $state('');
  let error = $state(false);
  let audio: HTMLAudioElement | undefined = $state();
  let paused = $state(true);
  let currentTime = $state(0);
  let duration = $state(0);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = (n: number) => (reduced ? 0 : n);

  function readVolume() {
    try {
      const v = parseFloat(localStorage.getItem('volume') ?? '');
      return v >= 0 && v <= 1 ? v : 1;
    } catch {
      return 1;
    }
  }
  let volume = $state(readVolume());

  function saveVolume() {
    try {
      localStorage.setItem('volume', String(volume));
    } catch {}
  }

  function fmt(s: number) {
    if (!Number.isFinite(s)) s = 0;
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }

  function toggle() {
    if (!audio) return;
    if (audio.paused) audio.play().catch(console.error);
    else audio.pause();
  }

  async function load() {
    error = false;
    src = '';
    try {
      src = await loadAudio(await getSound(star.soundId!));
    } catch (e) {
      console.error(e);
      error = true;
    }
  }

  async function loadImg() {
    imgError = false;
    imgSrc = '';
    try {
      imgSrc = await loadImage(slug, star);
    } catch (e) {
      console.error(e);
      imgError = true;
    }
  }

  function close() {
    audio?.pause();
    onclose();
  }

  $effect(() => {
    if (star.soundId) load();
    if (star.image) loadImg();
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="backdrop"
  transition:fade={{ duration: ms(300) }}
  onclick={(e) => e.target === e.currentTarget && close()}
>
  <div
    class="modal glass"
    role="dialog"
    aria-modal="true"
    aria-labelledby="star-title"
    in:scale={{ start: 0.92, duration: ms(350) }}
    out:fade={{ duration: ms(200) }}
  >
    <button class="close" onclick={close} aria-label="Fermer">×</button>
    <div class="content">
      <h2 id="star-title">{star.title}</h2>
      <p class="author">par : {(star.author || 'Mitra').replace(/^./, (c) => c.toUpperCase())}</p>
      {#if star.image}
        {#if imgError}
          <p class="status">Impossible de charger l'image</p>
          <button class="retry" onclick={loadImg}>Réessayer</button>
        {:else}
          <img
            class="star-image"
            class:loading={!imgSrc}
            src={imgSrc || undefined}
            width={star.image.width}
            height={star.image.height}
            alt={imgSrc ? star.image.alt || star.title : ''}
          />
        {/if}
      {/if}
      <div class="message">{@html sanitize(star.message)}</div>
      {#if star.soundId}
        {#if error}
          <p class="status">Impossible de charger l'audio</p>
          <button class="retry" onclick={load}>Réessayer</button>
        {:else if src}
          <audio
            bind:this={audio}
            {src}
            bind:volume
            bind:currentTime
            bind:duration
            bind:paused
            onvolumechange={saveVolume}
            autoplay
          ></audio>
          <div class="player">
            <button class="play" onclick={toggle} aria-label={paused ? 'Lecture' : 'Pause'}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                {#if paused}
                  <path d="M8 5v14l11-7z" fill="currentColor" />
                {:else}
                  <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
                {/if}
              </svg>
            </button>
            <input
              class="seek"
              type="range"
              min="0"
              max={duration || 0}
              step="any"
              bind:value={currentTime}
              aria-label="Position"
            />
            <span class="time">{fmt(currentTime)} / {fmt(duration)}</span>
          </div>
          <label class="volume">
            Volume
            <input type="range" min="0" max="1" step="0.05" bind:value={volume} />
          </label>
        {:else}
          <p class="status">Chargement…</p>
        {/if}
      {/if}
    </div>
  </div>
</div>
