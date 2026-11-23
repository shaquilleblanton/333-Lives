import type { RequestHandler } from "express";
import { readMediaToken } from "../lib/media-access";
/** Invalid capabilities never reach storage/DB; valid ones are bucketed by signed viewer. */
export function createMediaViewerRateLimit(max = 1200, windowMs = 60_000): RequestHandler {
  const buckets = new Map<string, { count: number; until: number }>();
  return (req, res, next) => {
    let key: string;
    try { key = `viewer:${readMediaToken(typeof req.query.token === "string" ? req.query.token : "").viewer}`; }
    catch (error) { return next(error); }
    const now = Date.now();
    if (buckets.size > 1000) for (const [id, b] of buckets) if (b.until <= now) buckets.delete(id);
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= now) buckets.set(key, bucket = { count: 0, until: now + windowMs });
    if (++bucket.count > max) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.until - now) / 1000))));
      res.status(429).json({ error: "Please give your media a moment to load, then try again." }); return;
    }
    next();
  };
}
export const mediaViewerRateLimit = createMediaViewerRateLimit();
