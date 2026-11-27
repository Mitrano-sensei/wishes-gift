import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Set VITE_BASE in CI to '/<repo-name>/' for GitHub Pages.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [svelte()],
  // Firestore SDK alone is ~500 kB; nothing to split further.
  build: { chunkSizeWarningLimit: 700 },
});
