import { db } from "@workspace/db";
import { peopleTable, pulseBlocksTable, familyLinksTable, vaultSharesTable, circlesTable, circleMembersTable } from "@workspace/db/schema";
import { and, or, eq, isNotNull, isNull, notLike } from "drizzle-orm";

export async function areBlocked(a: number, b: number): Promise<boolean> {
  if (a === b) return false;
  const rows = await db.select({ id: pulseBlocksTable.id }).from(pulseBlocksTable).where(or(
    and(eq(pulseBlocksTable.userId, a), eq(pulseBlocksTable.blockedUserId, b)),
    and(eq(pulseBlocksTable.userId, b), eq(pulseBlocksTable.blockedUserId, a)),
  )).limit(1);
  return rows.length > 0;
}
export async function inCircle(viewer: number, owner: number): Promise<boolean> {
  if (viewer === owner) return true;
  if (await areBlocked(viewer, owner)) return false;
  return (await db.select({ id: peopleTable.id }).from(peopleTable).where(and(
    eq(peopleTable.userId, viewer), eq(peopleTable.linkedUserId, owner), eq(peopleTable.isCircle, true),
  )).limit(1)).length > 0;
}
export async function hasFamilyAccess(viewer: number, owner: number): Promise<boolean> {
  if (viewer === owner) return true;
  if (await areBlocked(viewer, owner)) return false;
  const [explicit] = await db.select().from(vaultSharesTable).where(and(eq(vaultSharesTable.ownerId, owner), eq(vaultSharesTable.viewerId, viewer))).limit(1);
  if (explicit) return explicit.enabled;
  return (await db.select({ id: familyLinksTable.id }).from(familyLinksTable).where(and(
    notLike(familyLinksTable.token, "circle-%"),
    isNotNull(familyLinksTable.acceptedAt), isNull(familyLinksTable.revokedAt),
    or(and(eq(familyLinksTable.inviterId, owner), eq(familyLinksTable.inviteeId, viewer)),
      and(eq(familyLinksTable.inviterId, viewer), eq(familyLinksTable.inviteeId, owner))),
  )).limit(1)).length > 0;
}

/** Family membership is eligibility to ask for sharing, never a grant itself. */
export async function isFamilyPeer(owner: number, viewer: number): Promise<boolean> {
  if (owner === viewer || await areBlocked(owner, viewer)) return false;
  const peers = await db.select({ id: circleMembersTable.id }).from(circleMembersTable).innerJoin(circlesTable, eq(circlesTable.id, circleMembersTable.circleId))
    .where(and(eq(circlesTable.userId, owner), eq(circlesTable.isFamily, true), eq(circleMembersTable.userId, viewer))).limit(1);
  if (peers.length) return true;
  return (await db.select({ id: familyLinksTable.id }).from(familyLinksTable).where(and(
    notLike(familyLinksTable.token, "circle-%"), isNotNull(familyLinksTable.acceptedAt), isNull(familyLinksTable.revokedAt),
    or(and(eq(familyLinksTable.inviterId, owner), eq(familyLinksTable.inviteeId, viewer)), and(eq(familyLinksTable.inviterId, viewer), eq(familyLinksTable.inviteeId, owner))),
  )).limit(1)).length > 0;
}
