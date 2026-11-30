const TAPS = 5;
const TAP_WINDOW_MS = 2000;
const CORNER = 60;

/**
 * Calls `words[w]` when word `w` is typed. Tapping the top-left corner 5× in 2 s calls `words.etoile`.
 */
export function watchSecret(words: Record<string, () => void>): () => void {
  const max = Math.max(...Object.keys(words).map((w) => w.length));
  let typed = '';
  let taps: number[] = [];

  const onKey = (e: KeyboardEvent) => {
    if (e.key.length !== 1) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    typed = (typed + e.key.toLowerCase()).slice(-max);
    const word = Object.keys(words).find((w) => typed.endsWith(w));
    if (word) {
      typed = '';
      words[word]();
    }
  };

  const onPointer = (e: PointerEvent) => {
    if (e.clientX > CORNER || e.clientY > CORNER) return;
    const now = performance.now();
    taps = taps.filter((t) => now - t < TAP_WINDOW_MS);
    taps.push(now);
    if (taps.length >= TAPS) {
      taps = [];
      words.etoile?.();
    }
  };

  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onPointer, true);
  return () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onPointer, true);
  };
}
