# Ciel étoilé

A black sky of roaming stars. Click a message star to read a note and hear a recorded audio clip.
Free stack: GitHub Pages + Firebase Spark (Firestore + Auth). Audio lives in Firestore as 900 KB binary chunks.

## Setup

1. Create a Firebase project on the **Spark** plan. Enable **Firestore** (production mode) and **Auth → Email/Password**.
2. In the Auth console, add one user (the author). Copy its UID into `firestore.rules` in place of `AUTHOR_UID`, then paste the rules into Firestore → Rules and publish.
3. Register a **Web app**. Copy `.env.example` to `.env` and fill in its config values.
   For CI, add the same `VITE_FIREBASE_*` names as **GitHub repo variables** (Settings → Secrets and variables → Actions → Variables).
4. Add `<user>.github.io` to Auth → Settings → **Authorized domains**.
5. Push to GitHub on `master`. In Settings → Pages, set the source to **GitHub Actions**.
   The workflow sets the Vite `base` to `/<repo-name>/` automatically.

## Develop

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # svelte-check, strict TS
npm run build && npm run preview
```

## Admin

- Desktop: type `etoile` anywhere on the page.
- Mobile: tap the top-left corner 5 times within 2 seconds.

Log in with the author account, then add, edit or delete stars. Audio upload: mp3 / m4a / ogg / webm, max 10 MB.
Tip: export voice at 64–96 kbps mono to keep files small.

## Notes

- The Firebase web config is public by design. The Firestore rules are the real protection.
- Firestore is publicly readable, so a tech-savvy visitor could read the messages through the API. Accepted.
- Opened stars (gold) are remembered per device in `localStorage`.
