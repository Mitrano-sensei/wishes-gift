import type { Timestamp } from 'firebase/firestore';

/** Shape of a `skies/{slug}` document. The slug is the doc ID. */
export interface SkyDoc {
  name: string;
  /** Background gradient, center then edge, as `#rrggbb`. Missing means the default night blue. */
  colors?: [string, string];
  /** Looping ambient track (`sounds/{id}`), played after the intro. Missing or null means silence. */
  ambientSoundId?: string | null;
  createdAt: Timestamp;
}

export type Sky = SkyDoc & { id: string };

/** Shape of a `skies/{slug}/stars/{id}` document. `message` is HTML, sanitized on render. */
export interface StarDoc {
  title: string;
  message: string;
  soundId: string | null;
  /** Friend username who created it; missing for the author's stars and old stars (shown as "Mitra"). */
  author?: string | null;
  /** Missing on old stars, null when removed. */
  image?: StarImage | null;
  createdAt: Timestamp;
}

/** Metadata on the star; bytes live in `skies/{slug}/stars/{id}/image/0`. */
export interface StarImage {
  /** 'image/webp', 'image/jpeg' or 'image/gif'. */
  mime: string;
  /** After resize; lets the modal reserve space before the bytes arrive. */
  width: number;
  height: number;
  /** Typed by the author; '' falls back to the star title. */
  alt: string;
}

export type Star = StarDoc & { id: string };

/** Shape of a `sounds/{id}` document. Bytes live in `sounds/{id}/chunks/{i}`. */
export interface SoundDoc {
  name: string;
  mime: string;
  chunkCount: number;
  size: number;
  /** Sky whose star form or friend created it; null for the author's library. Missing on old sounds. */
  sky?: string | null;
  createdAt: Timestamp;
}

export type Sound = SoundDoc & { id: string };

/** Shape of a `friends/{uid}` document: gives that Auth user write access to one sky. */
export interface FriendDoc {
  sky: string;
  username: string;
  createdAt: Timestamp;
}

export type Friend = FriendDoc & { id: string };

/** Shape of a `skies/{slug}/constellations/{id}` document. Which stars it may hold is checked on render (`resolveConstellations`). */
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
