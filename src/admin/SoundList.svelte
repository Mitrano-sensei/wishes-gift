<script lang="ts">
  import { forgetAudio } from '../lib/stars';
  import type { Sound } from '../lib/types';
  import { MAX_SIZE, createSound, removeSound } from './upload';

  let {
    sounds,
    usage,
    onchange,
  }: { sounds: Sound[]; usage: Map<string, number>; onchange: () => void } = $props();

  let name = $state('');
  let files: FileList | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let error = $state('');
  let busy = $state(false);
  let done = $state(0);
  let total = $state(0);

  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} Mo`;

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
    if (!picked) return void (error = 'Choisissez un fichier audio.');
    if (!file) return void (error = 'Le fichier doit être un audio (mp3, m4a, ogg, webm).');
    if (file.size > MAX_SIZE) return void (error = 'Le fichier dépasse 10 Mo.');

    busy = true;
    try {
      await createSound(name.trim(), file, (d, t) => {
        done = d;
        total = t;
      });
      name = '';
      if (input) input.value = '';
      files = undefined;
      onchange();
    } catch (err) {
      error = `Échec de l'envoi : ${(err as Error).message}`;
    } finally {
      busy = false;
    }
  }

  async function remove(sound: Sound) {
    if (!confirm(`Supprimer le son « ${sound.name} » ?`)) return;
    error = '';
    try {
      await removeSound(sound.id);
      forgetAudio(sound.id);
    } catch (err) {
      error = `Suppression impossible : ${(err as Error).message}`;
    }
    onchange();
  }
</script>

{#if sounds.length === 0}
  <p>Aucun son pour l'instant.</p>
{:else}
  <table>
    <tbody>
      {#each sounds as sound (sound.id)}
        {@const used = usage.get(sound.id) ?? 0}
        <tr>
          <td>{sound.name}</td>
          <td>{mb(sound.size)}</td>
          <td class="actions">
            {#if used > 0}<small>Utilisé par {used} étoile(s)</small>{/if}
            <button class="contrast outline" disabled={used > 0} onclick={() => remove(sound)}>
              Supprimer
            </button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<form onsubmit={submit}>
  <h3>Nouveau son</h3>
  <label>
    Nom
    <input bind:value={name} required maxlength="120" />
  </label>
  <label>
    Fichier audio
    <input
      bind:this={input}
      type="file"
      accept="audio/*,.mp3,.m4a,.ogg,.webm"
      bind:files
      required
    />
  </label>
  {#if busy && total}
    <label>
      Envoi {done}/{total}
      <progress value={done} max={total}></progress>
    </label>
  {/if}
  {#if error}<p><small>{error}</small></p>{/if}
  <button type="submit" aria-busy={busy} disabled={busy}>Envoyer</button>
</form>

<style>
  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
  }
  .actions button {
    padding: 0.3rem 0.7rem;
  }
</style>
