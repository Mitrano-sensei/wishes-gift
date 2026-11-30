<script lang="ts">
  import { signInWithEmailAndPassword } from 'firebase/auth';
  import { auth } from './auth';
  import { friendEmail } from './upload';

  let { mode, slug }: { mode: 'author' | 'friend'; slug: string } = $props();

  let email = $state('');
  let username = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const login = mode === 'friend' ? friendEmail(username.trim().toLowerCase(), slug) : email;
      await signInWithEmailAndPassword(auth, login, password);
    } catch {
      error = 'Identifiants incorrects.';
    } finally {
      busy = false;
    }
  }
</script>

{#if mode === 'friend' && !slug}
  <p>Ouvrez le lien de votre ciel pour vous connecter.</p>
{:else}
  <form onsubmit={submit}>
    {#if mode === 'friend'}
      <label>
        Nom d'utilisateur
        <input bind:value={username} autocomplete="username" autocapitalize="none" required />
      </label>
    {:else}
      <label>
        E-mail
        <input type="email" bind:value={email} autocomplete="username" required />
      </label>
    {/if}
    <label>
      Mot de passe
      <input type="password" bind:value={password} autocomplete="current-password" required />
    </label>
    {#if error}<small>{error}</small>{/if}
    <button type="submit" aria-busy={busy} disabled={busy}>Se connecter</button>
  </form>
{/if}
