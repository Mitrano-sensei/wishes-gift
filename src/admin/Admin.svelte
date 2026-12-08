<script lang="ts">
  import '@picocss/pico/css/pico.conditional.min.css';
  import { fade, scale } from 'svelte/transition';
  import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
  import { auth } from './auth';
  import { forgetImage, getSky, listConstellations, listStars, skyUrl } from '../lib/stars';
  import type { Constellation, Friend, Sky, Sound, Star } from '../lib/types';
  import { DEFAULT_CONSTELLATION_COLOR, HEX_RE, eligibleStars } from '../lib/constellations';
  import ConstellationForm from './ConstellationForm.svelte';
  import Login from './Login.svelte';
  import SoundList from './SoundList.svelte';
  import StarForm from './StarForm.svelte';
  import {
    addFriend,
    createSky,
    getFriend,
    listFriends,
    listSkies,
    listSounds,
    removeConstellation,
    removeFriend,
    removeSky,
    removeStar,
    updateSky,
  } from './upload';
  import { skyColors } from '../lib/sky';

  let { onclose, onchange, slug }: { onclose: () => void; onchange: () => void; slug: string } =
    $props();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = (n: number) => (reduced ? 0 : n);

  let user: User | null | undefined = $state();
  /** Guessed from `friends/{uid}`; the rules stay the source of truth. */
  let role: 'author' | 'friend' | undefined = $state();
  let friendSky = $state('');
  let friendUser = $state('');
  let friends: Friend[] = $state([]);
  let friendName = $state('');
  let friendPassword = $state('');
  let addingFriend = $state(false);
  let tab: 'skies' | 'sounds' = $state('skies');
  let skies: Sky[] = $state([]);
  let starsBySky: Record<string, Star[]> = $state({});
  let constellationsBySky: Record<string, Constellation[]> = $state({});
  let sounds: Sound[] = $state([]);
  let openSlug: string | undefined = $state();
  let editing: Star | 'new' | undefined = $state();
  let editingConstellation: Constellation | 'new' | undefined = $state();
  let error = $state('');
  let copied = $state('');
  let colors = $state(skyColors());

  let newName = $state('');
  let newSlug = $state('');
  let slugTouched = false;
  let creating = $state(false);

  // Counted client-side from every sky's stars: tiny data, and no collection-group index needed.
  let usage = $derived.by(() => {
    const m = new Map<string, number>();
    for (const list of Object.values(starsBySky))
      for (const s of list) if (s.soundId) m.set(s.soundId, (m.get(s.soundId) ?? 0) + 1);
    for (const s of skies) if (s.ambientSoundId) m.set(s.ambientSoundId, (m.get(s.ambientSoundId) ?? 0) + 1);
    return m;
  });
  let soundName = $derived(new Map(sounds.map((s) => [s.id, s.name])));
  let openSky = $derived(skies.find((s) => s.id === openSlug));
  let me = $derived(role === 'friend' ? friendUser : null);
  // Enough free stars for a new constellation?
  let canGroup = $derived(
    !!openSlug && eligibleStars(starsBySky[openSlug] ?? [], constellationsBySky[openSlug] ?? [], me).length >= 2,
  );

  const toSlug = (name: string) =>
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);

  async function refresh() {
    error = '';
    try {
      if (role === 'friend') {
        const [sky, list] = await Promise.all([getSky(friendSky), listSounds(friendSky)]);
        skies = sky ? [sky] : [];
        sounds = list;
        openSlug = friendSky;
      } else {
        [skies, sounds] = await Promise.all([listSkies(), listSounds()]);
        if (openSlug) friends = await listFriends(openSlug);
      }
      const [lists, groups] = await Promise.all([
        Promise.all(skies.map((s) => listStars(s.id))),
        Promise.all(skies.map((s) => listConstellations(s.id))),
      ]);
      starsBySky = Object.fromEntries(skies.map((s, i) => [s.id, lists[i]]));
      constellationsBySky = Object.fromEntries(skies.map((s, i) => [s.id, groups[i]]));
    } catch (e) {
      error = `Erreur de chargement : ${(e as Error).message}`;
    }
  }

  async function changed() {
    await refresh();
    onchange();
  }

  async function run(label: string, action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      error = `${label} : ${(e as Error).message}`;
      return;
    }
    await changed();
  }

  async function addSky(e: SubmitEvent) {
    e.preventDefault();
    creating = true;
    await run('Création impossible', () => createSky(newSlug, newName.trim()));
    creating = false;
    if (!error) {
      newName = newSlug = '';
      slugTouched = false;
    }
  }

  function rename(sky: Sky) {
    const name = prompt('Nouveau nom', sky.name)?.trim();
    if (name && name !== sky.name) run('Renommage impossible', () => updateSky(sky.id, { name }));
  }

  function deleteSky(sky: Sky) {
    const n = starsBySky[sky.id]?.length ?? 0;
    if (!confirm(`Supprimer le ciel « ${sky.name} » et ses ${n} étoile(s) ? Les sons sont gardés.`))
      return;
    run('Suppression impossible', () => removeSky(sky.id));
  }

  function deleteStar(star: Star) {
    if (!confirm(`Supprimer « ${star.title} » ?`)) return;
    run('Suppression impossible', () => removeStar(openSlug!, star));
  }

  function deleteConstellation(c: Constellation) {
    if (!confirm(`Supprimer la constellation « ${c.name || 'Sans nom'} » ? Ses étoiles sont gardées.`)) return;
    run('Suppression impossible', () => removeConstellation(openSlug!, c.id));
  }

  async function constellationSaved() {
    editingConstellation = undefined;
    await changed();
  }

  async function copy(slug: string) {
    await navigator.clipboard.writeText(skyUrl(slug));
    copied = slug;
    setTimeout(() => copied === slug && (copied = ''), 1500);
  }

  async function openSkyPanel(id: string) {
    openSlug = id;
    colors = skyColors(skies.find((s) => s.id === id)?.colors);
    friends = [];
    try {
      friends = await listFriends(id);
    } catch (e) {
      error = `Erreur de chargement : ${(e as Error).message}`;
    }
  }

  async function addFriendSubmit(e: SubmitEvent) {
    e.preventDefault();
    addingFriend = true;
    await run('Ajout impossible', () => addFriend(openSlug!, friendName.trim(), friendPassword));
    addingFriend = false;
    if (!error) friendName = friendPassword = '';
  }

  function deleteFriend(f: Friend) {
    if (!confirm(`Retirer l'accès de « ${f.username} » ?`)) return;
    run('Retrait impossible', () => removeFriend(f.id));
  }

  async function saved() {
    if (editing && editing !== 'new') forgetImage(editing.id);
    editing = undefined;
    await changed();
  }

  $effect(() =>
    onAuthStateChanged(auth, async (u) => {
      role = undefined;
      if (u) {
        try {
          const friend = await getFriend(u.uid);
          friendSky = friend?.sky ?? '';
          friendUser = friend?.username ?? '';
          role = friend ? 'friend' : 'author';
        } catch (e) {
          error = `Erreur de chargement : ${(e as Error).message}`;
          role = 'author';
        }
      }
      user = u;
      if (u && (role === 'author' || friendSky === slug)) refresh();
    }),
  );
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !editing && !editingConstellation && onclose()} />

<div class="pico admin" transition:fade={{ duration: ms(300) }}>
  <!-- div, not <article>: Pico's card rules would override the .glass look -->
  <div class="panel glass" in:scale={{ start: 0.92, duration: ms(350) }} out:fade={{ duration: ms(200) }}>
    <header>
      <button class="close-admin" aria-label="Fermer" onclick={onclose}>×</button>
      <strong>Administration</strong>
    </header>

    {#if user === undefined}
      <p aria-busy="true">Chargement…</p>
    {:else if user === null}
      <Login {slug} />
    {:else if role === 'friend' && friendSky !== slug}
      <p>Ce compte n'est pas pour ce ciel.</p>
      <button class="secondary" onclick={() => signOut(auth)}>Se déconnecter</button>
    {:else if editing && openSlug}
      <StarForm
        slug={openSlug}
        star={editing === 'new' ? undefined : editing}
        {sounds}
        soundSky={openSlug}
        author={role === 'friend' ? friendUser : null}
        onsaved={saved}
        oncancel={() => (editing = undefined)}
      />
    {:else if editingConstellation && openSlug}
      {@const c = editingConstellation === 'new' ? undefined : editingConstellation}
      <ConstellationForm
        slug={openSlug}
        constellation={c}
        stars={starsBySky[openSlug] ?? []}
        others={(constellationsBySky[openSlug] ?? []).filter((o) => o.id !== c?.id)}
        author={me}
        colors={skyColors(openSky?.colors)}
        onsaved={constellationSaved}
        oncancel={() => (editingConstellation = undefined)}
      />
    {:else}
      <div role="group">
        <button class:outline={tab !== 'skies'} onclick={() => (tab = 'skies')}>Ciels</button>
        <button class:outline={tab !== 'sounds'} onclick={() => (tab = 'sounds')}>Sons</button>
      </div>
      {#if error}<p class="pico-color-red-500">{error}</p>{/if}

      {#if tab === 'sounds'}
        <SoundList {sounds} {usage} sky={role === 'friend' ? friendSky : null} onchange={changed} />
      {:else if openSky}
        {#if role === 'author'}
          <button class="secondary outline" onclick={() => (openSlug = undefined)}>← Ciels</button>
        {/if}
        <h3>{openSky.name} <small>/{openSky.id}</small></h3>
        <button onclick={() => (editing = 'new')}>Nouvelle étoile</button>
        {#if !starsBySky[openSky.id]?.length}
          <p>Aucune étoile pour l'instant.</p>
        {:else}
          <table>
            <tbody>
              {#each starsBySky[openSky.id] as star (star.id)}
                <tr>
                  <td>{star.title}</td>
                  <td><small>{star.soundId ? (soundName.get(star.soundId) ?? '?') : 'Aucun son'}{#if star.image} · Image{/if}</small></td>
                  <td class="actions">
                    {#if role === 'author' || star.author === friendUser}
                      <button class="secondary outline" onclick={() => (editing = star)}>Modifier</button>
                      <button class="contrast outline" onclick={() => deleteStar(star)}>Supprimer</button>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}

        <h3>Constellations</h3>
        <button onclick={() => (editingConstellation = 'new')} disabled={!canGroup}>Nouvelle constellation</button>
        {#if !canGroup}<p><small>Il faut au moins deux étoiles libres.</small></p>{/if}
        {#if constellationsBySky[openSky.id]?.length}
          {@const ids = new Set((starsBySky[openSky.id] ?? []).map((s) => s.id))}
          <table>
            <tbody>
              {#each constellationsBySky[openSky.id] as c (c.id)}
                <tr>
                  <td>
                    <span class="swatch" style:background={HEX_RE.test(c.color) ? c.color : DEFAULT_CONSTELLATION_COLOR}></span>
                    {#if c.name}{c.name}{:else}<em>Sans nom</em>{/if}
                  </td>
                  <td><small>{c.stars.filter((s) => ids.has(s.id)).length} étoile(s)</small></td>
                  <td class="actions">
                    {#if role === 'author' || c.author === friendUser}
                      <button class="secondary outline" onclick={() => (editingConstellation = c)}>Modifier</button>
                      <button class="contrast outline" onclick={() => deleteConstellation(c)}>Supprimer</button>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}

        {#if role === 'author'}
          <h3>Couleurs</h3>
          <form onsubmit={(e) => { e.preventDefault(); run('Enregistrement impossible', () => updateSky(openSlug!, { colors: [...colors] })); }}>
            <div class="grid">
              <label>Centre <input type="color" bind:value={colors[0]} /></label>
              <label>Bord <input type="color" bind:value={colors[1]} /></label>
            </div>
            <button type="submit">Enregistrer les couleurs</button>
          </form>

          <h3>Musique d'ambiance</h3>
          <select
            aria-label="Musique d'ambiance"
            value={openSky.ambientSoundId ?? ''}
            onchange={(e) => {
              const ambientSoundId = e.currentTarget.value || null;
              run('Enregistrement impossible', () => updateSky(openSlug!, { ambientSoundId }));
            }}
          >
            <option value="">Aucune</option>
            {#each sounds as s (s.id)}
              <option value={s.id}>{s.name}</option>
            {/each}
          </select>

          <h3>Amis</h3>
          {#if friends.length === 0}
            <p>Aucun ami pour ce ciel.</p>
          {:else}
            <table>
              <tbody>
                {#each friends as f (f.id)}
                  <tr>
                    <td>{f.username}</td>
                    <td class="actions">
                      <button class="contrast outline" onclick={() => deleteFriend(f)}>Retirer</button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
          <form onsubmit={addFriendSubmit}>
            <div class="grid">
              <label>
                Nom d'utilisateur
                <input
                  bind:value={friendName}
                  required
                  minlength="2"
                  maxlength="20"
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  autocomplete="off"
                />
              </label>
              <label>
                Mot de passe
                <input bind:value={friendPassword} required minlength="6" autocomplete="new-password" />
              </label>
            </div>
            <small>L'ami·e ouvre le lien de ce ciel, tape « etoile » (ou touche 5 fois le coin haut-gauche), puis se connecte avec ce nom.</small>
            <button type="submit" aria-busy={addingFriend} disabled={addingFriend}>Ajouter</button>
          </form>
        {/if}
      {:else if role === 'friend'}
        <p>Ce ciel n'existe plus.</p>
      {:else}
        {#if skies.length === 0}
          <p>Aucun ciel pour l'instant.</p>
        {:else}
          <table>
            <tbody>
              {#each skies as sky (sky.id)}
                <tr>
                  <td>{sky.name}<br /><small>/{sky.id} · {starsBySky[sky.id]?.length ?? 0} étoile(s)</small></td>
                  <td class="actions">
                    <button onclick={() => openSkyPanel(sky.id)}>Ouvrir</button>
                    <button class="secondary outline" onclick={() => copy(sky.id)}>
                      {copied === sky.id ? 'Copié !' : 'Copier le lien'}
                    </button>
                    <button class="secondary outline" onclick={() => rename(sky)}>Renommer</button>
                    <button class="contrast outline" onclick={() => deleteSky(sky)}>Supprimer</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}

        <form onsubmit={addSky}>
          <h3>Nouveau ciel</h3>
          <div class="grid">
            <label>
              Prénom de l'ami·e
              <input
                bind:value={newName}
                oninput={() => !slugTouched && (newSlug = toSlug(newName))}
                required
                maxlength="80"
              />
            </label>
            <label>
              Lien
              <input
                bind:value={newSlug}
                oninput={() => (slugTouched = true)}
                required
                minlength="2"
                maxlength="40"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
              />
            </label>
          </div>
          <small>Le lien ne peut pas être changé ensuite. Un lien simple (ex. /marie) peut être deviné.</small>
          <button type="submit" aria-busy={creating} disabled={creating}>Créer</button>
        </form>
      {/if}

      <footer>
        <button class="secondary" onclick={() => signOut(auth)}>Se déconnecter</button>
      </footer>
    {/if}
  </div>
</div>

<style>
  .admin {
    position: fixed;
    inset: 0;
    z-index: 30;
    overflow-y: auto;
    padding: 16px;
    background: rgba(0, 0, 0, 0.4);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
  }
  .panel {
    max-width: 52rem;
    margin: 0 auto;
    padding: var(--pico-block-spacing-vertical) var(--pico-block-spacing-horizontal);
  }
  header {
    margin-bottom: var(--pico-block-spacing-vertical);
    display: flex;
    flex-direction: row-reverse;
    justify-content: space-between;
    align-items: center;
  }
  header strong {
    font-family: 'Playfair Display', Georgia, serif;
    font-weight: normal;
    font-size: 1.25rem;
    color: #ffd27a;
  }
  footer {
    margin-top: var(--pico-block-spacing-vertical);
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
  .swatch {
    display: inline-block;
    width: 0.9em;
    height: 0.9em;
    margin-right: 0.4em;
    border-radius: 50%;
    vertical-align: -0.1em;
  }
</style>
