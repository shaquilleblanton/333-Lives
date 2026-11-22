import { db } from "@workspace/db";
import { peopleTable, pulseBlocksTable, familyLinksTable } from "@workspace/db/schema";
import { and, or, eq, isNotNull, isNull } from "drizzle-orm";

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
  return (await db.select({ id: familyLinksTable.id }).from(familyLinksTable).where(and(
    isNotNull(familyLinksTable.acceptedAt), isNull(familyLinksTable.revokedAt),
    or(and(eq(familyLinksTable.inviterId, owner), eq(familyLinksTable.inviteeId, viewer)),
      and(eq(familyLinksTable.inviterId, viewer), eq(familyLinksTable.inviteeId, owner))),
  )).limit(1)).length > 0;
}
