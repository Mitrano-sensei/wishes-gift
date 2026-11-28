# PLAN — Ciel étoilé v2: several skies, rich text, sound library, cursor links

## Context
The site works for one friend: one sky with stars in `stars/{id}`, each with a message and a required audio clip stored as chunks in `stars/{id}/chunks/{i}`. The author wants to gift a sky to several friends. v2 adds:

1. **Several skies.** Each friend gets their own sky at a readable URL, such as `/flavie`.
2. **Rich text** messages, edited in a **visual editor**: bold, italic, underline, links, paragraphs, **colors, fonts and sizes**.
3. **Reusable sounds.** One uploaded sound can be used by many stars, in any sky.
4. **Optional sound.** A star can have a message and no sound.
5. **Cursor as a star.** The mouse pointer (or a finger on touch) links to nearby stars, like a star does.

Everything stays free: GitHub Pages and the Firebase Spark plan.

## Decisions
- **Sky URL:** `https://<user>.github.io/<repo>/<slug>`, for example `…/flavie-audio/flavie`. The slug is the sky's Firestore doc ID.
- **SPA fallback on GitHub Pages:** Pages has no rewrites, but it serves `404.html` for unknown paths. The deploy workflow copies `dist/index.html` to `dist/404.html`, and the app reads the slug from `location.pathname`. Known limit: the page comes back with HTTP status 404. Browsers show it normally, but some link previews (WhatsApp, iMessage) may show no preview card. Accepted.
- **The slug cannot change.** It is the doc ID. Renaming changes only the display `name`. To change a slug, create a new sky.
- **Slugs can be guessed.** A friend could try `/marie`. Visitors still cannot *list* skies, because the rules allow `get` only. If a sky must stay private, give it a less obvious slug such as `marie-7k3`. The admin form says so in a hint.
- **Stars live under their sky:** `skies/{slug}/stars/{starId}`. A subcollection needs no composite index.
- **Sounds are a top-level library:** `sounds/{soundId}` + `sounds/{soundId}/chunks/{i}`. A star stores `soundId: string | null`.
- **Sounds are immutable.** To change a star's audio, pick another sound. This removes the current "overwrite chunks in place" shortcut in `updateStar`.
- **Visual editor: Quill 2** (`quill@2.0.3`). Its built-in "snow" toolbar already has bold, italic, underline, color, background, font, size, link and lists, so no toolbar code is needed. Tiptap was the alternative. It is headless and needs a hand-built toolbar, which means more code for the same result.
- **Quill loads only in the admin chunk.** Visitors never download it.
- **Storage:** `message` holds HTML from `quill.getSemanticHTML()`.
- **Inline styles, not classes.** Font, size and color are registered as Quill **style attributors**. The stored HTML then carries `style="font-family:…; color:…"` and needs no Quill CSS on the viewer side.
- **Viewer sanitizing: DOMPurify** (`dompurify@3.5.0`, about 20 kB). Only the author can write, but the viewer still runs `{@html}`, so the HTML is sanitized before render. Tags are allowlisted, and links are forced to `target="_blank" rel="noopener"`.
- **Fonts:** a whitelist of 4 Google Fonts, plus the default font. They are loaded in `index.html` with one Google Fonts `<link>` (with `display=swap`) so the viewer renders them too:
  - Playfair Display (elegant)
  - Dancing Script (handwritten)
  - Caveat (casual)
  - Lora (reading)
- **The cursor is a virtual star** that is only drawn, never moved by the simulation and never clickable.
- Opened-state stays in `localStorage` keyed by star ID. Star IDs are unique across skies.

## Data model (Firestore)
- `skies/{slug}`: `{ name, createdAt }`. The slug must match `^[a-z0-9]+(-[a-z0-9]+)*$` and be 2–40 characters. `name` shows only in the admin.
- `skies/{slug}/stars/{starId}`: `{ title, message /* sanitized-on-render HTML */, soundId: string | null, createdAt }`
- `sounds/{soundId}`: `{ name, mime, chunkCount, size, createdAt }`
- `sounds/{soundId}/chunks/{i}`: `{ data: Bytes }`. Same 900 KB chunks and 10 MB cap as today.
- Old `stars/{id}` + `chunks` are migrated once (see Migration), then removed.

## Security rules (`firestore.rules`)
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function isAuthor() {
      return request.auth != null && request.auth.uid == 'T5NMsRr53Od9DJQAbsFRXwYuHtW2';
    }
    match /skies/{sky} {
      allow get: if true;
      allow list, write: if isAuthor();
      match /stars/{id} {
        allow read: if true;
        allow write: if isAuthor();
      }
    }
    match /sounds/{id} {
      allow get: if true;
      allow list, write: if isAuthor();
      match /chunks/{i} {
        allow read: if true;
        allow write: if isAuthor();
      }
    }
    // Remove after migration.
    match /stars/{id} {
      allow read, write: if isAuthor();
      match /chunks/{i} { allow read, write: if isAuthor(); }
    }
  }
}
```
Known limit: whoever opens a sky can read every message in it through the API before clicking, and can fetch any sound whose ID they see. Same trade-off as v1. Accepted.

## Changes by file

### Dependencies
`npm i -E quill@2.0.3 dompurify@3.5.0`. Pin exact versions as in v1. DOMPurify ships its own types.

### `.github/workflows/deploy.yml`
After `npm run build`, add `- run: cp dist/index.html dist/404.html`.

### `index.html`
Add the Google Fonts `<link rel="preconnect">` and the stylesheet link for the 4 fonts.

### `vite.config.ts`
No change. Vite dev and preview already fall back to `index.html` for unknown paths.

### `src/lib/types.ts`
- `SkyDoc { name; createdAt }`, `Sky` = `SkyDoc & { id }`. Rename the canvas type in `sky.ts` to `SkyCanvas` to avoid a name clash.
- `StarDoc { title; message; soundId: string | null; createdAt }`. Remove `audioMime`, `chunkCount` and `audioSize`.
- `SoundDoc { name; mime; chunkCount; size; createdAt }`, `Sound` = `SoundDoc & { id }`.

### `src/lib/stars.ts`
- `slugFromUrl()`: strip `import.meta.env.BASE_URL` from `location.pathname`, trim the slashes and lowercase. An empty result means no sky.
- `skyUrl(slug)`: `location.origin + import.meta.env.BASE_URL + slug`. The admin uses it for "Copier le lien".
- `getSky(slug)`: returns the sky doc, or `undefined` if it does not exist.
- `listStars(slug)`: queries `skies/{slug}/stars` ordered by `createdAt`.
- `getSound(id)`: fetches one sound doc. The modal needs `mime` and `chunkCount`.
- `loadAudio(sound)`: reads `sounds/{id}/chunks`. Cache by **sound ID**, so a sound shared by several stars downloads once.
- `forgetAudio(soundId)` stays as it is.

### `src/lib/richtext.ts` (new, shared by viewer and admin)
- `FONTS`: the whitelist, as `{ label, css }[]`. Quill's font picker and the `index.html` link use the same list.
- `SIZES`: `['0.85em', '1.25em', '1.6em']` (small, large, huge; normal = no style).
- `sanitize(html)`: `DOMPurify.sanitize(html, { ALLOWED_TAGS: ['p','br','strong','em','u','s','a','span','ol','ul','li','h2','h3'], ALLOWED_ATTR: ['href','style','target','rel'] })`.
  - An `afterSanitizeAttributes` hook sets `target="_blank" rel="noopener"` on links.
  - Allowed URL schemes: DOMPurify defaults, which already block `javascript:`.
- `textToHtml(text)`: escapes plain text and wraps it in `<p>` per line. Used only by the migration.

### `src/admin/RichEditor.svelte` (new)
- Props: `value` (HTML, bindable).
- On mount:
  1. Register `attributors/style/font`, `attributors/style/size` and `attributors/style/color` (plus `background`) with the `FONTS` and `SIZES` whitelists.
  2. Create `new Quill(el, { theme: 'snow', modules: { toolbar } })`. The toolbar has: font, size, bold, italic, underline, color, background, link, ordered and bullet list, clean.
  3. Load content with `quill.clipboard.dangerouslyPasteHTML(value)`.
- On `text-change`: `value = quill.getSemanticHTML()`. An empty editor gives `<p></p>`. Treat that as empty for the "required" check.
- Import `quill/dist/quill.snow.css` here, so it stays in the admin chunk.
- Style the editor area with a black background and white default text, close to the modal look. The editor then doubles as the preview, and no separate preview is needed.
- Show the font picker labels in their own font with a few CSS rules (`.ql-picker-item[data-value="…"]::before`). Quill needs this for any custom font.

### `src/lib/sky.ts` — cursor star
- Add `let pointer: { x: number; y: number } | null = null`.
- `pointermove` (any pointer type) sets `pointer`. `pointerleave`, `pointerup` for touch, and `pause()` set it to `null`.
- In `draw()`, run the link loop over `pointer ? [...stars, cursorStar] : stars`. `cursorStar` has `kind: 'message'`, so it links to message stars at `MSG_LINK` (180px) and to filler stars at `FILLER_LINK` (90px) with the existing alpha rules.
- Draw the cursor star as a small soft white glow (radius ~2, no pulse), so the lines visibly start from a point.
- `cursorStar` is never added to `stars`, so `step()` and `hit()` ignore it.
- Keep it on under `prefers-reduced-motion`. It moves only when the user moves.

### `src/App.svelte`
- On mount, read `slugFromUrl()`.
  - No slug, or `getSky` returns nothing: show the empty sky (filler stars only) and a quiet line "Ce ciel n'existe pas." after the intro. The admin gesture still works.
  - Otherwise, `listStars(slug)` feeds `setMessageStars` as today.
- `refresh()` reloads the current sky's stars after an admin change.

### `src/components/StarModal.svelte`
- Message: `{@html sanitize(star.message)}`. Give the container base styles for `p`, `h2`, `h3`, lists and `a` (gold links). Inline color and font from the editor override them.
- If `star.soundId` is `null`: no audio block, no "Chargement…".
- Otherwise: `getSound(soundId)`, then `loadAudio(sound)`. Keep the same loading, error and retry states.

### `src/admin/upload.ts`
- `writeChunks` and `deleteChunks` take a sound ID and write to `sounds/{id}/chunks`.
- `createSound(name, file, onProgress)`: chunks first, sound doc last (same failure safety as today).
- `removeSound(id)`: chunks first, then the doc. The admin blocks it while a star uses the sound.
- `createSky(slug, name)`:
  1. Validate the slug regex.
  2. Use `runTransaction`: `get`, then fail with "Ce lien existe déjà" if the slug is taken, otherwise `set`.
- `renameSky(slug, name)`.
- `removeSky(slug)`: deletes the stars in one batch, then the sky doc. Sounds are kept.
- `createStar(slug, title, message, soundId)` and `updateStar(slug, id, title, message, soundId)`: one doc write each, no files.
- `removeStar(slug, id)`: deletes the doc only.
- `migrateLegacy()`: see Migration. Delete it after use.

### Admin UI
`Admin.svelte` has two tabs: **Ciels** and **Sons**. Widen the admin `article` to about 52rem so the editor toolbar fits on one line on desktop. It wraps on a phone.

- **Ciels tab**
  - A list of skies, each with its name, `/slug`, its star count, **Copier le lien** (`navigator.clipboard.writeText(skyUrl(slug))`), Renommer, Supprimer (with confirmation) and Ouvrir.
  - **Ouvrir** shows that sky's star list, with the same Nouvelle étoile / Modifier / Supprimer as today and a "← Ciels" back button.
  - "Nouveau ciel": a small form with the friend's name and the slug.
    - The slug is pre-filled from the name: lowercased, accents removed with `normalize('NFD')` and spaces turned into `-`.
    - Hint: "Le lien ne peut pas être changé ensuite. Un lien simple (ex. /marie) peut être deviné."
- **Sons tab** (`SoundList.svelte`, new)
  - A list of sounds with name, size and usage count, plus Supprimer. Supprimer is disabled while the count is above 0, with the hint "Utilisé par N étoile(s)".
  - Upload form: a name and an audio file. Move the current MIME and size checks from `StarForm` (`audioFile`, `MAX_SIZE`) here, along with the progress bar.
  - The usage count comes from the admin loading every sky's stars client-side. The data is tiny, and this avoids a collection-group index.
- **`StarForm.svelte`**
  - Fields: Titre, Message (`<RichEditor bind:value={message} />`, replacing the textarea), and a sound `<select>`: "Aucun son" first, then every sound by name.

### Migration (one time)
The current Flavie sky has real stars in `stars/*`. In the admin, a **"Importer l'ancien ciel"** button appears only when the author can list at least one doc in `stars`. It runs `migrateLegacy()`:
1. Create `skies/flavie` with `{ name: 'Flavie' }`.
2. For each old star:
   1. Copy its chunks into `sounds/{newSoundId}/chunks`.
   2. Write the sound doc, named after the star title.
   3. Write `skies/flavie/stars/{sameStarId}` with `message: textToHtml(old.message)` and `soundId`. Keeping the same star ID keeps the friend's gold "opened" state.
3. Delete the old chunks and the old star doc **only after** the new docs are written.
4. Show the new link.

If it fails midway, it is safe to run again: stars already migrated are gone from `stars/*`. After it runs, delete `migrateLegacy`, `textToHtml`, the button and the legacy `match /stars` rule.

**Risk:** if Flavie already has the old root link, it will show "Ce ciel n'existe pas." Send her `/flavie`. Or, if the old link is already out, map an empty slug to `flavie` with a one-line constant in `App.svelte`.

## Order of work
1. Dependencies, types, rules (deploy with the legacy block kept), `upload.ts` and `stars.ts` for the new model.
2. Slug routing in `App.svelte` and the `404.html` copy in the workflow.
3. Admin: Sons tab, then Ciels tab, then the new `StarForm` with the sound select.
4. `richtext.ts`, `RichEditor.svelte`, fonts in `index.html`, and sanitized rendering in the modal.
5. Migration button. Run it on production. Check `/flavie`. Remove the migration code and the legacy rule.
6. Cursor star in `sky.ts`.
7. README: explain sky links and their limits, the Sons tab and the editor fonts.

## Skipped on purpose
- Images in messages.
- A per-sky intro text or theme.
- Sound renaming.
- Changing a slug.
- Sharing a star across skies. Make a second star using the same sound instead.
- A visual difference for stars without sound.
- A custom domain. It works with the same `404.html` trick if one is added later.

## Verification
1. `npm run check` passes.
2. `npm run build`: the main chunk does not contain Quill (search `dist/assets` for `ql-editor`). Only the admin chunk does.
3. Admin: create skies `a-test` and `b-test`, and check that creating `a-test` again fails. Upload one sound. In A, add a star using it and a star with "Aucun son". In B, add a star that reuses the same sound.
4. In the editor, use each font, two sizes, a text color, a background color, a link and a list. The modal shows the same look, and the fonts load (Network tab: `fonts.gstatic.com`).
5. Open `/a-test`: only A's stars show. The silent star opens with no audio block. The sound star plays. In the Network tab, opening the B star afterwards downloads no extra chunks.
6. Open `/b-test`: only B's star. Open `/nope` and `/`: "Ce ciel n'existe pas."
7. Signed out, in the console: listing `skies` fails with `permission-denied`, getting one sky works, and any write fails.
8. Sanitizing: in the console, write a star message containing `<img src=x onerror=alert(1)>`, `<script>` and `<a href="javascript:alert(1)">`. The modal shows none of them active.
9. Sons tab: deleting a sound in use is disabled. After its stars stop using it, it deletes and its chunks are gone in the console.
10. Cursor: lines follow the mouse to nearby stars and vanish when the mouse leaves the window. On a phone, dragging a finger shows the lines and lifting it removes them. Clicking stars still works.
11. Migration: before the cleanup, `/flavie` holds every old star with its audio and its text in paragraphs, and a star opened earlier is still gold.
12. Live Pages URL: open `<repo>/flavie` directly and reload it. It loads (through `404.html`). Repeat steps 4, 5 and 10 on a phone.
