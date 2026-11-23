import { isAllowedMediaType, AUDIO_TYPES, IMAGE_TYPES, VIDEO_TYPES, DOCUMENT_TYPES } from "./mediaTypes";
import { HttpError } from "./params";
export const MB = 1024 * 1024;
export const normalizedMime = (type: string) => type.split(";")[0].trim().toLowerCase();
export function mediaSizeLimit(type: string): number {
  const mime = normalizedMime(type);
  if (AUDIO_TYPES.includes(mime)) return 50 * MB;
  if (VIDEO_TYPES.includes(mime)) return 200 * MB;
  if ([...IMAGE_TYPES, ...DOCUMENT_TYPES].includes(mime)) return 25 * MB;
  throw new HttpError(400, "Unsupported file type.");
}
/** Vault preserves its existing office/RTF/JSON document formats as downloads. */
export function vaultSizeLimit(type: string): number {
  const mime = normalizedMime(type);
  if (!/^application\/(?:rtf|json|vnd\.openxmlformats-officedocument\.[a-z0-9.+-]+)$/.test(mime)) mediaSizeLimit(mime);
  return 25 * MB;
}
export function uploadDeclaration(size: number, contentType: string, feature?: string, purpose?: string) {
  const mime = normalizedMime(contentType);
  const limit = mediaSizeLimit(mime);
  const scope = purpose ?? feature ?? "legacy";
  const supported = scope === "legacy-letter" ? isAllowedMediaType(mime) || isAllowedMediaType(mime, "video")
    : scope === "message" ? isAllowedMediaType(mime, "audio") || isAllowedMediaType(mime, "video")
    : ["avatar", "person", "family"].includes(scope) ? isAllowedMediaType(mime, "image")
    : ["memo", "story"].includes(scope) ? isAllowedMediaType(mime, "audio")
    : scope === "life-event" ? isAllowedMediaType(mime, "document") || isAllowedMediaType(mime, "audio")
    : scope === "legacy" ? isAllowedMediaType(mime) || isAllowedMediaType(mime, "document") || isAllowedMediaType(mime, "video")
    : isAllowedMediaType(mime);
  // Legacy clients omit feature. Their final entity's type policy still gates video.
  if (!supported) throw new HttpError(400, "This file type is not supported here.");
  if (!Number.isSafeInteger(size) || size <= 0) throw new HttpError(400, "A valid file size is required.");
  if (size > limit) throw new HttpError(413, `This file is too large. The limit is ${limit / MB} MB.`);
  return { maxSize: limit, contentType: mime, feature: scope };
}
