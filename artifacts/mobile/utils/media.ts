import { getBaseUrl } from "@workspace/api-client-react";

/** The API origin for native builds (never localhost); falls back to the injected domain. */
export function apiOrigin(): string {
  const base = (getBaseUrl?.() ?? "").replace(/\/+$/, "");
  if (base) return base;
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return domain ? `https://${domain}` : "";
}

/** Converts a relative /api/media/stream?token=... URL into an absolute URL. */
export function absoluteMediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url) || url.startsWith("file:") || url.startsWith("data:")) return url;
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${apiOrigin()}${path}`;
}

/** Legacy object paths (/objects/...) were served from /api/storage. */
export function legacyStorageUrl(objectPath: string | null | undefined): string | undefined {
  if (!objectPath) return undefined;
  if (/^https?:\/\//i.test(objectPath)) return objectPath;
  if (objectPath.startsWith("/api/")) return `${apiOrigin()}${objectPath}`;
  return `${apiOrigin()}/api/storage${objectPath.startsWith("/") ? "" : "/"}${objectPath}`;
}

/** Prefer the short-lived access URL; fall back to the legacy object path. */
export function mediaSrc(accessUrl: string | null | undefined, legacyPath?: string | null): string | undefined {
  return absoluteMediaUrl(accessUrl) ?? legacyStorageUrl(legacyPath);
}

/** Calendar date as a literal YYYY-MM-DD without UTC conversion. */
export function literalDate(input: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
