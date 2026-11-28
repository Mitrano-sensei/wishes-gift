import type { Timestamp } from 'firebase/firestore';

/** Shape of a `skies/{slug}` document. The slug is the doc ID. */
export interface SkyDoc {
  name: string;
  createdAt: Timestamp;
}

export type Sky = SkyDoc & { id: string };

/** Shape of a `skies/{slug}/stars/{id}` document. `message` is HTML, sanitized on render. */
export interface StarDoc {
  title: string;
  message: string;
  soundId: string | null;
  createdAt: Timestamp;
}

export type Star = StarDoc & { id: string };

/** Shape of a `sounds/{id}` document. Bytes live in `sounds/{id}/chunks/{i}`. */
export interface SoundDoc {
  name: string;
  mime: string;
  chunkCount: number;
  size: number;
  createdAt: Timestamp;
}

export type Sound = SoundDoc & { id: string };
