# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

"Wishes": a static Svelte 5 + TypeScript site (Vite) on GitHub Pages, backed by Firebase Spark (Firestore + Email/Password Auth). Each friend gets a sky at `/<slug>`: a canvas of roaming stars; clicking one shows a rich-text message and plays optional audio. UI text is French.

## Commands

```sh
npm run dev          # http://localhost:5173
npm run check        # svelte-check, strict TS
npm test             # vitest unit tests (src/**/*.test.ts)
npx vitest run src/lib/stars.test.ts   # single test file (-t "<name>" for one test)
npm run test:rules   # firestore.rules tests in the emulator (needs Java 21)
npm run build && npm run preview
```

Firebase config comes from `.env` (`VITE_FIREBASE_*`, see `.env.example`). CI (`.github/workflows/deploy.yml`) runs check, test, test:rules, build on push to `master`, sets `VITE_BASE=/<repo>/`, and copies `index.html` to `404.html` because Pages has no rewrites (the app reads the slug from the path, `slugFromUrl` in `src/lib/stars.ts`).

## Plans

Feature plans live in `docs/plans/` (`<feature>_plan.md`). Each one is written for an agent to execute step by step. Read the relevant plan before working on that feature.

## Architecture

- `src/App.svelte`: public sky view. Loads `skies/{slug}` and its stars, renders via `src/lib/sky.ts` (canvas), opens `components/StarModal.svelte`. Opened stars are remembered in `localStorage`.
- Constellations: `sky.ts` draws each one as a rigid group that bounces off the screen edges. A click zooms on it through one focus camera (progress `p`, eased): the group moves to the center and grows, the rest of the sky spreads away (wrapped) and dims; `onFocus` tells `App.svelte` to show the name and back button. Edited in `src/admin/ConstellationForm.svelte` (SVG: tap two stars to link them, drag to move, « Aléatoire » for a spanning tree).
- Hidden admin entry: `src/lib/secret.ts` (`watchSecret`) — typing `etoile`, or 5 taps in the top-left corner within 2 s. Admin lives in `src/admin/` (`Admin.svelte` tabs Ciels/Sons, `StarForm`, `RichEditor` (Quill), `Recorder`, `SoundList`).
- `src/admin/upload.ts`: all Firestore writes (skies, stars, sounds, friends). Friends are created as Auth users via a secondary Firebase app, with a hidden email derived from username + slug; `friends/{uid}` grants write access to one sky.
- Data model in `src/lib/types.ts`: `skies/{slug}/stars/{id}` + `skies/{slug}/stars/{id}/image/0`, `skies/{slug}/constellations/{id}`, `sounds/{id}` + `sounds/{id}/chunks/{i}`, `friends/{uid}`. The slug is the doc ID and is immutable.
- A constellation holds its layout in a unit square (`stars: {id, x, y}[]`) and its links as `{a, b}` (Firestore forbids nested arrays). Star docs know nothing of it, and deleting a star does not touch it. Integrity is checked at render time by `resolveConstellations` (`src/lib/constellations.ts`): missing stars dropped, a friend constellation keeps only that friend's stars, a star claimed twice goes to the oldest constellation, fewer than 2 stars means not shown.
- Star images: one per star, compressed in the browser (`src/admin/image.ts`: max 1600 px, WebP/JPEG, under 900 KB; small GIFs kept as-is) into one `{ data: Bytes }` doc. Metadata (`StarImage`) sits on the star; star and image are written and deleted in one `writeBatch`, and the bytes load only when the star opens.
- Audio is stored in Firestore as 900 KB `Bytes` chunks (`src/lib/chunks.ts`), max 10 MB. Chunks are written before the sound doc, so a half-done upload is never visible; `createSound` cleans up chunks on failure.
- Star messages are HTML, sanitized with DOMPurify on render (`src/lib/richtext.ts`, also holds `FONTS`; fonts are loaded in `index.html`).

## Security model

`firestore.rules` is the real protection (the Firebase web config is public). The author is a hardcoded UID in `isAuthor()`; it must match `AUTHOR` in `firestore.rules.test.ts`. Friends may create stars and constellations signed with their own username in their own sky, and edit/delete only their own; the rules do not check which stars a constellation holds (see `resolveConstellations`); sound/chunk rules depend on write order (chunks before sound doc). Any rules change needs a matching case in `firestore.rules.test.ts`, and deploy via `npx firebase deploy --only firestore:rules --project flavie-wishes`.

## Workflow

Make every change on a feature branch, never directly on `master`. Merge into `master` only after the user has approved the changes and explicitly confirmed the ship.
