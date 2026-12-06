// The image tool sometimes saves JPEG bytes in a file named .png.
// We look at the first bytes of the file (the "magic number") and name
// the copy by what it actually is, not by the extension the tool claimed.

export type ImageFormat = "jpg" | "png" | "webp";

export function detectImageFormat(buf: Uint8Array): ImageFormat | null {
  // JPEG starts with FF D8 FF.
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  // PNG starts with the 8-byte signature 89 50 4E 47 0D 0A 1A 0A.
  if (
    buf.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)
  ) {
    return "png";
  }
  // WebP is a RIFF container whose bytes 8-11 spell WEBP.
  if (
    buf.length >= 12 &&
    String.fromCharCode(...buf.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...buf.subarray(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}
