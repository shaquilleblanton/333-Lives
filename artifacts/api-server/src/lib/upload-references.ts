import { db } from "@workspace/db";
import { usersTable, voiceMemosTable, messagesTable, storyAnswersTable, legacyLettersTable,
  memoryCollectionsTable, collectionItemsTable, peopleTable, familyMembersTable, pulsePostsTable,
  vaultItemsTable, lifeEventsTable, cleanupArchiveTable } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";

/** A claim is not proof of no references. Check all features and archived originals. */
export async function hasObjectReference(objectPath: string, store: Pick<typeof db, "select"> = db): Promise<boolean> {
  const references = await Promise.all([
    store.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.avatarUrl, objectPath)).limit(1),
    store.select({ id: voiceMemosTable.id }).from(voiceMemosTable).where(eq(voiceMemosTable.objectPath, objectPath)).limit(1),
    store.select({ id: messagesTable.id }).from(messagesTable).where(eq(messagesTable.audioUrl, objectPath)).limit(1),
    store.select({ id: storyAnswersTable.id }).from(storyAnswersTable).where(eq(storyAnswersTable.audioUrl, objectPath)).limit(1),
    store.select({ id: legacyLettersTable.id }).from(legacyLettersTable).where(eq(legacyLettersTable.mediaUrl, objectPath)).limit(1),
    store.select({ id: memoryCollectionsTable.id }).from(memoryCollectionsTable).where(eq(memoryCollectionsTable.coverUrl, objectPath)).limit(1),
    store.select({ id: collectionItemsTable.id }).from(collectionItemsTable).where(eq(collectionItemsTable.mediaUrl, objectPath)).limit(1),
    store.select({ id: peopleTable.id }).from(peopleTable).where(eq(peopleTable.photoUrl, objectPath)).limit(1),
    store.select({ id: familyMembersTable.id }).from(familyMembersTable).where(eq(familyMembersTable.photoUrl, objectPath)).limit(1),
    store.select({ id: pulsePostsTable.id }).from(pulsePostsTable).where(eq(pulsePostsTable.mediaUrl, objectPath)).limit(1),
    store.select({ id: vaultItemsTable.id }).from(vaultItemsTable).where(eq(vaultItemsTable.fileUrl, objectPath)).limit(1),
    store.select({ id: lifeEventsTable.id }).from(lifeEventsTable).where(sql`${lifeEventsTable.mediaUrls} @> ${JSON.stringify([{ objectPath }])}::jsonb`).limit(1),
    store.select({ id: cleanupArchiveTable.id }).from(cleanupArchiveTable).where(sql`position(${JSON.stringify(objectPath)} in ${cleanupArchiveTable.originalRow}::text) > 0`).limit(1),
  ]);
  return references.some(rows => rows.length > 0);
}
