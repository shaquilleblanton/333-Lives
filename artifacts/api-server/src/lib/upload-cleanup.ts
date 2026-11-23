import { db } from "@workspace/db";
import { mediaUploadsTable } from "@workspace/db/schema";
import { and, eq, isNull, lt } from "drizzle-orm";
import { ObjectStorageService, ObjectNotFoundError } from "./objectStorage";
import { getObjectAclPolicy } from "./objectAcl";
import { hasObjectReference } from "./upload-references";
import { logger } from "./logger";

/** Dry-run by default. An attachment claim and cleanup serialize on the ledger row. */
export async function cleanupUnattachedUploads({ now = new Date(), dryRun = true, batchSize = 100, userId }: {
  now?: Date; dryRun?: boolean; batchSize?: number; userId?: number;
} = {}) {
  if (userId !== undefined && (!Number.isSafeInteger(userId) || userId <= 0)) throw new Error("Invalid cleanup userId");
  const cutoff = new Date(now.getTime() - 86400_000);
  const candidates = await db.select().from(mediaUploadsTable).where(and(
    lt(mediaUploadsTable.createdAt, cutoff), isNull(mediaUploadsTable.attachedAt), isNull(mediaUploadsTable.cleanupClaimedAt),
    userId === undefined ? undefined : eq(mediaUploadsTable.userId, userId),
  )).orderBy(mediaUploadsTable.createdAt).limit(Math.min(1000, Math.max(1, batchSize)));
  const counts = { examined: candidates.length, eligible: 0, deleted: 0, retained: 0, failed: 0 };
  const storage = new ObjectStorageService();
  for (const candidate of candidates) {
    try {
      await db.transaction(async tx => {
        const [row] = await tx.select().from(mediaUploadsTable).where(eq(mediaUploadsTable.id, candidate.id)).for("update", { skipLocked: true });
        if (!row || row.attachedAt || row.cleanupClaimedAt || row.createdAt >= cutoff) return;
        if (!row.objectPath.startsWith(`/objects/uploads/${row.userId}/`) || await hasObjectReference(row.objectPath, tx)) {
          counts.retained++;
          if (!dryRun) await tx.update(mediaUploadsTable).set({ attachedAt: now }).where(eq(mediaUploadsTable.id, row.id));
          return;
        }
        let file;
        try { file = await storage.getObjectEntityFile(row.objectPath); }
        catch (error) { if (!(error instanceof ObjectNotFoundError)) throw error; }
        if (file) {
          const acl = await getObjectAclPolicy(file);
          if (acl && acl.owner !== String(row.userId)) {
            counts.retained++;
            if (!dryRun) await tx.update(mediaUploadsTable).set({ attachedAt: now }).where(eq(mediaUploadsTable.id, row.id));
            return;
          }
        }
        counts.eligible++;
        if (dryRun) return;
        await tx.update(mediaUploadsTable).set({ cleanupClaimedAt: now }).where(eq(mediaUploadsTable.id, row.id));
        if (file) {
          const [metadata] = await file.getMetadata();
          await file.delete({ ignoreNotFound: true, ...(metadata.generation ? { ifGenerationMatch: metadata.generation } : {}) });
        }
        await tx.delete(mediaUploadsTable).where(eq(mediaUploadsTable.id, row.id));
        counts.deleted++;
      });
    } catch (err) { counts.failed++; logger.warn({ err }, "Unattached upload cleanup failed; safe to retry"); }
  }
  return counts;
}

export function startUploadCleanup() {
  if (process.env.NODE_ENV !== "production") return;
  let running = false;
  const run = async () => {
    if (running) return; running = true;
    try { logger.info(await cleanupUnattachedUploads({ dryRun: false }), "Unattached upload cleanup"); }
    catch (err) { logger.error({ err }, "Unattached upload cleanup failed"); }
    finally { running = false; }
  };
  const initial = setTimeout(run, 30_000), interval = setInterval(run, 3600_000);
  initial.unref(); interval.unref();
  return () => { clearTimeout(initial); clearInterval(interval); };
}
