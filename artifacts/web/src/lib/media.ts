/** Prefer short-lived access URLs (/api/media/stream?token=...), fall back to legacy object paths. */
export function mediaSrc(accessUrl: string | null | undefined, legacyPath?: string | null): string | undefined {
  if (accessUrl) return accessUrl;
  if (!legacyPath) return undefined;
  if (/^https?:\/\//i.test(legacyPath) || legacyPath.startsWith("/api/")) return legacyPath;
  return `/api/storage${legacyPath.startsWith("/") ? "" : "/"}${legacyPath}`;
}

/** Calendar date as literal YYYY-MM-DD (no UTC conversion). */
export function literalDate(input: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
