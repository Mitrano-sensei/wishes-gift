const WORD = 'etoile';
const TAPS = 5;
const TAP_WINDOW_MS = 2000;
const CORNER = 60;

/** Calls `onTrigger` when the secret word is typed or the top-left corner is tapped 5× in 2 s. */
export function watchSecret(onTrigger: () => void): () => void {
  let typed = '';
  let taps: number[] = [];

  const onKey = (e: KeyboardEvent) => {
    if (e.key.length !== 1) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    typed = (typed + e.key.toLowerCase()).slice(-WORD.length);
    if (typed === WORD) {
      typed = '';
      onTrigger();
    }
  };

  const onPointer = (e: PointerEvent) => {
    if (e.clientX > CORNER || e.clientY > CORNER) return;
    const now = performance.now();
    taps = taps.filter((t) => now - t < TAP_WINDOW_MS);
    taps.push(now);
    if (taps.length >= TAPS) {
      taps = [];
      onTrigger();
    }
  };

  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onPointer, true);
  return () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onPointer, true);
  };
}
