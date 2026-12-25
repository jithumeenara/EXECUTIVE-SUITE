// Phone photos are often over 5 MB, and an iPhone may give HEIC. Before sending, the browser shrinks
// such a picture. The sums are here (pure); the canvas work is in `shrinkPhoto`. The server still
// checks type and size from the bytes: this only helps a person whose photo is just too big.

export const SHRINK_MAX_SIDE = 3000;
export const SHRINK_QUALITY = 0.85;
const KEPT_AS_IS = ["image/jpeg", "image/png", "image/webp"];

/** Whether a chosen file should be shrunk: a picture over the limit, or a picture type the server does not take. */
export function shouldShrink(type: string, size: number, limit: number): boolean {
  if (!type.toLowerCase().startsWith("image/")) return false;
  if (!KEPT_AS_IS.includes(type.toLowerCase())) return true;
  return size > limit;
}

/** The size to draw at: the longer side at most `max`, the shape kept, never zero, never larger than the original. */
export function fitSize(width: number, height: number, max = SHRINK_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The new file name: the old name with .jpg. */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]*$/, "").trim() || "photo";
  return `${base}.jpg`;
}

/**
 * A smaller JPEG copy of a picture, or null when the browser cannot do it (then the original goes
 * to the server, which refuses it plainly).
 */
export async function shrinkPhoto(file: File): Promise<File | null> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const bitmap = await createImageBitmap(file);
    try {
      const { width, height } = fitSize(bitmap.width, bitmap.height);
      if (!width) return null;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      // A transparent picture becomes white, not black, as a JPEG.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", SHRINK_QUALITY));
      if (!blob || blob.size === 0) return null;
      return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
