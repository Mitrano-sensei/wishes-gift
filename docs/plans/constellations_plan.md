# Plan: constellations

Goal: in a sky, a user groups some message stars into a named, colored constellation. In the public view the constellation drifts as one rigid shape, its stars linked by lines in its color. Clicking it "zooms" so that only the constellation fills the screen; the user then opens its stars one by one. A back button (or Escape, or a click on empty sky) returns to the full sky.

Read `CLAUDE.md` first. UI text is French. Keep the existing code style: small pure helpers with unit tests, Firestore writes only in `src/admin/upload.ts`, rules changes always paired with rules tests.

## Decisions (agreed with the user)

- **Links are drawn by the user.** In the editor, tap star A then star B to add or remove a line between them. An "Aléatoire" button proposes a layout for the stars currently in the constellation: random positions plus a minimum spanning tree of links. The user can then adjust it.
- **Membership.**
  - The author may put any star of the sky in a constellation, friends' stars included.
  - A friend may group only their own stars.
  - A star belongs to at most one constellation.
- **Optional name**, shown at the top of the screen in the zoomed view. Empty means no label.
- **Progressive reveal.** A constellation line is faint until both of its stars have been opened, then it fades in to full color. Opened stars turn gold, as free stars do today.
- **Constellation stars link only to each other.** They get no proximity links with fillers, free message stars or the pointer, and they are not part of the gold reading-path chain (`chain` in `sky.ts`).

## Design choices made for the executor (do not revisit)

- **Separate collection, one doc per constellation.** `skies/{slug}/constellations/{id}`. Positions and links live on that doc, not on the stars. Star docs stay unchanged, so no star migration and no batch across stars.
- **No cascade on star delete.** Deleting a star does not touch constellations. The renderer and the editor ignore star IDs that no longer exist. A friend deleting their own star in an author constellation therefore needs no extra permission. The author's next save of that constellation drops the dangling IDs.
- **Integrity at render time, not in rules.** Rules cannot loop over arrays. The rules check only who signs the constellation (same pattern as stars). The client-side resolver enforces the rest:
  - a friend constellation keeps only that friend's stars;
  - a star claimed twice goes to the oldest constellation;
  - fewer than 2 surviving stars means the constellation is not shown, and its stars render as free stars.
- **"Zoom" is a camera on the canvas, not a CSS transform.** One focus progress value `p` (0..1, eased) drives everything. The constellation glides to the screen center and scales up. Fillers and free stars are pushed away from the constellation center by the same factor, wrapped modulo the screen so the field stays full, and dimmed. Reduced motion: `p` jumps straight to 0 or 1.
- **Rigid group that stays on screen.** The constellation center drifts like a message star, but it steers back inside the screen instead of wrapping, so the shape never splits across edges.
- **Editor is an SVG**, not a canvas: free pointer events, focus and keyboard access for each star.

## Data model (`src/lib/types.ts`)

```ts
/** Shape of a `skies/{slug}/constellations/{id}` document. */
export interface ConstellationDoc {
  /** '' means no name. */
  name: string;
  /** Line color, '#rrggbb'. */
  color: string;
  /** Friend username who created it; null for the author. Same meaning as on StarDoc. */
  author: string | null;
  /** Layout in a unit square: x and y in [0, 1]. Order is irrelevant. */
  stars: { id: string; x: number; y: number }[];
  /** Undirected links between star IDs. Objects, because Firestore forbids nested arrays. */
  links: { a: string; b: string }[];
  createdAt: Timestamp;
}

export type Constellation = ConstellationDoc & { id: string };
```

## Steps

### 1. Pure helpers: `src/lib/constellations.ts` (new) + `src/lib/constellations.test.ts`

- Move `HEX_RE` from `sky.ts` here, or export it from `sky.ts`. Keep one copy.
- Add `hexToRgb('#rrggbb'): string`. It returns the `'r, g, b'` triplet format that `sky.ts` uses (like `GOLD`).
- Add `resolveConstellations(stars: Star[], docs: Constellation[]): ResolvedConstellation[]`.
  - Input order: `docs` sorted by `createdAt`. Docs with a pending `createdAt` (null) go last.
  - Output type:

    ```ts
    export interface ResolvedConstellation {
      id: string;
      name: string;
      rgb: string;
      stars: { id: string; x: number; y: number }[];
      links: { a: string; b: string }[];
    }
    ```

  - For each doc, keep a star entry only if all of these hold:
    - the star exists in `stars`;
    - when `doc.author` is not null, `star.author === doc.author`;
    - no earlier constellation already took the star;
    - `x` and `y` are finite numbers; clamp them to [0, 1].
  - Keep a link only if `a !== b` and both ends survived. Drop duplicate links (`a-b` equals `b-a`).
  - Drop the constellation if fewer than 2 stars survive.
  - An invalid `color` falls back to a default color (pick one constant, for example `#9cc4ff`).
  - The doc is public data: never throw on bad shapes. Treat a non-array `stars` or `links` as empty.
- Add `randomLayout(ids: string[], rand = Math.random): { stars; links }`.
  - Positions: rejection sampling in [0.1, 0.9]², with a minimum distance of about `0.5 / sqrt(n)`. Give up after ~200 tries per star and accept the last try.
  - Links: Prim's minimum spanning tree over Euclidean distance, so `n - 1` links and everything connected. O(n²) is fine.
- Tests:
  - resolver:
    - missing IDs are dropped;
    - a friend constellation drops other authors' stars;
    - an author constellation keeps any star;
    - a star in two docs goes to the oldest;
    - links to dropped stars are removed;
    - fewer than 2 stars drops the constellation;
    - a bad color falls back to the default;
    - garbage shapes do not throw.
  - `randomLayout`, with a seeded `rand`:
    - gives `n - 1` links;
    - is connected;
    - keeps every point inside [0.1, 0.9].
  - `hexToRgb`.

### 2. Reads: `src/lib/stars.ts`

- Add `listConstellations(slug): Promise<Constellation[]>`: `getDocs` on `query(collection(db, 'skies', slug, 'constellations'), orderBy('createdAt'))`, mapped like `listStars`.

### 3. Writes: `src/admin/upload.ts`

- `saveConstellation(slug, id: string | undefined, data: Pick<ConstellationDoc, 'name' | 'color' | 'stars' | 'links'>, author: string | null)`:
  - create: `setDoc` on a new doc with `author` and `createdAt: serverTimestamp()`;
  - update: `updateDoc` with `data` only. Never send `author` on update, because the rules require it unchanged.
- `removeConstellation(slug, id)`: `deleteDoc`.
- `removeSky`: also list and delete `skies/{slug}/constellations/*` in the same batch. The existing 500-write limit note still applies.
- `removeStar`: no change, because there is no cascade (see Decisions).

### 4. Rules: `firestore.rules`

Inside `match /skies/{sky}`, next to `match /stars/{id}`:

```
match /constellations/{id} {
  allow read: if true;
  allow write: if isAuthor();
  // Same signing rule as stars. Which stars it holds is checked when the sky is drawn.
  allow create: if isFriendOf(sky)
    && request.resource.data.get('author', null) == get(friendPath()).data.username;
  allow delete: if isFriendOf(sky)
    && resource.data.get('author', null) == get(friendPath()).data.username;
  allow update: if isFriendOf(sky)
    && resource.data.get('author', null) == get(friendPath()).data.username
    && request.resource.data.get('author', null) == resource.data.get('author', null);
}
```

Optional tidy-up: the three conditions now repeat for stars and constellations. Extracting `function signedByMe(data) { return data.get('author', null) == get(friendPath()).data.username; }` is fine, if the existing star tests still pass.

### 5. Rules tests: `firestore.rules.test.ts`

Seed `skies/a/constellations/byMarie` (`author: 'marie'`), `skies/a/constellations/byAuthor` (`author: null`) and `skies/b/constellations/c` (`author: null`). Add these cases:

- A friend creates a constellation signed with their own username in their own sky. Signing as `paul` fails, and so does `null`.
- A friend updates and deletes their own constellation. They cannot change its `author`, and they cannot update or delete `byAuthor`.
- A friend of sky A cannot create, update or delete in sky B.
- An ex-friend is denied.
- Anyone, signed out, can read a constellation. A stranger cannot write one. The author can write anywhere.

### 6. Canvas: `src/lib/sky.ts`

This is the bulk of the work. Keep everything inside `createSky`, in the existing style.

**API changes**

```ts
export interface SkyCanvas {
  /** Constellations come resolved (resolveConstellations); their stars must be in `stars`. */
  setMessageStars(stars: { id: string; opened: boolean }[], constellations?: ResolvedConstellation[]): void;
  /** Leaves the zoomed view (animated). No-op when not zoomed. */
  unfocus(): void;
  // ...rest unchanged
}

createSky(canvas, { onStarClick, onFocus }: {
  onStarClick: (id: string) => void;
  /** Called with the constellation when zooming in, and with null when the zoom-out starts. */
  onFocus?: (c: ResolvedConstellation | null) => void;
})
```

**State**

- `SkyStar` gets `group?: Group`. `Group` is internal:

  ```ts
  interface Group {
    c: ResolvedConstellation;
    cx: number; cy: number; vx: number; vy: number;  // center, px
    members: { s: SkyStar; x: number; y: number }[]; // x, y in [0, 1]
    links: { a: SkyStar; b: SkyStar; glow: number }[]; // glow 0..1, eased toward target
  }
  ```

- `groups: Group[]`, plus `focus: { g: Group; p: number; target: 0 | 1 } | null`.
- `setMessageStars` rebuilds the groups and reuses existing `Group` objects by ID, so a refresh does not make them jump (same idea as `keep` for stars). It sets `s.group` on member stars and clears it on the others. Build `chain` from opened stars **without** a group. If the focused group disappeared, clear `focus` and call `onFocus(null)`.
- Initial `glow`: 1 if both ends are already opened, else 0.

**Sizes** (derived every frame from `w` and `h`; never stored, so resize just works)

- `size = 0.25 * min(w, h)`: side of the unit square in the sky.
- `zoomSize = 0.7 * min(w, h)`: side when focused, so `Z = zoomSize / size`.
- In the focused view the constellation center is `(w / 2, h / 2 + small offset)`, leaving room for the name and back button at the top.

**step(dt)**

- Group centers wander like message stars (same steering and speed cap).
- Instead of `wrap`, steer the center back when it leaves `[size / 2, w - size / 2] × [size / 2, h - size / 2]`. A soft push or a velocity flip are both fine.
- The focused group does not move.
- `focus.p` moves toward `target` over ~900 ms with an ease-in-out. Use an internal linear time plus eased output, so that reversing mid-way is smooth.
- When `p` reaches 0 with `target` 0, set `focus = null`.
- Each link's `glow` eases toward its target: 1 when both ends are opened, else 0. Take ~1 s, like `CHAIN_FADE_MS`.
- Then place the members. With `e` the eased `p` (0 for non-focused groups):

  ```
  center = lerp((g.cx, g.cy), (w/2, h/2 + offset), e)
  side   = lerp(size, zoomSize, e)
  s.x = center.x + (m.x - 0.5) * side ; same for y
  ```

  Writing the draw position into `s.x` and `s.y` keeps `hit()` and the ring code working unchanged.
- Fillers and free message stars skip `wrap` only where noted below. Their stored `x` and `y` keep moving as today.
- Also place members once in `setMessageStars` and in `resize`, so a paused sky draws correctly.

**draw(t)**

- Camera for everything that is not in the focused group:
  - With `F = focus.g`, `e` the eased `p` and `k = 1 + (Z - 1) * e`, a point `q` draws at `wrap(center + (q - (F.cx, F.cy)) * k)`, with `center` as above.
  - Fold this into `sx` and `sy`, and use them for free message stars too. Today message stars draw at raw `s.x`; switch them to `sx(s)` and `sy(s)`. Their `z = 1`, so parallax is unaffected.
  - With no focus, `k = 1`, and the formula collapses to today's behavior. Keep that path cheap: skip the math when `focus` is null.
- Dim factor `dim = 1 - 0.75 * e`. Multiply it into the alpha of everything outside the focused group: fillers, free stars, proximity links, the gold chain, other constellations and the meteor. Hide the pointer glow while focused.
- Proximity links: `continue` when `a.group || b.group`. This also covers the pointer (it has no group) linking to constellation stars. Distances use the camera-transformed positions, so wrapped points never draw screen-wide lines.
- Constellation links:
  - draw after the proximity links and before the stars, `lineWidth = 1.2`;
  - `strokeStyle = rgba(${c.rgb}, ${0.18 + 0.62 * glow})`, times `dim` for non-focused groups;
  - in the focused group, use a slightly thicker line (about 1.6).
- Constellation stars draw like message stars: white, gold when opened, same glow. Optional: tint the halo with `c.rgb` at low alpha.
- Gold `chain`: already excludes grouped stars (see `setMessageStars`). Apply the camera transform and `dim` to it.

**Hit testing and clicks**

- `hit(x, y)`:
  - **Not focused:**
    - First, the nearest free message star within `HIT_RADIUS`, as today.
    - Otherwise, a group whose member is within `HIT_RADIUS`, or whose member bounding box, padded by 16 px, contains the point. On a match, return the group.
  - **Focused:** only members of the focused group, within `HIT_RADIUS`.
- `onDown`:
  - **Free star:** unchanged.
  - **Group (not focused):** start the zoom. Set `focus = { g, p: 0, target: 1 }` (`p: 1` with reduced motion) and call `onFocus(g.c)`. No ring and no `clickTimer`.
  - **Member (focused):** same as a free star today (ring, then `onStarClick` after `CLICK_DELAY`).
  - **Empty space while focused:** `sky.unfocus()`.
- `onMove`: show the pointer cursor over anything `hit` returns.
- `unfocus()`: set `focus.target = 0` (`focus = null` at once with reduced motion), then call `onFocus(null)`.

**Tests** (`src/lib/sky.test.ts`; the existing stubs put every star at the screen center)

- With a constellation of `a` and `b`, a click calls `onFocus` with it and does not call `onStarClick`. After the zoom (advance frames, or use reduced motion), a click on a member opens it after the ring delay.
- A click on empty space while focused calls `onFocus(null)`.
- Grouped stars do not join the gold chain: with `a` and `b` opened and grouped, the chain stroke color never appears. The constellation's own color does appear.

Driving rAF in tests: `requestAnimationFrame` is stubbed to a no-op. Use `reduced: true` for state checks, or extend the stub to capture the callback.

### 7. Public view: `src/App.svelte`

- In `refresh`, load `listConstellations(slug)` in parallel with `listStars`. Compute `resolveConstellations(stars, docs)` and pass it as the second argument of `sky.setMessageStars`.
- Add `let focused: ResolvedConstellation | null = $state(null)`, set from `onFocus`.
- While `focused` is set and the intro is gone, render a small top bar above the canvas (z-index under the modal and admin):
  - a back button `←`, `aria-label="Revenir au ciel"`, which calls `sky.unfocus()`;
  - the name, when not empty, in Playfair Display, in gold or white.
  - Fade both in and out with `svelte/transition`, using `ms()`-style durations, as elsewhere.
- Escape: `<svelte:window onkeydown>` calls `sky.unfocus()` when `focused && !current && !adminOpen`. `StarModal` handles its own Escape, so check `current`.
- The existing pause and resume around the modal and admin need no change: focus survives a modal open and close.

### 8. Admin list: `src/admin/Admin.svelte`

- Load constellations next to stars: `constellationsBySky: Record<string, Constellation[]>`, filled in `refresh` with `listConstellations` for each sky.
- Under the stars table in the open-sky panel, add a "Constellations" section:
  - a "Nouvelle constellation" button, disabled when fewer than 2 stars are eligible;
  - a table of rows: a color swatch, the name or « Sans nom », and « n étoile(s) », counting only the stars that still exist;
  - « Modifier » and « Supprimer » buttons when `role === 'author' || c.author === friendUser`. Delete asks to `confirm` first, then calls `removeConstellation`.
- Extend the `editing` state rather than adding a second flag, for example `editing: Star | 'new' | { constellation: Constellation | 'new' }`. Or add a sibling `editingConstellation` state, whichever reads cleaner. The form replaces the panel, the same way `StarForm` does.

### 9. Editor: `src/admin/ConstellationForm.svelte` (new)

Props: `slug`, `constellation?: Constellation`, `stars: Star[]` (all stars of the sky), `others: Constellation[]` (the other constellations of the sky), `author: string | null`, `colors: [string, string]` (sky background), `onsaved`, `oncancel`.

**Fields**

- « Nom » (facultatif), `maxlength="60"`.
- « Couleur »: `<input type="color">`, defaulting to the resolver's default color.

**Eligible stars**

- Visible to the user: the author sees every star; a friend sees only stars where `star.author === author`.
- Minus stars used by `others`. Compute this with the same resolver, so the editor and the sky always agree.
- Shown as a checkbox list of titles.
- Checking a star adds it at a free random spot (reuse the `randomLayout` sampler on one point, or the center plus jitter). Unchecking removes it and its links.

**Editing area** (SVG, `viewBox="0 0 1 1"`, square, `max-width: 360px`, background = radial gradient of the sky colors)

- Lines in the chosen color. Stars as circles. Each star's title as small text under its circle, cut to ~20 characters.
- Drag: `pointerdown` on a circle calls `setPointerCapture`. `pointermove` converts the pointer to SVG units with `getScreenCTM().inverse()` and clamps to [0.05, 0.95].
- Tap (pointerup with less than ~4 px of movement):
  - with no selection, select the star;
  - on the selected star, deselect it;
  - on another star, toggle the link with the selected star, then deselect.
  - A tap on the background deselects.
- Show the selected star with a ring. Show a hint line: « Touchez deux étoiles pour les relier. »
- Keyboard: each circle is `tabindex="0"`, `role="button"`, with `aria-label` = the star title. Enter or Space acts as a tap. Arrow keys move the star by 0.02.

**Buttons**

- « Aléatoire »: `randomLayout(current ids)` replaces positions and links. If there are 0 or 1 stars, it is disabled.
- « Annuler » and « Enregistrer ».

**Validation**

- At least 2 stars: « Choisissez au moins deux étoiles. »
- Links are optional; a constellation with no lines is allowed.

**Save**

- Call `saveConstellation`, writing only the IDs still present.
- Opening an existing constellation drops dangling IDs and links at load, so saving cleans it up.

### 10. Docs: `CLAUDE.md`

- Data model line: add `skies/{slug}/constellations/{id}` (layout in a unit square, links as `{a, b}`, integrity checked at render time by `resolveConstellations`).
- Architecture: one line on the focus camera in `sky.ts` and on `ConstellationForm`.
- Security model: constellations follow the star signing rule. Rules do not check which stars a constellation holds.

## Order of work

1. Do steps 1 to 5 first: data, rules and tests. Run `npm test` and `npm run test:rules`.
2. Then step 6, with its tests.
3. Then steps 7 to 9 (UI), and step 10.

Run `npm run check` after each step.

## Verification

1. `npm run check`, `npm test`, `npm run test:rules`, `npm run build`.
2. By hand in `npm run dev`:
   - Author:
     - Build a constellation from 4 stars, mixing own and friend stars. Try « Aléatoire », drag stars, add and remove links, and pick a color.
     - Check that the shape drifts as one block, never splits on screen edges, and has no links to fillers, free stars or the cursor.
     - Click it. The zoom centers it and dims the rest, and the name shows. Open a star. On close, the zoom is still on, and the star's lines fade in once both ends are opened. Use the back button, then Escape, then a click on empty sky.
   - Friend: a constellation of their own stars only. Check that author stars are not offered, and that they cannot edit the author's constellation.
   - Delete a star that is in a constellation. The sky and the editor still work. With 1 star left, it renders as a free star.
   - Resize the window while zoomed. Then repeat with reduced motion on: no animation, same states.
   - Mobile (touch): tap to zoom, tap a star to open it, tap empty sky to leave.
3. Deploy the rules before shipping the client: `npx firebase deploy --only firestore:rules --project flavie-wishes`.

## Out of scope

- Free-form drawing (lines without stars)
- Rotating or scaling a constellation in the editor
- Stars shared by two constellations
- Nested constellations
- Showing constellation names in the unzoomed sky
- Sharing a direct link to a constellation
- Animated tracing of lines on first view
