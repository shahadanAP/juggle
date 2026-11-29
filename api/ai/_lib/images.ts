// Checks uploaded images before they go to Gemini. Images are never stored or logged.
import { HttpError } from './http.js';
import { MESSAGES } from './messages.js';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export type ImageMime = 'image/png' | 'image/jpeg' | 'application/pdf';

const MAGIC: Record<ImageMime, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
  // A work schedule saved as a PDF ("%PDF-").
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
};

/** 413 over 3 MB; 400 when the bytes aren't the PNG/JPEG/PDF that `mimeType` claims. */
export function checkImage(base64: string, mimeType: ImageMime): void {
  // base64 is 4 chars per 3 bytes: reject obviously oversized input before decoding it.
  if (base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4) throw new HttpError(413, MESSAGES.imageTooLarge);
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, MESSAGES.imageTooLarge);
  const magic = MAGIC[mimeType];
  if (bytes.length < magic.length || magic.some((b, i) => bytes[i] !== b)) {
    throw new HttpError(400, MESSAGES.imageNotSupported);
  }
}
