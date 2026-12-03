<script lang="ts">
  import { isEmptyHtml } from '../lib/richtext';
  import { loadImage } from '../lib/stars';
  import type { Sound, Star } from '../lib/types';
  import { compressImage, type Compressed } from './image';
  import Recorder from './Recorder.svelte';
  import RichEditor from './RichEditor.svelte';
  import { checkAudio, createSound, createStar, updateStar, type ImageChange } from './upload';

  let {
    slug,
    star,
    sounds,
    soundSky,
    author,
    onsaved,
    oncancel,
  }: {
    slug: string;
    star?: Star;
    sounds: Sound[];
    /** Stored on sounds created here. */
    soundSky: string;
    /** Stored on stars created here; null for the site author. */
    author: string | null;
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
  let files: FileList | undefined = $state();
  let recorded: File | undefined = $state();
  let soundName = $state('');
  let done = $state(0);
  let total = $state(0);
  let uploaded: { from: File; id: string } | undefined; // a retry after a failed star write reuses this sound
  const canRecord = typeof MediaRecorder !== 'undefined';

  // Image: kept (the star's current one, if any), new (`picked`) or removed.
  // svelte-ignore state_referenced_locally
  let alt = $state(star?.image?.alt ?? '');
  let picked: Compressed | undefined = $state();
  let removed = $state(false);
  let compressing = $state(false);
  let imageError = $state('');
  let currentUrl = $state('');
  let previewUrl = $state('');
  let imageInput: HTMLInputElement | undefined = $state();
  const hasImage = $derived(!!picked || (!!star?.image && !removed));

  $effect(() => {
    if (star?.image) loadImage(slug, star).then((u) => (currentUrl = u), console.error);
  });

  $effect(() => {
    if (!picked) return;
    const url = URL.createObjectURL(picked.blob);
    previewUrl = url;
    return () => URL.revokeObjectURL(url);
  });

  async function pickImage() {
    const file = imageInput?.files?.[0];
    picked = undefined;
    imageError = '';
    compressing = !!file;
    if (!file) return;
    const result = await compressImage(file);
    if (imageInput?.files?.[0] !== file) return; // another file was picked meanwhile
    compressing = false;
    if (typeof result === 'string') imageError = result;
    else {
      picked = result;
      removed = false;
    }
  }

  function removeImage() {
    picked = undefined;
    removed = true;
    compressing = false;
    imageError = '';
    if (imageInput) imageInput.value = '';
  }

  function imageToSave(): ImageChange {
    const a = alt.trim();
    if (picked) return { meta: { mime: picked.blob.type, width: picked.width, height: picked.height, alt: a }, blob: picked.blob };
    if (removed) return null;
    if (star?.image) return { meta: { ...star.image, alt: a } };
    return star ? undefined : null;
  }

  /** Uploads the picked or recorded file, if any; returns the sound ID to store on the star. */
  async function soundToSave(): Promise<string | null> {
    if (soundId !== '__file' && soundId !== '__record') return soundId || null;
    const picked = soundId === '__file' ? files?.[0] : recorded;
    if (!picked) throw new Error(soundId === '__file' ? 'choisissez un fichier audio' : 'enregistrez un son');
    if (uploaded?.from === picked) return uploaded.id;
    const file = checkAudio(picked);
    if (typeof file === 'string') throw new Error(file);
    const id = await createSound(soundName.trim() || title.trim(), file, (d, t) => {
      done = d;
      total = t;
    }, soundSky);
    uploaded = { from: picked, id };
    return id;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (isEmptyHtml(message)) return void (error = 'Écrivez un message.');
    busy = true;
    try {
      const sound = await soundToSave();
      if (star) await updateStar(slug, star.id, title.trim(), message, sound, imageToSave());
      else await createStar(slug, title.trim(), message, sound, author, imageToSave());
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
    Image <small>(facultative)</small>
    <input type="file" accept="image/*" bind:this={imageInput} onchange={pickImage} />
  </label>
  {#if compressing}<p aria-busy="true"><small>Préparation de l'image…</small></p>{/if}
  {#if imageError}<p><small>{imageError}</small></p>{/if}
  {#if hasImage}
    {@const src = picked ? previewUrl : currentUrl}
    {#if src}<img class="preview" {src} alt="Aperçu" />{/if}
    {#if picked}<p><small>{Math.round(picked.blob.size / 1024)} Ko</small></p>{/if}
    {#if picked?.warning}<p class="warning"><small>{picked.warning}</small></p>{/if}
    <label>
      Description de l'image <small>(par défaut : le titre)</small>
      <input bind:value={alt} maxlength="200" />
    </label>
    <button type="button" class="secondary outline" onclick={removeImage}>Retirer l'image</button>
  {/if}
  <label>
    Son
    <select bind:value={soundId}>
      <option value="">Aucun son</option>
      {#each sounds as s (s.id)}
        <option value={s.id}>{s.name}</option>
      {/each}
      <option value="__file">Importer un fichier…</option>
      {#if canRecord}<option value="__record">Enregistrer…</option>{/if}
    </select>
  </label>
  {#if soundId === '__file'}
    <label>
      Fichier audio
      <input type="file" accept="audio/*,.mp3,.m4a,.ogg,.webm" bind:files />
    </label>
  {:else if soundId === '__record'}
    <Recorder bind:file={recorded} />
  {/if}
  {#if soundId === '__file' || soundId === '__record'}
    <label>
      Nom du son <small>(par défaut : le titre)</small>
      <input bind:value={soundName} maxlength="120" />
    </label>
  {/if}
  {#if busy && total}
    <label>
      Envoi {done}/{total}
      <progress value={done} max={total}></progress>
    </label>
  {/if}
  {#if error}<p><small>{error}</small></p>{/if}
  <div class="grid">
    <button type="button" class="secondary" onclick={oncancel} disabled={busy}>Annuler</button>
    <button type="submit" aria-busy={busy} disabled={busy || compressing}>Enregistrer</button>
  </div>
</form>

<style>
  .preview {
    display: block;
    max-width: 100%;
    max-height: 240px;
    margin-bottom: 0.5rem;
    border-radius: 6px;
  }
  .warning {
    padding: 0.5rem 0.75rem;
    border-left: 3px solid #e0a030;
    color: #e0a030;
  }
  .label {
    display: block;
    margin-bottom: calc(var(--pico-spacing, 1rem) * 0.375);
  }
</style>
