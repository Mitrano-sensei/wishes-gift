import type { Timestamp } from 'firebase/firestore';

/** Shape of a `stars/{id}` document. */
export interface StarDoc {
  title: string;
  message: string;
  audioMime: string;
  chunkCount: number;
  audioSize: number;
  createdAt: Timestamp;
}

export interface Star extends StarDoc {
  id: string;
}
