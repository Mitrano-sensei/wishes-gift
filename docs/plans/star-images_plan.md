# Plan: image support on stars

Goal: a star can carry one optional image, shown in the star modal after the message. Authors and friends can add, replace or remove it from `StarForm`, with the same permissions they have on the star itself.

## Decisions

- **One image per star.** No gallery, no shared image library, no reuse across stars. Add later only if asked.
- **Stored in Firestore, not Storage.** Same reason as audio: the project stays on Spark with Firestore + Auth only.
- **Compressed in the browser to fit one document.** Resize so the long edge is at most 1600 px, encode as WebP (JPEG fallback), and step quality down until the bytes are under 900 KB (`CHUNK_SIZE`). One doc means no chunking, no write-order tricks, no orphan chunks.
- **Bytes live in a subdocument of the star**, not in the star doc. `listStars` loads every star doc when the sky opens; inline bytes would make a sky with 20 images download ~10 MB up front. The subdoc is fetched only when the star is opened.
- **Lifecycle tied to the star.** Star and image are written and deleted in one `writeBatch`, so there are no orphans and no "used by" counting like sounds need.

## Data model (`src/lib/types.ts`)

```ts
/** Metadata on the star; bytes live in `skies/{slug}/stars/{id}/image/0`. */
export interface StarImage {
  mime: string;   // 'image/webp' or 'image/jpeg'
  width: number;  // after resize; lets the modal reserve space before the bytes arrive
  height: number;
  alt: string;    // optional description typed by the author; '' falls back to the star title
}

export interface StarDoc {
  // ...existing fields
  /** Missing on old stars, null when removed. */
  image?: StarImage | null;
}
```

Image doc: `skies/{slug}/stars/{starId}/image/0` = `{ data: Bytes }`.

## Steps

### 1. Compression helper: `src/admin/image.ts` (new)

- `fitSize(w, h, max): { width, height }`: pure, keeps aspect ratio, never upscales.
- `compressImage(file: File): Promise<{ blob: Blob; width: number; height: number } | string>`: returns a French error string on failure, like `checkAudio`.
  - Reject non-`image/*` files and inputs over ~30 MB before decoding.
  - `createImageBitmap(file)` (respects EXIF orientation), draw onto a canvas at `fitSize(..., 1600)`.
  - `canvas.toBlob('image/webp', q)`; if the returned `blob.type` is not `image/webp` (old Safari), use `image/jpeg`.
  - Try q = 0.85, 0.75, 0.65; if still over 900 KB, retry at 1200 px. Fail with "Image trop lourde" after that.
  - Known losses: GIF animation, and transparency when the JPEG fallback is used. Acceptable.
- Test: `src/admin/image.test.ts` for `fitSize` (landscape, portrait, already small, square). Canvas code is not unit-tested (no canvas in vitest); check it by hand.

### 2. Writes: `src/admin/upload.ts`

- `createStar` and `updateStar` take an extra `image` argument:
  - `undefined`: leave the image unchanged (update only).
  - `null`: no image / remove it.
  - `{ blob, width, height, alt }`: set or replace it.
- Both switch from a single `setDoc`/`updateDoc` to one `writeBatch`:
  - star doc (with `image` metadata or `null`),
  - `image/0` doc set with `Bytes.fromUint8Array(...)`, or deleted when removing.
  - Batch size stays under 1 MiB of image plus the message, well below the 10 MiB request cap.
- `removeStar(slug, star)`: batch-delete the star and, if `star.image`, its `image/0` doc. Callers in `Admin.svelte` already have the star object.
- `removeSky`: for each star with `image`, also delete its `image/0` doc in the same batch. Note: the batch limit is 500 writes; a sky near that size already has this problem today.

### 3. Reads: `src/lib/stars.ts`

- `loadImage(slug, star): Promise<string>`: `getDoc` of `image/0`, build a `Blob` with `star.image.mime`, return an object URL. Cache per star ID like `audioCache`.
- `forgetImage(starId)`: revoke and drop from the cache; the admin calls it after an edit so the new image shows.

### 4. Form: `src/admin/StarForm.svelte`

- New "Image (facultative)" block under the message:
  - `<input type="file" accept="image/*">`. iOS converts HEIC to JPEG on pick.
  - On change: run `compressImage` right away, show a preview (`URL.createObjectURL`) and the final size in KB, or the error.
  - "Retirer l'image" button when an image is set (new or existing).
  - "Description de l'image" text input (maxlength 200) for `alt`.
- Track state as `kept | new | removed`, map it to the `image` argument (`undefined` / blob / `null`).
- Revoke preview object URLs on change and on destroy.

### 5. Modal: `src/components/StarModal.svelte`

- If `star.image`: render `<img>` above `.message`, with `width`/`height` attributes from metadata (reserves space, no layout jump), `alt={star.image.alt || star.title}`, `max-height: 50vh; object-fit: contain`, rounded corners to match the glass modal.
- Load in the same `$effect` as audio; show a placeholder while loading and "Impossible de charger l'image" + "Réessayer" on error, like the audio block.
- No lightbox or zoom in this pass.

### 6. Admin list: `src/admin/Admin.svelte`

- Show a small "Image" marker in the star table row when `star.image` is set.
- Call `forgetImage(star.id)` after a save.

### 7. Rules: `firestore.rules`

Inside `match /stars/{id}`:

```
match /image/{i} {
  allow read: if true;
  allow write: if isAuthor();
  // getAfter: in a create batch the star doc does not exist yet before the write.
  allow create, update: if isFriendOf(sky)
    && getAfter(/databases/$(db)/documents/skies/$(sky)/stars/$(id)).data.get('author', null)
       == get(friendPath()).data.username;
  // get: in removeStar the star is deleted in the same batch; get() sees it before the batch.
  allow delete: if isFriendOf(sky)
    && get(/databases/$(db)/documents/skies/$(sky)/stars/$(id)).data.get('author', null)
       == get(friendPath()).data.username;
}
```

Check: each rule evaluation may do at most 10 `get`/`exists` calls per batch-level document; this adds 2-3, fine.

### 8. Rules tests: `firestore.rules.test.ts`

New cases (seed `skies/a/stars/byMarie/image/0` and `skies/a/stars/byPaul/image/0`):

- A friend creates a star and its image in one batch in their own sky.
- A friend sets and deletes the image of their own star.
- A friend cannot write or delete the image of another friend's star, of the author's star, or in another sky.
- A friend deletes their star and its image in one batch.
- An ex-friend is denied.
- Anyone, signed out, can read an image; a stranger cannot write one.
- The author writes anywhere.

### 9. Docs

- `CLAUDE.md`: add the image subdoc to the data model line and one line on browser-side compression.

## Verification

1. `npm run check`, `npm test`, `npm run test:rules`.
2. By hand in `npm run dev`:
   - Author: add a large phone photo (portrait, with EXIF rotation) to a new star; check orientation, size under 900 KB, modal display.
   - Replace and remove the image on an existing star; reopen the sky to bypass the cache.
   - Friend account: same on own star; confirm the form refuses nothing it should allow.
   - Delete a star with an image, then confirm `image/0` is gone in the Firebase console.
   - Old stars without `image` still open normally.
3. Deploy rules: `npx firebase deploy --only firestore:rules --project flavie-wishes`, before shipping the client.

## Out of scope

Multiple images, image library or reuse, lightbox/zoom, images inside the rich-text message, cropping, showing images on the canvas itself.

## Cost note (Spark)

About 300-600 KB per image. 1 GiB stored covers ~2000 images. Each star opening is 1 document read plus ~0.5 MB egress; the free 10 GiB/month egress covers ~20 000 image views.
