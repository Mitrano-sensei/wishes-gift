<script lang="ts">
  import '@picocss/pico/css/pico.conditional.min.css';
  import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
  import { auth } from './auth';
  import { forgetAudio, listStars } from '../lib/stars';
  import type { Star } from '../lib/types';
  import Login from './Login.svelte';
  import StarForm from './StarForm.svelte';
  import { removeStar } from './upload';

  let { onclose, onchange }: { onclose: () => void; onchange: () => void } = $props();

  let user: User | null | undefined = $state();
  let stars: Star[] = $state([]);
  let editing: Star | 'new' | undefined = $state();
  let error = $state('');

  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} Mo`;

  async function refresh() {
    error = '';
    try {
      stars = await listStars();
    } catch (e) {
      error = `Erreur de chargement : ${(e as Error).message}`;
    }
  }

  async function remove(star: Star) {
    if (!confirm(`Supprimer « ${star.title} » ?`)) return;
    try {
      await removeStar(star.id);
      forgetAudio(star.id);
    } catch (e) {
      error = `Suppression impossible : ${(e as Error).message}`;
    }
    await refresh();
    onchange();
  }

  async function saved(id: string | undefined) {
    if (id) forgetAudio(id);
    editing = undefined;
    await refresh();
    onchange();
  }

  $effect(() =>
    onAuthStateChanged(auth, (u) => {
      user = u;
      if (u) refresh();
    }),
  );
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !editing && onclose()} />

<div class="pico admin">
  <article>
    <header>
      <button class="close-admin" aria-label="Fermer" onclick={onclose}>×</button>
      <strong>Administration</strong>
    </header>

    {#if user === undefined}
      <p aria-busy="true">Chargement…</p>
    {:else if user === null}
      <Login />
    {:else if editing}
      <StarForm
        star={editing === 'new' ? undefined : editing}
        onsaved={saved}
        oncancel={() => (editing = undefined)}
      />
    {:else}
      {#if error}<p class="pico-color-red-500">{error}</p>{/if}
      <button onclick={() => (editing = 'new')}>Nouvelle étoile</button>
      {#if stars.length === 0}
        <p>Aucune étoile pour l'instant.</p>
      {:else}
        <table>
          <tbody>
            {#each stars as star (star.id)}
              <tr>
                <td>{star.title}</td>
                <td>{mb(star.audioSize)}</td>
                <td class="actions">
                  <button class="secondary outline" onclick={() => (editing = star)}>Modifier</button>
                  <button class="contrast outline" onclick={() => remove(star)}>Supprimer</button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <footer>
        <button class="secondary" onclick={() => signOut(auth)}>Se déconnecter</button>
      </footer>
    {/if}
  </article>
</div>

<style>
  .admin {
    position: fixed;
    inset: 0;
    z-index: 30;
    overflow-y: auto;
    padding: 16px;
    background: rgba(0, 0, 0, 0.75);
  }
  article {
    max-width: 40rem;
    margin: 0 auto;
  }
  header {
    display: flex;
    flex-direction: row-reverse;
    justify-content: space-between;
    align-items: center;
  }
  .close-admin {
    padding: 0 0.6rem;
    font-size: 1.4rem;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .actions button {
    padding: 0.3rem 0.7rem;
  }
</style>
