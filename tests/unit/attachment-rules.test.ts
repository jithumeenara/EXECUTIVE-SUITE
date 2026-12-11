import { describe, expect, it } from "vitest";
import { detectAttachmentKind, formatBytes, pdfLooksActive, safeFileName } from "@/lib/attachment-rules";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("detectAttachmentKind", () => {
  it("reads the type from the first bytes", () => {
    expect(detectAttachmentKind(bytes("%PDF-1.7\n..."))).toBe("pdf");
    expect(detectAttachmentKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("jpeg");
    expect(detectAttachmentKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("png");
    expect(detectAttachmentKind(bytes("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  });
  it("refuses anything else, whatever its name", () => {
    expect(detectAttachmentKind(bytes("<html><script>alert(1)</script>"))).toBeNull();
    expect(detectAttachmentKind(bytes("MZ\x90\0"))).toBeNull(); // Windows program
    expect(detectAttachmentKind(bytes("GIF89a"))).toBeNull();
    expect(detectAttachmentKind(new Uint8Array())).toBeNull();
  });
});

describe("pdfLooksActive", () => {
  const pdf = (body: string) => bytes(`%PDF-1.4\n${body}\ntrailer\n<<>>\n%%EOF\n`);
  it("accepts a plain document", () => {
    expect(pdfLooksActive(pdf("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj"))).toBe(false);
  });
  it("refuses scripts, launch actions and embedded files", () => {
    expect(pdfLooksActive(pdf("<< /S /JavaScript /JS (app.alert(1)) >>"))).toBe(true);
    expect(pdfLooksActive(pdf("<< /OpenAction << /S /Launch /F (cmd.exe) >> >>"))).toBe(true);
    expect(pdfLooksActive(pdf("<< /Names << /EmbeddedFiles 3 0 R >> >>"))).toBe(true);
     // Names with #xx escapes are decoded first.
    expect(pdfLooksActive(pdf("<< /S /J#61vaScript /J#53 (x) >>"))).toBe(true);
    expect(pdfLooksActive(pdf("<< /S /Launc#68 >>"))).toBe(true);
  });
  it("does not trip on longer names that only start the same way", () => {
    expect(pdfLooksActive(pdf("<< /JSONData 1 >>"))).toBe(false);
  });
  it("refuses a file with no end marker (cut off or not a real PDF)", () => {
    expect(pdfLooksActive(bytes("%PDF-1.4\n1 0 obj << >> endobj"))).toBe(true);
  });
});

describe("safeFileName", () => {
  it("drops folders and forces the real extension", () => {
    expect(safeFileName("..\\..\\windows\\evil.exe", "pdf")).toBe("evil.pdf");
    expect(safeFileName("/etc/passwd", "png")).toBe("passwd.png");
    expect(safeFileName("invite.pdf.html", "pdf")).toBe("invite.pdf.pdf");
  });
  it("removes control and markup characters but keeps Malayalam", () => {
    expect(safeFileName("ക്ഷണക്കത്ത് <b>2026.jpg", "jpg")).toBe("ക്ഷണക്കത്ത് _b_2026.jpg");
    expect(safeFileName("a\u0000b‮c.pdf", "pdf")).toBe("a_b_c.pdf");
  });
  it("has a fallback name", () => {
    expect(safeFileName(".pdf", "pdf")).toBe("attachment.pdf");
    expect(safeFileName("", "jpg")).toBe("attachment.jpg");
  });
});

it("formatBytes", () => {
  expect(formatBytes(900)).toBe("900 B");
  expect(formatBytes(2048)).toBe("2 KB");
  expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
});
