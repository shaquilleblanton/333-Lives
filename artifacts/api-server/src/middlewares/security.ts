import type { Request, RequestHandler } from "express";
import { getAuth } from "@clerk/express";
import { HttpError } from "../lib/params";

/** Only configured exact hosts are trusted. No wildcard replit domains. */
export function webOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = new Set(["https://333lives.app", "https://www.333lives.app"]);
  for (const key of ["REPLIT_DOMAINS", "REPLIT_DEV_DOMAIN", "REPLIT_PREVIEW_DOMAIN", "REPLIT_PREVIEW_DOMAINS"]) {
    for (const value of (env[key] ?? "").split(",")) {
      if (!value.trim()) continue;
      try {
        const url = new URL(value.includes("://") ? value.trim() : `https://${value.trim()}`);
        if (url.protocol === "https:" || (url.protocol === "http:" && env.NODE_ENV !== "production")) origins.add(url.origin);
      } catch { /* Malformed environment entries do not grant access. */ }
    }
  }
  return [...origins];
}

export function allowOrigin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void): void {
  if (!origin || webOrigins().includes(origin)) callback(null, true);
  else callback(new HttpError(403, "This origin is not allowed."));
}

/** Clerk 3 rejects missing azp when authorizedParties is set. Native requests
 * therefore use ordinary signature verification, followed by the same check on
 * the VERIFIED claims below. Never decode/trust unsigned JWTs to grant access. */
export function clerkSecurityOptions(req: Pick<Request, "headers">) {
  return {
    publishableKey: process.env.CLERK_PUBLISHABLE_KEY,
    authorizedParties: req.headers.origin ? webOrigins() : undefined,
  };
}
export function isAuthorizedParty(azp: unknown): boolean {
  return azp === undefined || (typeof azp === "string" && webOrigins().includes(azp));
}
export const enforceAuthorizedParty: RequestHandler = (req, _res, next) => {
  const auth = getAuth(req);
  if (auth.userId && !isAuthorizedParty(auth.sessionClaims?.azp)) return next(new HttpError(403, "This origin is not allowed."));
  next();
};

export function createUserRateLimit(max = 300, windowMs = 60_000): RequestHandler {
  const buckets = new Map<string, { count: number; until: number }>();
  return (req, res, next) => {
    if (req.path === "/media/stream") return next();
    const userId = getAuth(req)?.userId;
    if (!userId) return next();
    const now = Date.now();
    if (buckets.size > 1000) for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
    let bucket = buckets.get(userId);
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + windowMs };
      buckets.set(userId, bucket);
    }
    if (++bucket.count > max) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.until - now) / 1000))));
      res.status(429).json({ error: "You're making requests a little quickly. Please wait a minute and try again." });
      return;
    }
    next();
  };
}

/** Express derives req.ip using the single trusted Replit ingress hop. */
export function createSignedOutRateLimit(max = 300, windowMs = 60_000): RequestHandler {
  const buckets = new Map<string, { count: number; until: number }>();
  return (req, res, next) => {
    if (getAuth(req)?.userId || req.path === "/healthz" || req.path === "/media/stream" || req.path.startsWith("/storage/public-objects/")) return next();
    const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    if (buckets.size > 1000) for (const [ip, b] of buckets) if (b.until <= now) buckets.delete(ip);
    let b = buckets.get(key);
    if (!b || b.until <= now) buckets.set(key, b = { count: 0, until: now + windowMs });
    if (++b.count > max) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((b.until - now) / 1000))));
      res.status(429).json({ error: "Too many requests. Please wait a minute and try again." }); return;
    }
    next();
  };
}

/** Record only topology, never addresses. Observe this before changing trust proxy. */
export const logProxyHops: RequestHandler = (req, _res, next) => {
  const forwarded = req.headers["x-forwarded-for"];
  const count = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded ?? "").split(",").filter(s => s.trim()).length;
  req.log?.info?.({ event: "proxy_hop_observation", forwardedForCount: count }, "Proxy hop observation");
  next();
};
