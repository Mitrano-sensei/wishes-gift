export const CHUNK_SIZE = 900 * 1024; // doc limit is 1 MiB

/** Cut bytes into CHUNK_SIZE pieces; chunk i is stored under doc ID String(i). Empty input gives one empty chunk. */
export function splitChunks(buf: Uint8Array): Uint8Array[] {
  const total = Math.max(1, Math.ceil(buf.length / CHUNK_SIZE));
  return Array.from({ length: total }, (_, i) => buf.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
}

/** Join chunks back in order. IDs are indexes as strings, so sort numerically ("10" after "2"). */
export function joinChunks(chunks: { id: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const sorted = [...chunks].sort((a, b) => Number(a.id) - Number(b.id));
  const out = new Uint8Array(sorted.reduce((n, c) => n + c.data.length, 0));
  let offset = 0;
  for (const c of sorted) {
    out.set(c.data, offset);
    offset += c.data.length;
  }
  return out;
}
