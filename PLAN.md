# PLAN — Ciel étoilé (Christmas gift site)

## Context
This is a Christmas gift for a friend. The page is a black sky with slowly roaming white stars. Nearby stars are joined by lines, like constellations. Clicking a "message star" opens a written message and plays a recorded audio clip. A hidden, password-protected admin lets the author add stars. Everything must be free: GitHub Pages for hosting and the Firebase Spark plan (Firestore + Auth, no billing card).

## Decisions
- Audio is stored **inside Firestore as binary chunks**. Firebase Storage is not used because it needs the paid Blaze plan.
- Audio input is **file upload only** (mp3 / m4a / ogg / webm).
- Admin: a **secret gesture** opens a **Firebase email/password** login. Firestore rules allow writes only from the author's UID.
- Stars **roam randomly**. Many small **filler stars** get fainter, shorter links.
- Opened stars are remembered **per device** (`localStorage`) and shown in warm gold.
- All visible text is in **French**.
- A **"Touchez pour entrer"** intro screen comes first. It also unlocks audio autoplay.
- Stack: **Vite + Svelte 5 + TypeScript + Pico.css** (admin only).

## Stack
- **Vite** (`npm create vite@latest -- --template svelte-ts`) for the dev server, build and hot reload.
- **Svelte 5** components for the intro, message modal and admin. The sky stays a plain TS module that drives a `<canvas>`, with no framework in the render loop.
- **TypeScript** in strict mode. `svelte-check` runs in CI.
- **firebase** npm package (modular v10+). Imports are tree-shaken.
- **Pico.css v2, conditional build** (`@picocss/pico/css/pico.conditional.min.css`). It styles only elements inside `.pico`, so it applies to the admin modal and leaves the sky alone.
- Deploy: a GitHub Action builds `dist/` and publishes it with `actions/deploy-pages`. Set `base: '/<repo-name>/'` in `vite.config.ts`.
- Pin exact dependency versions in `package.json` and commit `package-lock.json`.

## Files
```
index.html                    Vite entry
vite.config.ts                svelte plugin, base path
tsconfig.json                 strict
package.json                  scripts: dev, build, check, preview
.env.example                  VITE_FIREBASE_* keys (config is public; .env just keeps it out of code)
firestore.rules               security rules (deploy via console)
.github/workflows/deploy.yml  npm ci, check, build, deploy-pages
src/main.ts                   mount App
src/app.css                   black bg, base styles, modal styles (non-admin)
src/lib/firebase.ts           init app, export db, auth
src/lib/types.ts              Star, StarDoc types
src/lib/stars.ts              listStars(), loadAudio(id) -> blob URL (cached), opened-state helpers
src/lib/sky.ts                canvas sim: star bodies, links, draw loop, hit test, pause/resume
src/lib/secret.ts             secret word + corner-tap detector -> callback
src/App.svelte                intro, canvas host, wires sky <-> modal, lazy-loads admin
src/components/Intro.svelte
src/components/StarModal.svelte
src/admin/Admin.svelte        dynamic import only -> separate chunk; login or panel
src/admin/Login.svelte
src/admin/StarForm.svelte     create/edit
src/admin/upload.ts           chunk + write, delete with chunks
README.md                     setup steps
PLAN.md
```

## Data model (Firestore)
- `stars/{id}`: `{ title, message, audioMime, chunkCount, audioSize, createdAt }`
- `stars/{id}/chunks/{index}`: `{ data: Bytes }`. Raw bytes go in via `Bytes.fromUint8Array`, **900 KB** per chunk (the doc limit is 1 MiB).
- Admin caps uploads at **10 MB** per file (about 11 docs). README tip: export voice at 64–96 kbps mono to keep files small.
- Spark limits are ample: 1 GiB stored, 50k reads/day, 20k writes/day, 10 GiB/month egress.

## Security rules
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /stars/{id} {
      allow read: if true;
      allow write: if request.auth != null && request.auth.uid == 'AUTHOR_UID';
      match /chunks/{i} {
        allow read: if true;
        allow write: if request.auth != null && request.auth.uid == 'AUTHOR_UID';
      }
    }
  }
}
```
The Firebase web config is public by design, so the rules are the real protection. Known limit: Firestore is publicly readable, so a tech-savvy person could read the messages through the API before clicking. Accepted.

## Sky (`src/lib/sky.ts`)
- `createSky(canvas, { onStarClick })` returns `{ setMessageStars, markOpened, pause, resume, destroy }`.
- The canvas is sized to the window × `devicePixelRatio` and resized on window resize.
- `Star = { x, y, vx, vy, r, kind: 'filler' | 'message', id?: string, opened: boolean }`.
- About 120 filler stars, scaled with screen area. Message stars come from Firestore and start at random positions.
- Motion: slow random velocity, with message stars slower so they stay clickable. Small random steering each frame. Stars wrap around the edges. Twinkle uses a sin-based alpha.
- Links: an O(n²) pair loop each frame, which is fine for about 150 stars.
  - message–message: threshold ~180px, alpha `1 - d/threshold`, width 1.
  - any pair with a filler: threshold ~90px, alpha × 0.35, width 0.5.
- Message stars: bigger radius, soft glow, gentle pulse. Opened ones are gold (`#ffd27a`).
- Hit test on `pointerdown`: nearest message star within 24px, generous for touch. Pointer cursor on hover (desktop).
- `pause()` while a modal is open. Honor `prefers-reduced-motion` with slower drift.

## Viewer flow
1. `Intro.svelte`: "Touchez pour entrer". A tap fades it out and starts the sky.
2. `listStars()` loads metadata only, no chunks.
3. A star click opens `StarModal` with `title` and `message`. Svelte text interpolation escapes them, so never use `{@html}`. It shows "Chargement…" while loading.
4. `loadAudio(id)` fetches the chunks ordered by index, builds `new Blob(parts, { type: audioMime })` and returns an object URL, cached per star. Playback uses `<audio controls autoplay>`.
5. Close (×, backdrop or Esc): pause the audio, mark the star opened in `localStorage`, call `sky.markOpened(id)`.
6. On error: show "Impossible de charger l'audio" with a "Réessayer" button.

## Secret gesture + admin
- `secret.ts` has two triggers:
  - Desktop: typing the secret word anywhere (a constant, e.g. `etoile`).
  - Mobile: 5 quick taps in the top-left 60×60px corner within 2 s.
- On trigger, `App.svelte` runs `await import('./admin/Admin.svelte')`. The admin code ships as a separate chunk that is not loaded for normal visits.
- `Admin.svelte` sits in a `<div class="pico">` modal. It watches `onAuthStateChanged` and shows `Login` (`signInWithEmailAndPassword`) or the panel.
- Panel (French):
  - Star list showing title and size, with Modifier and Supprimer. Delete asks for confirmation, then removes the chunks first and the doc last.
  - `StarForm`: titre, message (textarea), fichier audio. It checks for `audio/*` and ≤ 10 MB. It writes the chunks first and the star doc last, so a failed upload never leaves a broken star. Progress shows as "Envoi 3/8" in a `<progress>`. Editing changes text only, with an optional audio replacement.
  - "Se déconnecter" button.
- After a save, the list is fetched again and `sky.setMessageStars()` adds the new stars.

## Setup (README)
1. Create a Firebase project on the Spark plan. Enable Firestore (production mode) and Auth → Email/Password.
2. Add one user in the Auth console. Copy its UID into `firestore.rules` and publish the rules.
3. Register a Web app and put its config in `.env` (`VITE_FIREBASE_API_KEY`, etc.). For CI, add the same values as GitHub repo variables.
4. Add `<user>.github.io` to Auth → Authorized domains.
5. Push to GitHub. In Settings → Pages, set the source to "GitHub Actions".

## Skipped on purpose
SvelteKit and routing (single page), App Check, in-browser recording, audio re-encoding, a Christmas date lock, cross-device opened state, a unit test framework (`svelte-check` plus manual checks cover it).

## Verification
1. `npm run check` passes with no type errors. `npm run dev` serves `http://localhost:5173`.
2. Intro → the sky renders, stars drift, links fade in and out, filler links are fainter.
3. Type the secret word → log in → create a star with a ~5 MB mp3. It appears, and the Firestore console shows the doc plus 6 chunks.
4. Click the star → the message shows and the audio plays fully. Close it → the star turns gold. Reload → it is still gold.
5. Network tab: the admin chunk is not loaded until the gesture.
6. Rules check: signed out, a write attempt fails with `permission-denied`.
7. Mobile (devtools device mode plus a real phone): tap hit area, corner-tap gesture, modal layout, audio playback.
8. `npm run build && npm run preview` works with the base path. Then push, and repeat steps 3–4 on the live Pages URL.
