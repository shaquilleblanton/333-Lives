import { createMediaAccess } from "@workspace/api-client-react";
import type { MediaReferenceResource } from "@workspace/api-client-react";

import { absoluteMediaUrl } from "@/utils/media";

export type MediaRef = { resource: MediaReferenceResource; id: number; index?: number };

/** Signed media tokens last 1h; re-mint a little early. */
export const SIGNED_TTL_MS = 50 * 60 * 1000;

type Minted = { url: string; at: number };

/**
 * Pure signed-URL cache. Never falls back from a signed URL to a raw object
 * path: when a signed URL exists for an item, the only recovery is re-minting.
 */
export function createSignedMediaCache(mint: (ref: MediaRef) => Promise<string>, now: () => number = Date.now) {
  const firstSeen = new Map<string, number>();
  const minted = new Map<string, Minted>();
  const inflight = new Map<string, Promise<string | undefined>>();
  const keyOf = (ref: MediaRef) => `${ref.resource}:${ref.id}:${ref.index ?? ""}`;

  // Bumped by clear() (sign-out / account switch / deletion). Any mint that
  // started under an older epoch can neither populate the cache nor return a URL.
  let epoch = 0;

  function remint(ref: MediaRef): Promise<string | undefined> {
    const key = keyOf(ref);
    const running = inflight.get(key);
    if (running) return running;
    const started = epoch;
    const p: Promise<string | undefined> = mint(ref)
      .then((u) => {
        if (started !== epoch) return undefined;
        const url = absoluteMediaUrl(u) ?? u;
        minted.set(key, { url, at: now() });
        return url;
      })
      .catch(() => undefined)
      .finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }

  /** Current best URL without network: reminted > signed > legacy (legacy only if no signed URL exists). */
  function peek(accessUrl: string | null | undefined, legacy: string | null | undefined, ref: MediaRef | null): string | undefined {
    if (ref) {
      const m = minted.get(keyOf(ref));
      if (m && now() - m.at < SIGNED_TTL_MS) return m.url;
    }
    if (accessUrl) {
      if (!firstSeen.has(accessUrl)) firstSeen.set(accessUrl, now());
      return absoluteMediaUrl(accessUrl);
    }
    return legacy ?? undefined;
  }

  /** URL safe to hand to a player right now; re-mints when the signed URL is old or force is set. */
  async function fresh(accessUrl: string | null | undefined, legacy: string | null | undefined, ref: MediaRef | null, force = false): Promise<string | undefined> {
    if (!ref) return accessUrl ? absoluteMediaUrl(accessUrl) : legacy ?? undefined;
    const m = minted.get(keyOf(ref));
    if (!force && m && now() - m.at < SIGNED_TTL_MS) return m.url;
    if (!accessUrl && !force && !m) return legacy ?? undefined;
    const seen = accessUrl ? firstSeen.get(accessUrl) ?? now() : 0;
    if (accessUrl && !firstSeen.has(accessUrl)) firstSeen.set(accessUrl, seen);
    if (!force && accessUrl && now() - seen < SIGNED_TTL_MS) return absoluteMediaUrl(accessUrl);
    const started = epoch;
    const u = await remint(ref);
    if (started !== epoch) return undefined;
    // Expired + remint failed: return nothing rather than an unauthenticated raw path.
    return u ?? (accessUrl ? undefined : legacy ?? undefined);
  }

  function clear() {
    epoch += 1;
    inflight.clear();
    firstSeen.clear();
    minted.clear();
  }

  return { peek, fresh, remint, clear, get epoch() { return epoch; } };
}

export const signedMedia = createSignedMediaCache(async (ref) => {
  const res = await createMediaAccess({ resource: ref.resource, id: ref.id, ...(ref.index != null ? { index: ref.index } : {}) });
  return res.url;
});

/** Drop every cached/in-flight signed URL (identity change, sign-out, account deletion). */
export function clearSignedMedia() {
  signedMedia.clear();
}
