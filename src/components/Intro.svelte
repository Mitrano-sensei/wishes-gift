<script lang="ts">
  let { name, onstart, onenter }: { name: string; onstart: () => void; onenter: () => void } = $props();
  let leaving = $state(false);

  function go() {
    if (leaving) return;
    leaving = true;
    onstart(); // inside the tap, so audio may start
    setTimeout(onenter, 1200); // text fade, then overlay fade
  }
</script>

<button class="intro" class:leaving onclick={go}>
  <span class="text">
    <span class="name" class:shown={name} aria-hidden={!name}>Le ciel de {name}</span>
    <span class="prompt">Touchez pour entrer</span>
  </span>
</button>

<style>
  .intro {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    border: 0;
    background: rgba(0, 0, 0, 0.55);
    color: #fff;
    font: inherit;
    font-size: clamp(1.1rem, 4vw, 1.6rem);
    letter-spacing: 0.08em;
    cursor: pointer;
    transition: opacity 0.8s ease 0.4s;
    z-index: 10;
  }
  .text {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    padding: 0 16px;
    transition: opacity 0.4s ease;
  }
  .name {
    font-family: 'Dancing Script', cursive;
    font-size: clamp(2.2rem, 9vw, 3.6rem);
    letter-spacing: 0;
    color: #ffd27a;
    overflow-wrap: anywhere;
    opacity: 0;
    transition: opacity 1s ease;
  }
  .name.shown {
    opacity: 1;
  }
  .prompt {
    animation: breathe 3s ease-in-out infinite;
  }
  .leaving,
  .leaving .text {
    opacity: 0;
    pointer-events: none;
  }
  @keyframes breathe {
    50% {
      opacity: 0.45;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .prompt {
      animation: none;
    }
  }
</style>
