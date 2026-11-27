<script lang="ts">
  import type { Star } from '../lib/types';
  import { MAX_SIZE, createStar, updateStar } from './upload';

  let {
    star,
    onsaved,
    oncancel,
  }: { star?: Star; onsaved: (id: string | undefined) => void; oncancel: () => void } = $props();

  // Form starts from the star being edited; it is not meant to track later prop changes.
  // svelte-ignore state_referenced_locally
  let title = $state(star?.title ?? '');
  // svelte-ignore state_referenced_locally
  let message = $state(star?.message ?? '');
  let files: FileList | undefined = $state();
  let error = $state('');
  let busy = $state(false);
  let done = $state(0);
  let total = $state(0);

  const MIME_BY_EXT: Record<string, string> = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    webm: 'audio/webm',
  };

  /** Some browsers give an empty type for .m4a; fall back to the extension. */
  function audioFile(f: File): File | undefined {
    if (f.type.startsWith('audio/')) return f;
    const type = MIME_BY_EXT[f.name.split('.').pop()?.toLowerCase() ?? ''];
    return type ? new File([f], f.name, { type }) : undefined;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const picked = files?.[0];
    const file = picked && audioFile(picked);
    if (picked && !file) return void (error = 'Le fichier doit être un audio (mp3, m4a, ogg, webm).');
    if (file && file.size > MAX_SIZE) return void (error = 'Le fichier dépasse 10 Mo.');
    if (!star && !file) return void (error = 'Choisissez un fichier audio.');

    busy = true;
    const onProgress = (d: number, t: number) => {
      done = d;
      total = t;
    };
    try {
      if (star) await updateStar(star, title.trim(), message, file, onProgress);
      else await createStar(title.trim(), message, file!, onProgress);
      onsaved(star?.id);
    } catch (err) {
      error = `Échec de l'envoi : ${(err as Error).message}`;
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
  <label>
    Message
    <textarea bind:value={message} rows="6" required></textarea>
  </label>
  <label>
    Fichier audio {star ? '(facultatif, remplace l’actuel)' : ''}
    <input type="file" accept="audio/*,.mp3,.m4a,.ogg,.webm" bind:files />
  </label>
  {#if busy && total}
    <label>
      Envoi {done}/{total}
      <progress value={done} max={total}></progress>
    </label>
  {/if}
  {#if error}<p><small>{error}</small></p>{/if}
  <div class="grid">
    <button type="button" class="secondary" onclick={oncancel} disabled={busy}>Annuler</button>
    <button type="submit" aria-busy={busy} disabled={busy}>Enregistrer</button>
  </div>
</form>
