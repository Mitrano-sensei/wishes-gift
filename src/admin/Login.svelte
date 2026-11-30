<script lang="ts">
  import { signInWithEmailAndPassword } from 'firebase/auth';
  import { auth } from './auth';
  import { friendEmail } from './upload';

  let { slug }: { slug: string } = $props();

  let id = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      // The author types an e-mail; a friend types a username, mapped to its hidden e-mail for this sky.
      const login = id.includes('@') ? id.trim() : friendEmail(id.trim().toLowerCase(), slug);
      await signInWithEmailAndPassword(auth, login, password);
    } catch {
      error = 'Identifiants incorrects.';
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit}>
  <label>
    E-mail ou nom d'utilisateur
    <input bind:value={id} autocomplete="username" autocapitalize="none" required />
  </label>
  <label>
    Mot de passe
    <input type="password" bind:value={password} autocomplete="current-password" required />
  </label>
  {#if error}<small>{error}</small>{/if}
  <button type="submit" aria-busy={busy} disabled={busy}>Se connecter</button>
</form>
