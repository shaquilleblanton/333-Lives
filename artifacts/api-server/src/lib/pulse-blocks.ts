import { db } from "@workspace/db";
import { pulseBlocksTable } from "@workspace/db/schema";
import { or, eq } from "drizzle-orm";
export async function blockedUserIds(userId: number): Promise<Set<number>> {
  const rows = await db.select().from(pulseBlocksTable).where(or(eq(pulseBlocksTable.userId, userId), eq(pulseBlocksTable.blockedUserId, userId)));
  return new Set(rows.map(r => r.userId === userId ? r.blockedUserId : r.userId));
}
