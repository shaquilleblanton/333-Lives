import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { voiceMemosTable, peopleTable, familyMembersTable, memoryCollectionsTable, collectionItemsTable, storyAnswersTable, lifeEventsTable, pulsePostsTable, usersTable, vaultItemsTable } from "@workspace/db/schema";
import { HttpError } from "./params";
import { inCircle, hasFamilyAccess } from "./circle-access";
import type { Request } from "express";
import { messageDateReached } from "./date";
import { messagesTable, legacyLettersTable } from "@workspace/db/schema";

export const mediaReferenceSchema = z.object({
  resource: z.enum(["memo", "person", "family-member", "collection", "collection-item", "story-answer", "life-event", "pulse-post", "avatar", "vault", "message", "legacy-letter"]),
  id: z.number().int().positive(), index: z.number().int().min(0).max(9).optional(),
});
export type MediaReference = z.infer<typeof mediaReferenceSchema>;
const claimsSchema = mediaReferenceSchema.extend({ viewer: z.number().int().positive(), exp: z.number().int(), kid: z.string().max(64).optional(), unlockedMessage: z.literal(true).optional() });
function dedicatedKey() {
  const encoded = process.env.MEDIA_TOKEN_KEY?.trim();
  if (!encoded) return undefined;
  const key = Buffer.from(encoded, "base64");
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded) || key.length !== 32) throw new HttpError(503, "Media signing is not configured correctly.");
  return { key, kid: `media-${createHash("sha256").update(key).digest("hex").slice(0, 16)}` };
}
function signature(payload: string, kid?: string): Buffer {
  if (kid && kid !== "session-v1") {
    const dedicated = dedicatedKey();
    if (!dedicated || dedicated.kid !== kid) throw new HttpError(403, "This media link has expired. Refresh and try again.");
    return createHmac("sha256", dedicated.key).update(payload).digest();
  }
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new HttpError(503, "Media playback is temporarily unavailable.");
  const key = createHmac("sha256", secret).update("333lives-media-capability-v1").digest();
  return createHmac("sha256", key).update(payload).digest();
}
export function mediaAccess(reference: MediaReference, viewer: number, now = Date.now(), unlockedMessage = false) {
  const exp = Math.floor(now / 1000) + 3600;
  const kid = dedicatedKey()?.kid ?? "session-v1";
  const payload = Buffer.from(JSON.stringify({ ...reference, viewer, exp, kid, ...(reference.resource === "message" && unlockedMessage ? { unlockedMessage: true } : {}) })).toString("base64url");
  return { url: `/api/media/stream?token=${payload}.${signature(payload, kid).toString("base64url")}`, expiresAt: new Date(exp * 1000).toISOString() };
}
export function readMediaToken(token: string, now = Date.now()) {
  if (token.length > 2048) throw new HttpError(403, "Invalid media link.");
  const [payload, signed, extra] = token.split(".");
  if (!payload || !signed || extra) throw new HttpError(403, "Invalid media link.");
  let data: unknown;
  try { data = JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { throw new HttpError(403, "Invalid media link."); }
  const claims = claimsSchema.safeParse(data);
  if (!claims.success || claims.data.exp <= Math.floor(now / 1000) || claims.data.exp > Math.floor(now / 1000) + 3600) throw new HttpError(403, "This media link has expired. Refresh and try again.");
  const actual = Buffer.from(signed, "base64url");
  const expected = signature(payload, claims.data.kid);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError(403, "Invalid media link.");
  return claims.data;
}
export type ResolvedMedia = { path: string; owner: number; vaultId?: number; contentType?: string | null; size?: number };
export async function resolveMedia(ref: MediaReference, viewer: number, context?: { request?: Request; unlockedMessage?: boolean }): Promise<ResolvedMedia> {
  const absent = () => new HttpError(404, "Media not found");
  const own = (owner: number) => { if (owner !== viewer) throw new HttpError(403, "You do not have access to this media."); };
  switch (ref.resource) {
    case "legacy-letter": {
      const [r] = await db.select().from(legacyLettersTable).where(eq(legacyLettersTable.id, ref.id));
      if (!r?.mediaUrl) throw absent();
      own(r.userId);
      return { path: r.mediaUrl, owner: r.userId };
    }
    case "message": {
      const [r] = await db.select().from(messagesTable).where(eq(messagesTable.id, ref.id));
      if (!r?.audioUrl) throw absent();
      own(r.userId);
      // Only a server-signed capability, or a date-reached non-passcode request,
      // may read a recording. A client cannot submit this capability flag.
      if (!context?.unlockedMessage && !(!r.passcodeHash && context?.request && messageDateReached(new Date(r.unlockDate), context.request))) {
        throw new HttpError(403, "Unlock this message before playing its recording.");
      }
      return { path: r.audioUrl, owner: r.userId };
    }
    case "memo": {
      const [r] = await db.select().from(voiceMemosTable).where(eq(voiceMemosTable.id, ref.id));
      if (!r) throw absent(); own(r.userId); return { path: r.objectPath, owner: r.userId };
    }
    case "person": {
      const [r] = await db.select().from(peopleTable).where(eq(peopleTable.id, ref.id));
      if (!r?.photoUrl) throw absent(); own(r.userId); return { path: r.photoUrl, owner: r.userId };
    }
    case "family-member": {
      const [r] = await db.select().from(familyMembersTable).where(eq(familyMembersTable.id, ref.id));
      if (!r?.photoUrl) throw absent(); own(r.userId); return { path: r.photoUrl, owner: r.userId };
    }
    case "collection": {
      const [r] = await db.select().from(memoryCollectionsTable).where(eq(memoryCollectionsTable.id, ref.id));
      if (!r?.coverUrl) throw absent(); own(r.userId); return { path: r.coverUrl, owner: r.userId };
    }
    case "collection-item": {
      const [r] = await db.select().from(collectionItemsTable).where(eq(collectionItemsTable.id, ref.id));
      if (!r) throw absent();
      const [parent] = await db.select().from(memoryCollectionsTable).where(eq(memoryCollectionsTable.id, r.collectionId));
      if (!parent) throw absent(); own(parent.userId);
      if (r.vaultItemId) return resolveMedia({ resource: "vault", id: r.vaultItemId }, viewer);
      return { path: r.mediaUrl, owner: parent.userId };
    }
    case "story-answer": {
      const [r] = await db.select().from(storyAnswersTable).where(eq(storyAnswersTable.id, ref.id));
      if (!r?.audioUrl) throw absent(); own(r.userId); return { path: r.audioUrl, owner: r.userId };
    }
    case "life-event": {
      const [r] = await db.select().from(lifeEventsTable).where(eq(lifeEventsTable.id, ref.id));
      if (!r) throw absent(); own(r.userId);
      const media = r.mediaUrls?.[ref.index ?? 0];
      if (!media?.objectPath) throw absent(); return { path: media.objectPath, owner: r.userId };
    }
    case "pulse-post": {
      const [r] = await db.select().from(pulsePostsTable).where(eq(pulsePostsTable.id, ref.id));
      if (!r?.mediaUrl || (!r.isPersistent && r.expiresAt && r.expiresAt <= new Date())) throw absent();
      if (!(await inCircle(viewer, r.userId))) throw new HttpError(403, "This post is no longer available to you.");
      return { path: r.mediaUrl, owner: r.userId };
    }
    case "avatar": {
      const [r] = await db.select().from(usersTable).where(eq(usersTable.id, ref.id));
      if (!r?.avatarUrl) throw absent();
      if (!(await inCircle(viewer, r.id))) throw new HttpError(403, "This photo is not available.");
      return { path: r.avatarUrl, owner: r.id };
    }
    case "vault": {
      const [r] = await db.select().from(vaultItemsTable).where(eq(vaultItemsTable.id, ref.id));
      if (!r?.fileUrl) throw absent();
      if (r.userId !== viewer && (r.visibility !== "family" || !(await hasFamilyAccess(viewer, r.userId)))) throw new HttpError(403, "This Vault file is not available to you.");
      return { path: r.fileUrl, owner: r.userId, vaultId: r.id, contentType: r.mimeType, size: r.sizeBytes ?? undefined };
    }
  }
}
