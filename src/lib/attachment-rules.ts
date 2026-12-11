// Pure rules for programme attachments (unit-tested; no Node or database imports).

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENTS_PER_PROGRAMME = 20;
export const ATTACHMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

export type AttachmentKind = "pdf" | "jpeg" | "png" | "webp";

/** Decides the type from the first bytes of the file (magic numbers), never from its name. */
export function detectAttachmentKind(b: Uint8Array): AttachmentKind | null {
  const starts = (sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
  if (b.length >= 5 && starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (b.length >= 3 && starts([0xff, 0xd8, 0xff])) return "jpeg";
  if (b.length >= 8 && starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (b.length >= 12 && starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "webp"; // RIFF....WEBP
  return null;
}

/**
 * True when a PDF declares scripts, launch actions or embedded files. This is a first filter only:
 * names inside compressed object streams are not visible here, so production should also run the
 * ClamAV scan, and PDFs are always served as downloads, never run in the page.
 */
export function pdfLooksActive(b: Uint8Array): boolean {
  const raw = new TextDecoder("latin1").decode(b);
  // PDF names may hide letters as #xx (/J#61vaScript is /JavaScript): decode before matching.
  const text = raw.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA)\b/.test(text) || !raw.slice(-2048).includes("%%EOF");
}

/** A display name that cannot carry a path, control characters or a misleading extension. */
export function safeFileName(original: string, extension: string): string {
  const base = (original.split(/[\\/]/).pop() ?? "")
    .replace(/\.[^.]*$/, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} ._()-]+/gu, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return `${base || "attachment"}.${extension}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
