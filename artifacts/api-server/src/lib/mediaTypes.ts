export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"];
// WebM/OGG are required by the already-shipped browser MediaRecorder clients.
// Keeping these explicit media types preserves compatibility without allowing
// arbitrary audio/*, HTML, SVG or executable uploads.
export const AUDIO_TYPES = ["audio/m4a", "audio/x-m4a", "audio/mp4", "audio/aac", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/wave", "audio/webm", "audio/ogg", "audio/opus"];
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export type MediaKind = "image" | "audio" | "video" | "media";

export function isAllowedMediaType(contentType: string, kind: MediaKind = "media"): boolean {
  const type = contentType.split(";")[0].trim().toLowerCase();
  return (kind === "image" ? IMAGE_TYPES : kind === "audio" ? AUDIO_TYPES :
    kind === "video" ? VIDEO_TYPES : [...IMAGE_TYPES, ...AUDIO_TYPES]).includes(type);
}

export function mediaHeaders(contentType: string): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    ...(!isAllowedMediaType(contentType) && !isAllowedMediaType(contentType, "video")
      ? { "Content-Disposition": "attachment" } : {}),
  };
}
