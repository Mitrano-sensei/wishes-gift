import { CHUNK_SIZE } from '../lib/chunks';

const MAX_INPUT = 30 * 1024 * 1024;

export interface Compressed {
  blob: Blob;
  width: number;
  height: number;
  warning?: string;
}

/** Scale (w, h) so the long edge is at most `max`, keeping the aspect ratio; never upscales. */
export function fitSize(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** A GIF that fits in one doc is stored as-is, so it stays animated. */
export function keepsGif(type: string, size: number): boolean {
  return type === 'image/gif' && size <= CHUNK_SIZE;
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, q));
}

/** Resizes and re-encodes a picked image to fit one Firestore doc; returns the result or a French error message. */
export async function compressImage(file: File): Promise<Compressed | string> {
  if (!file.type.startsWith('image/')) return 'Le fichier doit être une image.';
  if (file.size > MAX_INPUT) return 'Le fichier dépasse 30 Mo.';
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return "Impossible de lire l'image.";
  }
  try {
    if (keepsGif(file.type, file.size)) return { blob: file, width: bitmap.width, height: bitmap.height };
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return "Impossible de traiter l'image.";
    for (const max of [1600, 1200]) {
      const { width, height } = fitSize(bitmap.width, bitmap.height, max);
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(bitmap, 0, 0, width, height);
      let type = 'image/webp';
      for (const q of [0.85, 0.75, 0.65]) {
        let blob = await toBlob(canvas, type, q);
        // Old Safari ignores webp and returns PNG.
        if (blob && blob.type !== type) {
          type = 'image/jpeg';
          blob = await toBlob(canvas, type, q);
        }
        if (blob && blob.size <= CHUNK_SIZE) {
          const warning =
            file.type === 'image/gif'
              ? "Ce GIF dépasse 900 Ko : il sera enregistré comme image fixe, sans animation. Choisissez un GIF plus léger pour garder l'animation."
              : undefined;
          return { blob, width, height, warning };
        }
      }
    }
    return 'Image trop lourde.';
  } finally {
    bitmap.close();
  }
}
