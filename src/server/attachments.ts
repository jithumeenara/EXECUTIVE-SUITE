import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";
import sharp from "sharp";
import { ATTACHMENT_MAX_BYTES, type AttachmentKind, detectAttachmentKind, pdfLooksActive, safeFileName } from "@/lib/attachment-rules";

// Programme attachments (notices, letters, photos, PDFs). Security notes (OWASP File Upload
// Cheat Sheet): the type is decided from the file's bytes, never from its name or the browser's
// Content-Type; photos are decoded and re-encoded, which drops EXIF/GPS and anything hidden after
// the image data; files get random names and live outside the web root; they are served only by
// /api/attachments/[id] after the same visibility check as the programme.

export class UploadRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadRejected";
  }
}

/** Where files are stored. Required in production; development uses .dev/uploads (git-ignored). */
export function uploadDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  if (configured) return path.resolve(/*turbopackIgnore: true*/ configured);
  if (process.env.NODE_ENV === "production") throw new Error("UPLOAD_DIR is not set.");
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".dev", "uploads");
}

const KEY_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|pdf)$/;

function filePath(storageKey: string) {
  if (!KEY_PATTERN.test(storageKey)) throw new Error("Bad storage key.");
  return path.join(/*turbopackIgnore: true*/ uploadDir(), storageKey);
}

export interface PreparedFile {
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png" | "application/pdf";
  extension: "jpg" | "png" | "pdf";
  fileName: string;
  sha256: string;
}

/** Checks and cleans an uploaded file. Throws UploadRejected with a message for the user. */
export async function prepareUpload(file: File): Promise<PreparedFile> {
  if (file.size === 0) throw new UploadRejected("The file is empty.");
  if (file.size > ATTACHMENT_MAX_BYTES) throw new UploadRejected("The file is larger than 5 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  if (input.length > ATTACHMENT_MAX_BYTES) throw new UploadRejected("The file is larger than 5 MB.");

  const kind: AttachmentKind | null = detectAttachmentKind(input);
  if (!kind) throw new UploadRejected("Only PDF, JPG, PNG or WebP files can be attached.");

  let bytes: Buffer;
  let contentType: PreparedFile["contentType"];
  let extension: PreparedFile["extension"];
  if (kind === "pdf") {
    if (pdfLooksActive(input)) throw new UploadRejected("This PDF contains scripts or embedded files, which are not allowed. Print it to a new PDF and try again.");
    bytes = input;
    contentType = "application/pdf";
    extension = "pdf";
  } else {
    try {
      // Re-encode: decodes the pixels and writes a fresh file without metadata (EXIF, GPS).
      // rotate() applies the camera orientation first so the photo stays upright.
      const img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error" }).rotate().resize({ width: 3000, height: 3000, fit: "inside", withoutEnlargement: true });
      if (kind === "png") {
        bytes = await img.png({ compressionLevel: 9 }).toBuffer();
        contentType = "image/png";
        extension = "png";
      } else {
        bytes = await img.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
        contentType = "image/jpeg";
        extension = "jpg";
      }
    } catch {
      throw new UploadRejected("This image could not be read. Try another photo.");
    }
    if (bytes.length > ATTACHMENT_MAX_BYTES) throw new UploadRejected("The image is still larger than 5 MB after processing.");
  }

  await virusScan(bytes);
  return { bytes, contentType, extension, fileName: safeFileName(file.name, extension), sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Writes the file under a new random name and returns that name. */
export async function storeFile(prepared: PreparedFile): Promise<string> {
  const storageKey = `${randomUUID()}.${prepared.extension}`;
  await mkdir(uploadDir(), { recursive: true, mode: 0o700 });
  await writeFile(filePath(storageKey), prepared.bytes, { flag: "wx", mode: 0o600 });
  return storageKey;
}

export async function readStoredFile(storageKey: string): Promise<Buffer | null> {
  try {
    return await readFile(/*turbopackIgnore: true*/ filePath(storageKey));
  } catch {
    return null;
  }
}

export async function removeStoredFile(storageKey: string) {
  try {
    await unlink(filePath(storageKey));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error("Could not remove attachment file", storageKey, err);
  }
}

/**
 * Optional ClamAV scan (clamd INSTREAM over TCP). Set CLAMAV_HOST (and CLAMAV_PORT, default 3310)
 * on the server to turn it on. When it is on and the scanner cannot be reached, the upload is refused.
 */
export async function virusScan(bytes: Buffer): Promise<void> {
  const host = process.env.CLAMAV_HOST?.trim();
  if (!host) return;
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  const reply = await new Promise<string>((resolve, reject) => {
    const socket = connect({ host, port });
    const chunks: Buffer[] = [];
    socket.setTimeout(20_000, () => socket.destroy(new Error("ClamAV timeout")));
    socket.on("error", reject);
    socket.on("data", (d) => chunks.push(d));
    socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < bytes.length; i += 64 * 1024) {
        const part = bytes.subarray(i, i + 64 * 1024);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.end(Buffer.alloc(4)); // zero-length chunk ends the stream
    });
  }).catch((err) => {
    console.error("Virus scan failed", err);
    throw new UploadRejected("The virus scanner is not available. Try again later.");
  });
  if (!/: OK\0?\s*$/.test(reply)) throw new UploadRejected("The file was refused by the virus scanner.");
}
