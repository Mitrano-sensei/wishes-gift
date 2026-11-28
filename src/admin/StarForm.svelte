<script lang="ts">
  import { isEmptyHtml } from '../lib/richtext';
  import type { Sound, Star } from '../lib/types';
  import RichEditor from './RichEditor.svelte';
  import { createStar, updateStar } from './upload';

  let {
    slug,
    star,
    sounds,
    onsaved,
    oncancel,
  }: {
    slug: string;
    star?: Star;
    sounds: Sound[];
    onsaved: () => void;
    oncancel: () => void;
  } = $props();

  // Form starts from the star being edited; it is not meant to track later prop changes.
  // svelte-ignore state_referenced_locally
  let title = $state(star?.title ?? '');
  // svelte-ignore state_referenced_locally
  let message = $state(star?.message ?? '');
  // svelte-ignore state_referenced_locally
  let soundId = $state(star?.soundId ?? '');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (isEmptyHtml(message)) return void (error = 'Écrivez un message.');
    busy = true;
    try {
      const sound = soundId || null;
      if (star) await updateStar(slug, star.id, title.trim(), message, sound);
      else await createStar(slug, title.trim(), message, sound);
      onsaved();
    } catch (err) {
      error = `Échec de l'enregistrement : ${(err as Error).message}`;
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit}>
  <h3>{star ? "Modifier l'étoile" : 'Nouvelle étoile'}</h3>
  <label>
    Titre
    <input bind:value={title} required maxlength="120" />
  </label>
  <span class="label">Message</span>
  <RichEditor bind:value={message} />
  <label>
    Son
    <select bind:value={soundId}>
      <option value="">Aucun son</option>
      {#each sounds as s (s.id)}
        <option value={s.id}>{s.name}</option>
      {/each}
    </select>
  </label>
  {#if error}<p><small>{error}</small></p>{/if}
  <div class="grid">
    <button type="button" class="secondary" onclick={oncancel} disabled={busy}>Annuler</button>
    <button type="submit" aria-busy={busy} disabled={busy}>Enregistrer</button>
  </div>
</form>

<style>
  .label {
    display: block;
    margin-bottom: calc(var(--pico-spacing, 1rem) * 0.375);
  }
</style>
