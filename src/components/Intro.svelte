<script lang="ts">
  let { onenter }: { onenter: () => void } = $props();
  let leaving = $state(false);

  function go() {
    if (leaving) return;
    leaving = true;
    setTimeout(onenter, 800);
  }
</script>

<button class="intro" class:leaving onclick={go}>
  <span>Touchez pour entrer</span>
</button>

<style>
  .intro {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    border: 0;
    background: #000;
    color: #fff;
    font: inherit;
    font-size: clamp(1.1rem, 4vw, 1.6rem);
    letter-spacing: 0.08em;
    cursor: pointer;
    transition: opacity 0.8s ease;
    z-index: 10;
  }
  .intro span {
    animation: breathe 3s ease-in-out infinite;
  }
  .leaving {
    opacity: 0;
    pointer-events: none;
  }
  @keyframes breathe {
    50% {
      opacity: 0.45;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .intro span {
      animation: none;
    }
  }
</style>
