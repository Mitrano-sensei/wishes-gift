<script lang="ts">
  import { signInWithEmailAndPassword } from 'firebase/auth';
  import { auth } from './auth';

  let email = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      error = 'Identifiants incorrects.';
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit}>
  <label>
    E-mail
    <input type="email" bind:value={email} autocomplete="username" required />
  </label>
  <label>
    Mot de passe
    <input type="password" bind:value={password} autocomplete="current-password" required />
  </label>
  {#if error}<small>{error}</small>{/if}
  <button type="submit" aria-busy={busy} disabled={busy}>Se connecter</button>
</form>
