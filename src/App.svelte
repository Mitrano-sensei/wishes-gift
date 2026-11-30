<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import Intro from './components/Intro.svelte';
  import StarModal from './components/StarModal.svelte';
  import { createSky, type SkyCanvas } from './lib/sky';
  import { getOpened, getSky, listStars, saveOpened, slugFromUrl } from './lib/stars';
  import { watchSecret } from './lib/secret';
  import type { Star } from './lib/types';

  let canvas: HTMLCanvasElement;
  let sky: SkyCanvas | undefined;
  const slug = slugFromUrl();
  let missing = $state(false);
  let entered = $state(false);
  let stars: Star[] = $state([]);
  let current: Star | undefined = $state();
  type LoginMode = 'author' | 'friend';
  let AdminComp:
    | Component<{ onclose: () => void; onchange: () => void; loginMode: LoginMode; slug: string }>
    | undefined = $state();
  let adminOpen = $state(false);
  let loginMode: LoginMode = $state('author');
  let loadError = $state(false);

  async function refresh() {
    try {
      missing = !slug || !(await getSky(slug));
      stars = missing ? [] : await listStars(slug);
      loadError = false;
    } catch (e) {
      console.error(e);
      loadError = true;
      return;
    }
    const opened = getOpened();
    sky?.setMessageStars(stars.map((s) => ({ id: s.id, opened: opened.has(s.id) })));
  }

  function enter() {
    entered = true;
    sky?.resume();
  }

  function openStar(id: string) {
    current = stars.find((s) => s.id === id);
    if (current) sky?.pause();
  }

  function closeStar() {
    if (current) {
      saveOpened(current.id);
      sky?.markOpened(current.id);
    }
    current = undefined;
    if (!adminOpen) sky?.resume();
  }

  async function openAdmin(mode: LoginMode) {
    if (adminOpen) return;
    loginMode = mode;
    AdminComp ??= (await import('./admin/Admin.svelte')).default;
    adminOpen = true;
    sky?.pause();
  }

  function closeAdmin() {
    adminOpen = false;
    if (entered && !current) sky?.resume();
  }

  onMount(() => {
    sky = createSky(canvas, { onStarClick: openStar });
    refresh();
    const stopSecret = watchSecret({
      etoile: () => openAdmin('author'),
      ami: () => openAdmin('friend'),
    });
    return () => {
      stopSecret();
      sky?.destroy();
    };
  });
</script>

<canvas bind:this={canvas} aria-label="Ciel étoilé"></canvas>

{#if loadError}
  <p class="load-error" role="alert">Le ciel n'a pas pu se charger, rechargez la page.</p>
{:else if missing && entered}
  <p class="load-error">Ce ciel n'existe pas.</p>
{/if}

{#if !entered}
  <Intro onenter={enter} />
{/if}

{#if current}
  <StarModal star={current} onclose={closeStar} />
{/if}

{#if adminOpen && AdminComp}
  <AdminComp onclose={closeAdmin} onchange={refresh} {loginMode} {slug} />
{/if}
