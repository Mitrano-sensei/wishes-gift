<script lang="ts">
  import { forgetUrl } from '../lib/stars';
  import type { Sound } from '../lib/types';
  import { checkAudio, createSound, removeSound } from './upload';

  let {
    sounds,
    usage,
    sky,
    onchange,
  }: {
    sounds: Sound[];
    usage: Map<string, number>;
    /** Stored on new sounds: the friend's sky, or null for the author's library. */
    sky: string | null;
    onchange: () => void;
  } = $props();

  let name = $state('');
  let files: FileList | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let error = $state('');
  let busy = $state(false);
  let done = $state(0);
  let total = $state(0);

  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} Mo`;

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const picked = files?.[0];
    if (!picked) return void (error = 'Choisissez un fichier audio.');
    const file = checkAudio(picked);
    if (typeof file === 'string') return void (error = file);

    busy = true;
    try {
      await createSound(name.trim(), file, (d, t) => {
        done = d;
        total = t;
      }, sky);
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
      forgetUrl(`audio:${sound.id}`);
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
            {#if used > 0}<small>Utilisé {used} fois</small>{/if}
            <!-- Only the author deletes sounds (firestore.rules): a friend sees the uses in one sky only. -->
            {#if sky === null}
              <button class="contrast outline" disabled={used > 0} onclick={() => remove(sound)}>
                Supprimer
              </button>
            {/if}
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
