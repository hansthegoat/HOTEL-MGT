/**
 * Phone photos for fault reports and finished repairs. Budget phones take 3-12 MB photos and the
 * signal is poor, so every photo is shrunk in the browser before it is kept or sent:
 * longest side 1280px, JPEG quality 0.7, aiming under 300 KB. If a photo is still too big the
 * quality, then the size, steps down.
 */

export const PHOTO_BUCKET = "issue-photos";
export const MAX_PHOTOS = 3;
export const TARGET_BYTES = 300 * 1024;
/** The bucket refuses anything over 1 MB (docs/database/phase4_housekeeping.sql). */
export const HARD_LIMIT_BYTES = 1024 * 1024;

/** Tries, in order, until one comes out under TARGET_BYTES. */
export const COMPRESSION_STEPS: readonly { maxSide: number; quality: number }[] = [
  { maxSide: 1280, quality: 0.7 },
  { maxSide: 1280, quality: 0.6 },
  { maxSide: 1024, quality: 0.6 },
  { maxSide: 1024, quality: 0.5 },
  { maxSide: 800, quality: 0.5 },
];

/** Scales width x height down (never up) so the longest side is at most maxSide. Whole pixels, at least 1. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Which compression step to keep: the first under the target; otherwise the smallest one that
 * still fits the hard limit; otherwise none (null).
 */
export function pickResult(sizes: readonly number[], target = TARGET_BYTES, hard = HARD_LIMIT_BYTES): number | null {
  const first = sizes.findIndex((s) => s <= target);
  if (first >= 0) return first;
  let best: number | null = null;
  sizes.forEach((s, i) => {
    if (s <= hard && (best === null || s < sizes[best]!)) best = i;
  });
  return best;
}

/** Storage path for a photo: <property>/<issue>/<uuid>.jpg (the server checks the same shape). */
export const photoPath = (propertyId: string, issueId: string, photoId: string) =>
  `${propertyId}/${issueId}/${photoId}.jpg`;

/** "240 KB" / "1.2 MB" for the person, if ever needed. */
export const formatBytes = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" turns the photo the way the camera held it (EXIF rotation)
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // older Android browsers: fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Shrinks a camera photo to a small JPEG. Throws an Error with a plain message when it cannot. */
export async function compressPhoto(file: Blob): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("That is not a photo. Take a photo with the camera.");
  const img = await decode(file).catch(() => {
    throw new Error("This photo could not be opened. Take it again.");
  });
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This phone could not prepare the photo.");
    const blobs: Blob[] = [];
    for (const step of COMPRESSION_STEPS) {
      const size = fitWithin(img.width, img.height, step.maxSide);
      canvas.width = size.width;
      canvas.height = size.height;
      ctx.fillStyle = "#fff"; // a transparent PNG would turn black as JPEG
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(img.source, 0, 0, size.width, size.height);
      const blob = await toBlob(canvas, step.quality);
      if (!blob) break;
      blobs.push(blob);
      if (blob.size <= TARGET_BYTES) break;
    }
    canvas.width = canvas.height = 0; // let the phone free the memory now
    const pick = pickResult(blobs.map((b) => b.size));
    if (pick === null) throw new Error("This photo is too big. Take it again.");
    return blobs[pick]!;
  } finally {
    img.close();
  }
}
