export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export type SniffedAttachment = { mimeType: string; ext: string };

function ascii(buffer: Buffer, start: number, end: number): string {
  return buffer.subarray(start, end).toString("ascii");
}

/**
 * Chat attachment policy (COMM-03): JPEG, PNG, WebP and PDF only, detected
 * from magic bytes — the client-supplied mimetype is never trusted.
 * GIF and all executables/archives are deliberately rejected here.
 */
export function sniffAttachmentType(buffer: Buffer): SniffedAttachment | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  if (buffer.length >= 12 && ascii(buffer, 0, 4) === "RIFF" && ascii(buffer, 8, 12) === "WEBP") {
    return { mimeType: "image/webp", ext: "webp" };
  }
  if (buffer.length >= 5 && ascii(buffer, 0, 5) === "%PDF-") {
    return { mimeType: "application/pdf", ext: "pdf" };
  }
  return null;
}
