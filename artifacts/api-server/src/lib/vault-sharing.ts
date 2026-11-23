import { db } from "@workspace/db";
import { familyLinksTable, vaultSharesTable } from "@workspace/db/schema";
import { and, eq, or, sql, isNotNull, isNull, notLike } from "drizzle-orm";
import { HttpError } from "./params";
import { isFamilyPeer } from "./circle-access";

export const vaultPairKey = (a: number, b: number) => `vault-family:${Math.min(a, b)}:${Math.max(a, b)}`;
export async function setVaultShare(ownerId: number, viewerId: number, enabled: boolean) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${vaultPairKey(ownerId, viewerId)}))`);
    if (ownerId === viewerId || (enabled && !(await isFamilyPeer(ownerId, viewerId)))) throw new HttpError(403, "Connect through a Family circle before sharing your Vault.");
    await tx.insert(vaultSharesTable).values({ ownerId, viewerId, enabled }).onConflictDoUpdate({
      target: [vaultSharesTable.ownerId, vaultSharesTable.viewerId], set: { enabled, updatedAt: new Date() },
    });
    return { vaultSharingEnabled: enabled };
  });
}

/** Concurrent invites for the same pair collapse into one accepted legacy link. */
export async function acceptLegacyVaultInvite(linkId: number, inviterId: number, viewerId: number, now: Date) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${vaultPairKey(inviterId, viewerId)}))`);
    const [link] = await tx.select().from(familyLinksTable).where(eq(familyLinksTable.id, linkId)).for("update");
    if (!link || link.revokedAt || (link.acceptedAt && link.inviteeId !== viewerId)) throw new HttpError(409, "Invite already accepted or revoked");
    if (!link.acceptedAt && (link.expiresAt ?? new Date(link.createdAt.getTime() + 7 * 86400000)) <= now) throw new HttpError(410, "Invite has expired");
    const pair = or(and(eq(familyLinksTable.inviterId, inviterId), eq(familyLinksTable.inviteeId, viewerId)), and(eq(familyLinksTable.inviterId, viewerId), eq(familyLinksTable.inviteeId, inviterId)));
    const accepted = await tx.select().from(familyLinksTable).where(and(pair, notLike(familyLinksTable.token, "circle-%"), isNotNull(familyLinksTable.acceptedAt), isNull(familyLinksTable.revokedAt))).orderBy(familyLinksTable.id);
    const keeper = accepted[0] ?? link;
    if (accepted.length > 1) await tx.delete(familyLinksTable).where(and(pair, notLike(familyLinksTable.token, "circle-%"), isNotNull(familyLinksTable.acceptedAt), sql`${familyLinksTable.id} <> ${keeper.id}`));
    if (keeper.id !== link.id) await tx.update(familyLinksTable).set({ revokedAt: now }).where(eq(familyLinksTable.id, link.id));
    else if (!link.acceptedAt) await tx.update(familyLinksTable).set({ inviteeId: viewerId, acceptedAt: now }).where(eq(familyLinksTable.id, link.id));
    return { success: true, linkedAt: keeper.acceptedAt ?? now };
  });
}
