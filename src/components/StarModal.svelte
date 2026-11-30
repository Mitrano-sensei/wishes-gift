<script lang="ts">
  import { sanitize } from '../lib/richtext';
  import { getSound, loadAudio } from '../lib/stars';
  import type { Star } from '../lib/types';

  let { star, onclose }: { star: Star; onclose: () => void } = $props();
  let src = $state('');
  let error = $state(false);
  let audio: HTMLAudioElement | undefined = $state();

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

  function close() {
    audio?.pause();
    onclose();
  }

  $effect(() => {
    if (star.soundId) load();
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && close()}>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="star-title">
    <button class="close" onclick={close} aria-label="Fermer">×</button>
    <h2 id="star-title">{star.title}</h2>
    {#if star.author}<p class="author">par : {star.author}</p>{/if}
    <div class="message">{@html sanitize(star.message)}</div>
    {#if star.soundId}
      {#if error}
        <p class="status">Impossible de charger l'audio</p>
        <button class="retry" onclick={load}>Réessayer</button>
      {:else if src}
        <audio bind:this={audio} {src} bind:volume onvolumechange={saveVolume} controls autoplay></audio>
      {:else}
        <p class="status">Chargement…</p>
      {/if}
    {/if}
  </div>
</div>
