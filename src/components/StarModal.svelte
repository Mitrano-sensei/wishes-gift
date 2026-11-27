<script lang="ts">
  import { loadAudio } from '../lib/stars';
  import type { Star } from '../lib/types';

  let { star, onclose }: { star: Star; onclose: () => void } = $props();
  let src = $state('');
  let error = $state(false);
  let audio: HTMLAudioElement | undefined = $state();

  async function load() {
    error = false;
    src = '';
    try {
      src = await loadAudio(star);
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
    load();
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && close()}>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="star-title">
    <button class="close" onclick={close} aria-label="Fermer">×</button>
    <h2 id="star-title">{star.title}</h2>
    <p class="message">{star.message}</p>
    {#if error}
      <p class="status">Impossible de charger l'audio</p>
      <button class="retry" onclick={load}>Réessayer</button>
    {:else if src}
      <audio bind:this={audio} {src} controls autoplay></audio>
    {:else}
      <p class="status">Chargement…</p>
    {/if}
  </div>
</div>
