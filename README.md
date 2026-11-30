# Ciel étoilé

A black sky of roaming stars. Click a message star to read a note and, if it has one, hear a recorded audio clip.
Each friend gets their own sky at `https://<user>.github.io/<repo>/<slug>`, for example `…/flavie-audio/flavie`.
Free stack: GitHub Pages + Firebase Spark (Firestore + Auth). Audio lives in Firestore as 900 KB binary chunks.

## Setup

1. Create a Firebase project on the **Spark** plan. Enable **Firestore** (production mode) and **Auth → Email/Password**.
2. In the Auth console, add one user (the author). Copy its UID into `firestore.rules` (in `isAuthor()`) and into `AUTHOR` in `firestore.rules.test.ts`, then publish the rules with
   `npx firebase deploy --only firestore:rules --project flavie-wishes` (or paste them into Firestore → Rules).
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
npm test         # unit tests
npm run test:rules  # Firestore rules tests in the emulator (needs Java 21)
npm run build && npm run preview
```

## Admin

- Desktop: type `etoile` anywhere on the page.
- Mobile: tap the top-left corner 5 times within 2 seconds.

Log in with the author e-mail, or, for a friend, with their username (on their sky's link). The admin has two tabs:

- **Ciels**: create a sky (friend's name + link slug), copy its link, rename it, delete it, or open it to add, edit and delete its stars.
  - The slug is the sky's ID and cannot be changed later. To change it, create a new sky.
  - Slugs can be guessed (`/marie`). Visitors cannot list skies, but use a less obvious slug such as `marie-7k3` if a sky must stay private.
  - The old root URL (`/`) and unknown slugs show "Ce ciel n'existe pas."
- **Sons**: the sound library. Upload once, then pick the sound in any star of any sky (or "Aucun son").
  mp3 / m4a / ogg / webm, max 10 MB. Sounds cannot be replaced; pick another one in the star instead.
  A sound used by a star cannot be deleted.
  Tip: export voice at 64–96 kbps mono to keep files small.

Star messages use a visual editor (bold, italic, underline, links, lists, colors, sizes and fonts).
The fonts are Playfair Display, Dancing Script, Caveat and Lora, loaded from Google Fonts in `index.html`.
To change them, edit `FONTS` in `src/lib/richtext.ts`, the font link in `index.html` and the picker labels in `src/admin/RichEditor.svelte`.

## Notes

- The Firebase web config is public by design. The Firestore rules are the real protection.
- Whoever opens a sky can read all its messages through the API, and fetch any sound whose ID they see. Accepted.
- GitHub Pages has no rewrites: the workflow copies `index.html` to `404.html`, so `/<slug>` loads the app with HTTP status 404.
  Browsers show it normally, but some link previews (WhatsApp, iMessage) may show no preview card.
- Opened stars (gold) are remembered per device in `localStorage`.
