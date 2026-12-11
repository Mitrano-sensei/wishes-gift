const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Transition duration: `n` ms, or 0 when the user asks for less motion. */
export const ms = (n: number) => (reduced ? 0 : n);
