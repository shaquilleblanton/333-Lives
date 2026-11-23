import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { and, or, eq, isNull, gt, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { circlesTable, circleMembersTable, circleInvitesTable, peopleTable, usersTable, familyLinksTable, familyInviteAttemptTable, vaultSharesTable } from "@workspace/db/schema";
import { getUserId } from "../middlewares/auth";
import { HttpError, parseIntParam } from "../lib/params";
import { areBlocked, hasFamilyAccess } from "../lib/circle-access";
import { mediaAccess } from "../lib/media-access";
import { vaultPairKey } from "../lib/vault-sharing";

const router = Router({ caseSensitive: true });
type Store = Pick<typeof db, "select" | "insert" | "update" | "delete">;
export const circleTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
async function ensureCircle(store: Store, userId: number, name: string, isFamily: boolean) {
  await store.insert(circlesTable).values({ userId, name, isFamily }).onConflictDoNothing();
  const [circle] = await store.select().from(circlesTable).where(and(eq(circlesTable.userId, userId), eq(circlesTable.name, name))).limit(1);
  return circle;
}
async function ownedCircle(id: number, userId: number) {
  const [circle] = await db.select().from(circlesTable).where(and(eq(circlesTable.id, id), eq(circlesTable.userId, userId))).limit(1);
  if (!circle) throw new HttpError(404, "Circle not found");
  return circle;
}
async function linkPerson(store: Store, userId: number, peerId: number, name: string, family: boolean) {
  const [person] = await store.select({ id: peopleTable.id }).from(peopleTable).where(and(eq(peopleTable.userId, userId), eq(peopleTable.linkedUserId, peerId))).limit(1);
  if (person) await store.update(peopleTable).set({ isCircle: true }).where(eq(peopleTable.id, person.id));
  else await store.insert(peopleTable).values({ userId, linkedUserId: peerId, name, isCircle: true, relationship: family ? "family" : "friend" });
}
async function refreshLink(store: Store, owner: number, peer: number) {
  const remaining = await store.select({ id: circleMembersTable.id }).from(circleMembersTable).innerJoin(circlesTable, eq(circlesTable.id, circleMembersTable.circleId))
    .where(and(eq(circlesTable.userId, owner), eq(circleMembersTable.userId, peer))).limit(1);
  await store.update(peopleTable).set({ isCircle: remaining.length > 0 }).where(and(eq(peopleTable.userId, owner), eq(peopleTable.linkedUserId, peer)));
}
async function removeConnection(circleId: number, memberId: number) {
  await db.transaction(async tx => {
    const [circle] = await tx.select().from(circlesTable).where(eq(circlesTable.id, circleId)).for("update");
    if (!circle) throw new HttpError(404, "Circle not found");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${vaultPairKey(circle.userId, memberId)}))`);
    const [member] = await tx.select().from(circleMembersTable).where(and(eq(circleMembersTable.circleId, circleId), eq(circleMembersTable.userId, memberId)));
    if (!member) return;
    await tx.delete(circleMembersTable).where(or(eq(circleMembersTable.id, member.id),
      and(eq(circleMembersTable.circleId, member.peerCircleId), eq(circleMembersTable.userId, circle.userId))));
    await refreshLink(tx, circle.userId, memberId);
    await refreshLink(tx, memberId, circle.userId);
    if (circle.isFamily) {
      await tx.delete(vaultSharesTable).where(or(
        and(eq(vaultSharesTable.ownerId, circle.userId), eq(vaultSharesTable.viewerId, memberId)),
        and(eq(vaultSharesTable.ownerId, memberId), eq(vaultSharesTable.viewerId, circle.userId))));
      // An explicit Family removal revokes legacy Vault grants too.
      await tx.update(familyLinksTable).set({ revokedAt: new Date() }).where(or(
        and(eq(familyLinksTable.inviterId, circle.userId), eq(familyLinksTable.inviteeId, memberId)),
        and(eq(familyLinksTable.inviterId, memberId), eq(familyLinksTable.inviteeId, circle.userId))));
    }
  });
}
router.get("/circles", async (req, res) => {
  const userId = getUserId(req);
  await ensureCircle(db, userId, "Family", true);
  return res.json(await db.select().from(circlesTable).where(eq(circlesTable.userId, userId)).orderBy(circlesTable.id));
});
router.post("/circles", async (req, res) => {
  const { name } = z.object({ name: z.string().trim().min(1).max(200) }).parse(req.body);
  const family = name.toLowerCase() === "family";
  return res.status(201).json(await ensureCircle(db, getUserId(req), family ? "Family" : name, family));
});
router.get("/circles/:id/members", async (req, res) => {
  const id = parseIntParam(req.params.id);
  await ownedCircle(id, getUserId(req));
  const rows = await db.select({ userId: usersTable.id, name: usersTable.name, avatarUrl: usersTable.avatarUrl, peerCircleId: circleMembersTable.peerCircleId })
    .from(circleMembersTable).innerJoin(usersTable, eq(usersTable.id, circleMembersTable.userId)).where(eq(circleMembersTable.circleId, id));
  return res.json(await Promise.all(rows.map(async ({ avatarUrl, ...member }) => ({ ...member,
    vaultSharingEnabled: await hasFamilyAccess(member.userId, getUserId(req)),
    vaultSharedWithMe: await hasFamilyAccess(getUserId(req), member.userId),
    avatarAccessUrl: avatarUrl?.startsWith("/objects/") ? mediaAccess({ resource: "avatar", id: member.userId }, getUserId(req)).url : avatarUrl,
  }))));
});
router.delete("/circles/:id/members/:userId", async (req, res) => {
  const id = parseIntParam(req.params.id);
  await ownedCircle(id, getUserId(req));
  await removeConnection(id, parseIntParam(req.params.userId));
  return res.json({ success: true });
});
router.post("/circles/:id/leave", async (req, res) => {
  const id = parseIntParam(req.params.id), userId = getUserId(req);
  const [circle] = await db.select().from(circlesTable).where(eq(circlesTable.id, id));
  if (!circle) throw new HttpError(404, "Circle not found");
  if (circle.userId === userId) {
    // An own reciprocal circle may contain several unrelated connections.
    // Never guess and remove them all.
    const members = await db.select().from(circleMembersTable).where(eq(circleMembersTable.circleId, id));
    if (members.length > 1) throw new HttpError(400, "Choose the other person's circle to leave this connection.");
    for (const member of members) await removeConnection(id, member.userId);
  } else await removeConnection(id, userId);
  return res.json({ success: true });
});
router.post("/circles/:id/invites", async (req, res) => {
  const id = parseIntParam(req.params.id);
  const userId = getUserId(req);
  await ownedCircle(id, userId);
  const token = randomBytes(32).toString("base64url");
  const [invite] = await db.insert(circleInvitesTable).values({ circleId: id, userId, tokenHash: circleTokenHash(token), expiresAt: new Date(Date.now() + 7 * 86400000) })
    .returning({ id: circleInvitesTable.id, circleId: circleInvitesTable.circleId, expiresAt: circleInvitesTable.expiresAt });
  return res.status(201).json({ ...invite, token, invitePath: `/invite/${token}`, deepLink: `lives333://invite/${token}` });
});
router.get("/circles/:id/invites", async (req, res) => {
  const id = parseIntParam(req.params.id);
  await ownedCircle(id, getUserId(req));
  return res.json(await db.select({ id: circleInvitesTable.id, circleId: circleInvitesTable.circleId, expiresAt: circleInvitesTable.expiresAt })
    .from(circleInvitesTable).where(and(eq(circleInvitesTable.circleId, id), isNull(circleInvitesTable.revokedAt), isNull(circleInvitesTable.acceptedAt), gt(circleInvitesTable.expiresAt, new Date()))));
});
router.delete("/circles/:id/invites/:inviteId", async (req, res) => {
  const id = parseIntParam(req.params.id);
  await ownedCircle(id, getUserId(req));
  await db.update(circleInvitesTable).set({ revokedAt: new Date() }).where(and(eq(circleInvitesTable.circleId, id), eq(circleInvitesTable.id, parseIntParam(req.params.inviteId))));
  return res.json({ success: true });
});
router.post("/circles/invites/accept", async (req, res) => {
  const userId = getUserId(req);
  const now = new Date();
  const cutoff = new Date(now.getTime() - 15 * 60000);
  const [attempt] = await db.insert(familyInviteAttemptTable).values({ key: `circle:${userId}`, windowStartedAt: now, attemptCount: 1 }).onConflictDoUpdate({
    target: familyInviteAttemptTable.key,
    set: {
      attemptCount: sql`CASE WHEN ${familyInviteAttemptTable.windowStartedAt} <= ${cutoff} THEN 1 ELSE ${familyInviteAttemptTable.attemptCount} + 1 END`,
      windowStartedAt: sql`CASE WHEN ${familyInviteAttemptTable.windowStartedAt} <= ${cutoff} THEN ${now} ELSE ${familyInviteAttemptTable.windowStartedAt} END`,
    },
  }).returning();
  if (attempt.attemptCount > 10) throw new HttpError(429, "Too many invite attempts. Please try again in 15 minutes.");
  const { token } = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).parse(req.body);
  const result = await db.transaction(async tx => {
    const [invite] = await tx.select().from(circleInvitesTable).where(eq(circleInvitesTable.tokenHash, circleTokenHash(token))).for("update");
    if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt <= now) throw new HttpError(410, "This invite has expired or is no longer available.");
    if (invite.userId === userId) throw new HttpError(400, "You cannot accept your own invite.");
    if (await areBlocked(userId, invite.userId)) throw new HttpError(403, "This connection is not available.");
    const [source] = await tx.select().from(circlesTable).where(eq(circlesTable.id, invite.circleId)).for("update");
    const reciprocal = await ensureCircle(tx, userId, source.name, source.isFamily);
    await tx.insert(circleMembersTable).values([
      { circleId: source.id, userId, peerCircleId: reciprocal.id },
      { circleId: reciprocal.id, userId: source.userId, peerCircleId: source.id },
    ]).onConflictDoNothing();
    const users = await tx.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(or(eq(usersTable.id, userId), eq(usersTable.id, source.userId)));
    await linkPerson(tx, userId, source.userId, users.find(u => u.id === source.userId)!.name, source.isFamily);
    await linkPerson(tx, source.userId, userId, users.find(u => u.id === userId)!.name, source.isFamily);
    // Circle membership never creates Vault permissions, in either direction.
    await tx.update(circleInvitesTable).set({ acceptedAt: now }).where(eq(circleInvitesTable.id, invite.id));
    return { circleId: reciprocal.id, memberUserId: source.userId };
  });
  return res.json(result);
});
export default router;
